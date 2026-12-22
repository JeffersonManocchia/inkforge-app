/**
 * 移动端项目状态：与桌面端共享同一份领域模型（src/core），
 * 采用不可变更新 + 650ms 防抖自动保存到 AsyncStorage。
 */
import { create } from 'zustand'
import {
  BUILTIN_PRESETS,
  BUILTIN_SENSITIVE_WORDS,
  DEFAULT_PRESET,
  applyLayout,
  contentHash,
  countChineseWords,
  formatChapterTitle,
  generateNameBatch,
  outlineToStoryDraft,
  storyNodeToOutlineDraft,
  type Book,
  type Chapter,
  type ChapterNumberStyle,
  type ChapterVersion,
  type Character,
  type CharacterRelation,
  type FeeSettings,
  type FormatPreset,
  type GeneratedName,
  type InspirationNote,
  type NameCategoryId,
  type OutlineNode,
  type PomodoroSettings,
  type ProjectData,
  type StoryNode,
  type StoryNodeKeyPoint,
  type StoryNodeLink,
  type StoryNodeLinkKind,
  type Volume,
  type WritingSession,
} from './core'
import { loadRaw, saveRaw } from './storage'
import { notifyLocalChange } from './syncBus'

function uid(prefix: string): string {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

function makeChapter(title: string, volumeId: string, order: number): Chapter {
  const now = Date.now()
  return {
    id: uid('c'),
    volumeId,
    title,
    content: '',
    order,
    createdAt: now,
    updatedAt: now,
    rev: 1,
    hash: contentHash(''),
  }
}

function makeVolume(title: string, bookId: string, order: number, style: ChapterNumberStyle = 'cn'): Volume {
  const v: Volume = { id: uid('v'), bookId, title, order, chapters: [] }
  v.chapters.push(makeChapter(formatChapterTitle(1, style), v.id, 0))
  return v
}

function demoBook(): Book {
  const id = uid('b')
  const v1 = makeVolume('第一卷 初入江湖', id, 0)
  const v2 = makeVolume('第二卷 风起云涌', id, 1)
  v1.chapters.push(makeChapter('第二章 无名剑客', v1.id, 1))
  return { id, title: '我的新书', author: '作者', createdAt: Date.now(), updatedAt: Date.now(), volumes: [v1, v2] }
}

function mergePresets(saved?: FormatPreset[]): FormatPreset[] {
  const out: FormatPreset[] = BUILTIN_PRESETS.map((p) => ({ ...p }))
  for (const p of saved ?? []) {
    if (!out.some((b) => b.id === p.id)) out.push(p)
  }
  return out
}

/** 稿费预测默认值：与桌面端 mergeFeeSettings 保持一致（千字 30 元、日更 4000 字、每月 30 天）。 */
function mergeFeeSettings(saved?: Partial<FeeSettings>): FeeSettings {
  return {
    pricePerK: typeof saved?.pricePerK === 'number' && saved.pricePerK >= 0 ? saved.pricePerK : 30,
    dailyWords: saved?.dailyWords && saved.dailyWords > 0 ? saved.dailyWords : 4000,
    daysPerMonth: saved?.daysPerMonth && saved.daysPerMonth > 0 ? saved.daysPerMonth : 30,
  }
}

/** 番茄钟配置默认值：与桌面端 mergePomodoro 保持一致（专注 25 分、休息 5 分、最多保留 120 天记录）。 */
function mergePomodoro(saved?: PomodoroSettings): PomodoroSettings {
  const focusMin =
    typeof saved?.focusMin === 'number' && Number.isFinite(saved.focusMin) && saved.focusMin > 0
      ? Math.min(120, Math.max(1, Math.round(saved.focusMin)))
      : 25
  const breakMin =
    typeof saved?.breakMin === 'number' && Number.isFinite(saved.breakMin) && saved.breakMin > 0
      ? Math.min(60, Math.max(1, Math.round(saved.breakMin)))
      : 5
  const records = Array.isArray(saved?.records)
    ? saved.records
        .filter((r) => r && typeof r.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.date))
        .map((r) => ({
          date: r.date,
          count: Math.max(0, Math.round(Number(r.count) || 0)),
          minutes: Math.max(0, Math.round(Number(r.minutes) || 0)),
        }))
        .slice(-120)
    : []
  return { focusMin, breakMin, records }
}

/** 清洗本地保存的码字会话记录；只保留字段合法、来自当前时间之前的记录（最多 500 条）。 */
function sanitizeSessions(saved?: WritingSession[]): WritingSession[] {
  if (!Array.isArray(saved)) return []
  return saved
    .filter(
      (x) =>
        x &&
        typeof x.id === 'string' &&
        typeof x.bookId === 'string' &&
        typeof x.chapterId === 'string' &&
        Number.isFinite(x.startedAt) &&
        Number.isFinite(x.endedAt)
    )
    .map((x) => ({
      id: x.id,
      bookId: x.bookId,
      chapterId: x.chapterId,
      startedAt: Math.round(x.startedAt),
      endedAt: Math.round(x.endedAt),
      charsAdded: Math.max(0, Math.round(x.charsAdded || 0)),
      charsDeleted: Math.max(0, Math.round(x.charsDeleted || 0)),
      activeMs: Math.max(0, Math.round(x.activeMs || 0)),
      idleMs: Math.max(0, Math.round(x.idleMs || 0)),
    }))
    .slice(-500)
}

/** 本地日期键 YYYY-MM-DD（用于番茄钟按天累计与码字统计）。 */
export function todayKey(ts: number = Date.now()): string {
  const d = new Date(ts)
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

const LINK_KINDS: StoryNodeLinkKind[] = ['foreshadow', 'prop', 'character', 'faction', 'other']

/** 清洗本地保存的小说节点（含旧版 chapterId 单选关联迁移为 chapterIds）。 */
function sanitizeStoryNodes(saved?: StoryNode[]): StoryNode[] {
  if (!Array.isArray(saved)) return []
  const out: StoryNode[] = []
  saved.forEach((raw, idx) => {
    if (!raw || typeof raw.id !== 'string' || typeof raw.bookId !== 'string') return
    const keyPoints: StoryNodeKeyPoint[] = Array.isArray(raw.keyPoints)
      ? raw.keyPoints
          .filter((k) => k && typeof k.id === 'string' && typeof k.text === 'string')
          .map((k) => ({
            id: k.id,
            text: k.text,
            ...(Array.isArray(k.keywords) && k.keywords.length
              ? { keywords: k.keywords.filter((w) => typeof w === 'string') }
              : {}),
            done: !!k.done,
            ...(k.done && Number.isFinite(k.doneAt) ? { doneAt: k.doneAt } : {}),
          }))
      : []
    const links: StoryNodeLink[] = Array.isArray(raw.links)
      ? raw.links
          .filter((l) => l && typeof l.id === 'string' && typeof l.name === 'string')
          .map((l) => ({
            id: l.id,
            kind: LINK_KINDS.includes(l.kind) ? l.kind : 'other',
            name: l.name,
            ...(typeof l.note === 'string' && l.note ? { note: l.note } : {}),
            ...(l.kind === 'foreshadow' ? { resolved: !!l.resolved } : {}),
          }))
      : []
    let chapterIds: string[] = Array.isArray(raw.chapterIds)
      ? raw.chapterIds.filter((id) => typeof id === 'string' && !!id)
      : []
    if (!chapterIds.length && typeof raw.chapterId === 'string' && raw.chapterId) chapterIds = [raw.chapterId]
    const node: StoryNode = {
      id: raw.id,
      bookId: raw.bookId,
      ...(typeof raw.volumeId === 'string' && raw.volumeId ? { volumeId: raw.volumeId } : {}),
      title: typeof raw.title === 'string' ? raw.title : '未命名节点',
      summary: typeof raw.summary === 'string' ? raw.summary : '',
      keyPoints,
      links,
      order: Number.isFinite(raw.order) ? raw.order : idx,
      createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now(),
      updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : Date.now(),
      ...(raw.manualDone ? { manualDone: true } : {}),
      ...(typeof raw.dueDate === 'string' && raw.dueDate ? { dueDate: raw.dueDate } : {}),
      ...(chapterIds.length ? { chapterIds: Array.from(new Set(chapterIds)) } : {}),
      ...(typeof raw.sourceOutlineId === 'string' && raw.sourceOutlineId ? { sourceOutlineId: raw.sourceOutlineId } : {}),
      ...(Number.isFinite(raw.plannedWords) && raw.plannedWords && raw.plannedWords > 0
        ? { plannedWords: Math.round(raw.plannedWords) }
        : {}),
      ...(Number.isFinite(raw.writingMs) && raw.writingMs && raw.writingMs > 0 ? { writingMs: Math.round(raw.writingMs) } : {}),
      ...(Array.isArray(raw.tags) && raw.tags.length ? { tags: raw.tags.filter((t) => typeof t === 'string') } : {}),
    }
    out.push(node)
  })
  return out
}

export interface MobileProjectData extends ProjectData {
  currentBookId?: string
  currentChapterId?: string
  presetId?: string
}

export type SaveState = 'idle' | 'saving' | 'saved' | 'error'

interface AppState {
  books: Book[]
  characters: Character[]
  relations: CharacterRelation[]
  outlines: OutlineNode[]
  storyNodes: StoryNode[]
  history: ChapterVersion[]
  inspirations: InspirationNote[]
  presets: FormatPreset[]
  favoriteNames: GeneratedName[]
  sensitiveWords: string[]
  feeSettings: FeeSettings
  pomodoro: PomodoroSettings
  sessions: WritingSession[]
  chapterNumberStyle: ChapterNumberStyle
  currentBookId: string
  currentChapterId: string
  presetId: string
  loaded: boolean
  saveState: SaveState
  savedAt: number

  hydrate: () => Promise<void>
  persist: () => void
  flush: () => Promise<void>
  /** 应用云同步合并后的项目快照（保留当前阅读位置，按需修复当前书 / 章）。 */
  applyMergedProject: (project: ProjectData) => void

  addBook: (title: string, author?: string, targetWords?: number) => Book | null
  updateBook: (bookId: string, patch: Partial<Pick<Book, 'title' | 'author' | 'targetWords'>>) => void
  deleteBook: (bookId: string) => boolean
  selectBook: (bookId: string) => void
  selectChapter: (chapterId: string) => void

  addVolume: () => void
  renameVolume: (volumeId: string, title: string) => void
  deleteVolume: (volumeId: string) => boolean
  setChapterNumberStyle: (style: ChapterNumberStyle) => void
  addChapter: (volumeId: string) => Chapter | null
  renameChapter: (chapterId: string, title: string) => void
  deleteChapter: (chapterId: string) => void
  /**
   * 移动章节：同卷内重排或跨卷移动。`toIndex` 为章节从原位置移除后、在目标卷中的插入下标
   * （0 表示卷首，>= 目标卷长度表示卷末）。返回是否发生实际移动。
   */
  moveChapter: (chapterId: string, toVolumeId: string, toIndex: number) => boolean
  updateContent: (content: string) => void
  /** 写入指定章节正文（AI 润色 / 续写等整段替换）：snapshotLabel 非空时先存时光机；返回是否成功写入。 */
  writeChapterContent: (chapterId: string, content: string, snapshotLabel?: string) => boolean
  formatCurrent: (blank?: boolean) => void
  setPresetId: (id: string) => void

  addCharacter: (name: string) => Character | null
  updateCharacter: (id: string, patch: Partial<Character>) => void
  removeCharacter: (id: string) => void
  addRelation: (from: string, to: string, kind: CharacterRelation['kind'], label: string) => CharacterRelation | null
  removeRelation: (id: string) => void

  addOutline: (parentId: string | null, title: string) => OutlineNode | null
  updateOutline: (id: string, patch: Partial<Pick<OutlineNode, 'title' | 'content' | 'collapsed'>>) => void
  removeOutline: (id: string) => void
  toggleOutline: (id: string) => void
  setAllOutlineCollapsed: (collapsed: boolean) => void

  addStoryNode: (input?: {
    title?: string
    summary?: string
    volumeId?: string | null
    chapterIds?: string[]
    sourceOutlineId?: string
  }) => StoryNode | null
  updateStoryNode: (
    id: string,
    patch: Partial<Pick<StoryNode, 'title' | 'summary' | 'volumeId' | 'dueDate' | 'chapterIds' | 'plannedWords' | 'manualDone' | 'tags' | 'order'>>
  ) => void
  removeStoryNode: (id: string) => void
  addKeyPoint: (nodeId: string, text: string, keywords?: string[]) => StoryNodeKeyPoint | null
  updateKeyPoint: (nodeId: string, kpId: string, patch: Partial<Pick<StoryNodeKeyPoint, 'text' | 'keywords' | 'done'>>) => void
  removeKeyPoint: (nodeId: string, kpId: string) => void
  setStoryNodeCompleted: (nodeId: string, done: boolean) => void
  markKeyPointsDone: (nodeId: string, kpIds: string[]) => void
  addNodeLink: (nodeId: string, kind: StoryNodeLinkKind, name: string, note?: string) => StoryNodeLink | null
  updateNodeLink: (nodeId: string, linkId: string, patch: Partial<Pick<StoryNodeLink, 'kind' | 'name' | 'note' | 'resolved'>>) => void
  removeNodeLink: (nodeId: string, linkId: string) => void
  addNodeWritingMs: (nodeId: string, ms: number) => void
  convertOutlineToStoryNode: (outlineId: string) => { ok: boolean; existed?: boolean; node?: StoryNode; error?: string }
  convertStoryNodeToOutline: (nodeId: string) => { ok: boolean; existed?: boolean; outline?: OutlineNode; error?: string }

  pushVersion: (chapterId: string, label: string) => ChapterVersion | null
  restoreVersion: (versionId: string) => boolean
  deleteVersion: (versionId: string) => void

  addInspiration: (title: string, content: string, tags?: string[]) => InspirationNote | null
  updateInspiration: (id: string, patch: Partial<Pick<InspirationNote, 'title' | 'content' | 'tags' | 'pinned'>>) => void
  removeInspiration: (id: string) => void

  toggleFavorite: (n: GeneratedName) => void
  rollNames: (category: NameCategoryId | string, subCategory?: string, gender?: 'm' | 'f' | 'n', count?: number) => GeneratedName[]

  /** 添加自定义敏感词（自动去重、跳过空词与内置词），返回实际新增数量。 */
  addSensitiveWords: (words: string[]) => number
  removeSensitiveWord: (word: string) => void
  updateFeeSettings: (patch: Partial<FeeSettings>) => void
  updatePomodoroSettings: (patch: Partial<Pick<PomodoroSettings, 'focusMin' | 'breakMin'>>) => void
  /** 记一次完成的番茄（传入本次专注分钟数）。 */
  recordPomodoro: (minutes: number) => void
  addSession: (session: WritingSession) => void
}

let saveTimer: ReturnType<typeof setTimeout> | null = null

function serialize(s: AppState): MobileProjectData {
  return {
    version: 1,
    books: s.books,
    characters: s.characters,
    relations: s.relations,
    outlines: s.outlines.map(({ children: _children, ...n }) => n as OutlineNode),
    storyNodes: s.storyNodes,
    sessions: s.sessions,
    history: s.history,
    inspirations: s.inspirations,
    presets: s.presets,
    favoriteNames: s.favoriteNames,
    sensitiveWords: s.sensitiveWords,
    feeSettings: s.feeSettings,
    pomodoro: s.pomodoro,
    chapterNumberStyle: s.chapterNumberStyle,
    currentBookId: s.currentBookId,
    currentChapterId: s.currentChapterId,
    presetId: s.presetId,
  }
}

function fixCurrent(books: Book[], bookId: string, chapterId: string): { currentBookId: string; currentChapterId: string } {
  let book = books.find((b) => b.id === bookId) ?? books[0]
  if (!book) return { currentBookId: '', currentChapterId: '' }
  let chapter = book.volumes.flatMap((v) => v.chapters).find((c) => c.id === chapterId)
  if (!chapter) {
    chapter = book.volumes[0]?.chapters[0]
    if (!chapter && book.volumes[0]) {
      chapter = makeChapter('第一章', book.volumes[0].id, 0)
      book.volumes[0].chapters.push(chapter)
    }
  }
  return { currentBookId: book.id, currentChapterId: chapter?.id ?? '' }
}

export const useProject = create<AppState>((set, get) => {
  function afterChange(patch: Partial<AppState>, shouldPersist = true) {
    set(patch)
    if (shouldPersist) get().persist()
  }

  return {
    books: [],
    characters: [],
    relations: [],
    outlines: [],
    storyNodes: [],
    history: [],
    inspirations: [],
    presets: mergePresets(),
    favoriteNames: [],
    sensitiveWords: [],
    feeSettings: mergeFeeSettings(),
    pomodoro: mergePomodoro(),
    sessions: [],
    chapterNumberStyle: 'cn',
    currentBookId: '',
    currentChapterId: '',
    presetId: 'default',
    loaded: false,
    saveState: 'idle',
    savedAt: 0,

    async hydrate() {
      try {
        const raw = await loadRaw()
        if (raw) {
          const d = JSON.parse(raw) as MobileProjectData
          const books = d.books?.length ? d.books : [demoBook()]
          const fixed = fixCurrent(books, d.currentBookId ?? '', d.currentChapterId ?? '')
          set({
            books,
            characters: d.characters ?? [],
            relations: d.relations ?? [],
            outlines: (d.outlines ?? []).map((n) => ({ ...n, children: [] })),
            storyNodes: sanitizeStoryNodes(d.storyNodes),
            history: d.history ?? [],
            inspirations: d.inspirations ?? [],
            presets: mergePresets(d.presets),
            favoriteNames: d.favoriteNames ?? [],
            sensitiveWords: (d.sensitiveWords ?? []).filter((w) => typeof w === 'string' && w.trim()).map((w) => w.trim()),
            feeSettings: mergeFeeSettings(d.feeSettings),
            pomodoro: mergePomodoro(d.pomodoro),
            sessions: sanitizeSessions(d.sessions),
            chapterNumberStyle: d.chapterNumberStyle === 'arabic' ? 'arabic' : 'cn',
            currentBookId: fixed.currentBookId,
            currentChapterId: fixed.currentChapterId,
            presetId: d.presetId || 'default',
            loaded: true,
            saveState: 'saved',
            savedAt: 0,
          })
          return
        }
      } catch {
        /* 数据损坏时回退到新书 */
      }
      const book = demoBook()
      set({
        books: [book],
        characters: [],
        relations: [],
        outlines: [],
        storyNodes: [],
        history: [],
        inspirations: [],
        presets: mergePresets(),
        favoriteNames: [],
        sensitiveWords: [],
        feeSettings: mergeFeeSettings(),
        pomodoro: mergePomodoro(),
        sessions: [],
        chapterNumberStyle: 'cn',
        currentBookId: book.id,
        currentChapterId: book.volumes[0].chapters[0].id,
        presetId: 'default',
        loaded: true,
        saveState: 'idle',
        savedAt: 0,
      })
      get().persist()
    },

    persist() {
      if (!get().loaded) return
      set({ saveState: 'saving' })
      // 通知云同步运行时：本地有改动（自动同步按其自身防抖节奏决定是否上传）
      notifyLocalChange()
      if (saveTimer) clearTimeout(saveTimer)
      saveTimer = setTimeout(() => {
        saveTimer = null
        void get().flush()
      }, 650)
    },

    async flush() {
      if (saveTimer) {
        clearTimeout(saveTimer)
        saveTimer = null
      }
      if (!get().loaded) return
      try {
        const payload = JSON.stringify(serialize(get()))
        await saveRaw(payload)
        set({ saveState: 'saved', savedAt: Date.now() })
      } catch {
        set({ saveState: 'error' })
      }
    },

    applyMergedProject(project) {
      const s = get()
      const incoming = (project.books ?? []) as Book[]
      // 移动端界面默认始终有书可写：云端若已没有任何书（例如桌面端删光），本机保底重建示例书
      const books = incoming.length ? incoming : [demoBook()]
      const fixed = fixCurrent(books, s.currentBookId, s.currentChapterId)
      const presets = mergePresets(project.presets)
      set({
        books,
        characters: (project.characters ?? []) as Character[],
        relations: (project.relations ?? []) as CharacterRelation[],
        outlines: (project.outlines ?? []).map((n) => ({ ...n, children: [] })) as OutlineNode[],
        storyNodes: sanitizeStoryNodes(project.storyNodes),
        history: (project.history ?? []) as ChapterVersion[],
        inspirations: (project.inspirations ?? []) as InspirationNote[],
        presets,
        favoriteNames: (project.favoriteNames ?? []) as GeneratedName[],
        sensitiveWords: (project.sensitiveWords ?? [])
          .filter((w): w is string => typeof w === 'string' && !!w.trim())
          .map((w) => w.trim()),
        feeSettings: mergeFeeSettings(project.feeSettings),
        pomodoro: mergePomodoro(project.pomodoro),
        sessions: sanitizeSessions(project.sessions),
        chapterNumberStyle: project.chapterNumberStyle === 'arabic' ? 'arabic' : 'cn',
        currentBookId: fixed.currentBookId,
        currentChapterId: fixed.currentChapterId,
        presetId: presets.some((p) => p.id === s.presetId) ? s.presetId : 'default',
      })
    },

    addBook(title, author = '作者', targetWords) {
      const t = title.trim()
      if (!t) return null
      const id = uid('b')
      const now = Date.now()
      const v = makeVolume('第一卷', id, 0, get().chapterNumberStyle)
      const c = v.chapters[0]
      const target = Number(targetWords) > 0 ? Math.floor(Number(targetWords)) : undefined
      const book: Book = {
        id,
        title: t,
        author: author.trim() || '作者',
        createdAt: now,
        updatedAt: now,
        volumes: [v],
        lastChapterId: c.id,
        ...(target ? { targetWords: target } : {}),
      }
      afterChange({ books: [...get().books, book], currentBookId: id, currentChapterId: c.id })
      return book
    },

    updateBook(bookId, patch) {
      const s = get()
      const now = Date.now()
      const books = s.books.map((b) => {
        if (b.id !== bookId) return b
        const next: Book = { ...b, updatedAt: now }
        if (patch.title !== undefined) next.title = patch.title.trim() || b.title
        if (patch.author !== undefined) next.author = patch.author.trim()
        if (patch.targetWords !== undefined) {
          const n = Math.floor(Number(patch.targetWords))
          if (n > 0) next.targetWords = n
          else delete next.targetWords
        }
        return next
      })
      afterChange({ books })
    },

    deleteBook(bookId) {
      const s = get()
      if (s.books.length <= 1) return false
      const books = s.books.filter((b) => b.id !== bookId)
      if (books.length === s.books.length) return false
      const patch: Partial<AppState> = {
        books,
        characters: s.characters.filter((x) => x.bookId !== bookId),
        relations: s.relations.filter((x) => x.bookId !== bookId),
        outlines: s.outlines.filter((x) => x.bookId !== bookId),
        storyNodes: s.storyNodes.filter((x) => x.bookId !== bookId),
        history: s.history.filter((x) => x.bookId !== bookId),
        inspirations: s.inspirations.filter((x) => x.bookId !== bookId),
      }
      if (s.currentBookId === bookId) {
        const nb = books[0]
        patch.currentBookId = nb.id
        patch.currentChapterId = nb.volumes.flatMap((v) => v.chapters)[0]?.id ?? ''
      }
      afterChange(patch)
      return true
    },

    selectBook(bookId) {
      const s = get()
      const b = s.books.find((x) => x.id === bookId)
      if (!b) return
      const chapters = b.volumes.flatMap((v) => v.chapters)
      const preferred = b.lastChapterId && chapters.some((c) => c.id === b.lastChapterId) ? b.lastChapterId : chapters[0]?.id
      afterChange({ currentBookId: b.id, currentChapterId: preferred ?? '' })
    },

    selectChapter(chapterId) {
      const s = get()
      const book = s.books.find((b) => b.id === s.currentBookId)
      if (!book) return
      const exists = book.volumes.some((v) => v.chapters.some((c) => c.id === chapterId))
      if (!exists) return
      const books = s.books.map((b) => (b.id === book.id ? { ...b, lastChapterId: chapterId } : b))
      afterChange({ books, currentChapterId: chapterId })
    },

    addVolume() {
      const s = get()
      const book = s.books.find((b) => b.id === s.currentBookId)
      if (!book) return
      const v = makeVolume(`第${book.volumes.length + 1}卷`, book.id, book.volumes.length, s.chapterNumberStyle)
      const books = s.books.map((b) => (b.id === book.id ? { ...b, volumes: [...b.volumes, v] } : b))
      afterChange({ books, currentChapterId: v.chapters[0].id })
    },

    renameVolume(volumeId, title) {
      const s = get()
      if (!s.currentBookId) return
      const books = s.books.map((b) =>
        b.id === s.currentBookId
          ? { ...b, volumes: b.volumes.map((v) => (v.id === volumeId ? { ...v, title } : v)) }
          : b
      )
      afterChange({ books })
    },

    deleteVolume(volumeId) {
      const s = get()
      const book = s.books.find((b) => b.id === s.currentBookId)
      if (!book || book.volumes.length <= 1) return false
      const target = book.volumes.find((v) => v.id === volumeId)
      if (!target) return false
      let volumes = book.volumes.filter((v) => v.id !== volumeId).map((v, i) => ({ ...v, order: i }))
      // 删完若整本书没有任何章节，给第一卷补一个默认章节，避免编辑区空白无章可选
      if (!volumes.some((v) => v.chapters.length > 0) && volumes[0]) {
        const c = makeChapter(formatChapterTitle(1, s.chapterNumberStyle), volumes[0].id, 0)
        volumes = volumes.map((v, i) => (i === 0 ? { ...v, chapters: [c] } : v))
      }
      const books = s.books.map((b) => (b.id === book.id ? { ...b, volumes, updatedAt: Date.now() } : b))
      const chapterStillExists = volumes.some((v) => v.chapters.some((c) => c.id === s.currentChapterId))
      const patch: Partial<AppState> = { books }
      if (!chapterStillExists) {
        const first = volumes.flatMap((v) => v.chapters)[0]
        patch.currentChapterId = first?.id ?? ''
      }
      afterChange(patch)
      return true
    },

    setChapterNumberStyle(style) {
      const next: ChapterNumberStyle = style === 'arabic' ? 'arabic' : 'cn'
      if (get().chapterNumberStyle === next) return
      // 只影响之后新建的卷 / 章，不改已有章节标题
      afterChange({ chapterNumberStyle: next })
    },

    addChapter(volumeId) {
      const s = get()
      const book = s.books.find((b) => b.id === s.currentBookId)
      if (!book) return null
      const vol = book.volumes.find((v) => v.id === volumeId)
      if (!vol) return null
      const c = makeChapter(formatChapterTitle(vol.chapters.length + 1, s.chapterNumberStyle), vol.id, vol.chapters.length)
      const books = s.books.map((b) =>
        b.id === book.id
          ? { ...b, lastChapterId: c.id, volumes: b.volumes.map((v) => (v.id === volumeId ? { ...v, chapters: [...v.chapters, c] } : v)) }
          : b
      )
      afterChange({ books, currentChapterId: c.id })
      return c
    },

    renameChapter(chapterId, title) {
      const s = get()
      const now = Date.now()
      const books = s.books.map((b) =>
        b.id !== s.currentBookId
          ? b
          : {
              ...b,
              volumes: b.volumes.map((v) => ({
                ...v,
                chapters: v.chapters.map((c) => (c.id === chapterId ? { ...c, title, updatedAt: now } : c)),
              })),
            }
      )
      afterChange({ books })
    },

    deleteChapter(chapterId) {
      const s = get()
      const book = s.books.find((b) => b.id === s.currentBookId)
      if (!book) return
      let nextBooks = s.books.map((b) =>
        b.id !== book.id
          ? b
          : { ...b, volumes: b.volumes.map((v) => ({ ...v, chapters: v.chapters.filter((c) => c.id !== chapterId) })) }
      )
      const target = nextBooks.find((b) => b.id === book.id)
      // 若删的是当前章，切到同卷相邻章，避免空目录
      if (s.currentChapterId === chapterId && target) {
        const remaining = target.volumes.flatMap((v) => v.chapters)
        const next = remaining[0]
        if (next) {
          afterChange({ books: nextBooks, currentChapterId: next.id })
          return
        }
        const v = target.volumes[0]
        if (v) {
          const c = makeChapter(formatChapterTitle(1, s.chapterNumberStyle), v.id, 0)
          nextBooks = nextBooks.map((b) =>
            b.id === book.id ? { ...b, volumes: b.volumes.map((x) => (x.id === v.id ? { ...x, chapters: [c] } : x)) } : b
          )
          afterChange({ books: nextBooks, currentChapterId: c.id })
          return
        }
      }
      afterChange({ books: nextBooks })
    },

    moveChapter(chapterId, toVolumeId, toIndex) {
      const s = get()
      const book = s.books.find((b) => b.id === s.currentBookId)
      if (!book) return false
      const fromVol = book.volumes.find((v) => v.chapters.some((c) => c.id === chapterId))
      const toVol = book.volumes.find((v) => v.id === toVolumeId)
      if (!fromVol || !toVol) return false
      const moving = fromVol.chapters.find((c) => c.id === chapterId)
      if (!moving) return false
      const now = Date.now()
      const renumber = (list: Chapter[]) => list.map((c, i) => (c.order === i ? c : { ...c, order: i }))
      let volumes: Volume[]
      if (fromVol.id === toVol.id) {
        const fromIndex = fromVol.chapters.findIndex((c) => c.id === chapterId)
        const target = Math.max(0, Math.min(fromVol.chapters.length - 1, Math.floor(toIndex)))
        if (target === fromIndex) return false
        const list = fromVol.chapters.filter((c) => c.id !== chapterId)
        list.splice(target, 0, { ...moving, updatedAt: now })
        volumes = book.volumes.map((v) => (v.id === fromVol.id ? { ...v, chapters: renumber(list) } : v))
      } else {
        const fromRest = renumber(fromVol.chapters.filter((c) => c.id !== chapterId))
        const toList = toVol.chapters.slice()
        const target = Math.max(0, Math.min(toList.length, Math.floor(toIndex)))
        toList.splice(target, 0, { ...moving, volumeId: toVol.id, updatedAt: now })
        volumes = book.volumes.map((v) => {
          if (v.id === fromVol.id) return { ...v, chapters: fromRest }
          if (v.id === toVol.id) return { ...v, chapters: renumber(toList) }
          return v
        })
      }
      const books = s.books.map((b) => (b.id === book.id ? { ...b, updatedAt: now, volumes } : b))
      afterChange({ books })
      return true
    },

    updateContent(content) {
      const s = get()
      const now = Date.now()
      const books = s.books.map((b) =>
        b.id !== s.currentBookId
          ? b
          : {
              ...b,
              updatedAt: now,
              volumes: b.volumes.map((v) => ({
                ...v,
                chapters: v.chapters.map((c) => {
                  if (c.id !== s.currentChapterId) return c
                  // 移动端只编辑纯文本：丢弃可能来自桌面端的富文本 HTML，避免与正文不一致
                  const { contentHtml: _html, ...rest } = c
                  return { ...rest, content, updatedAt: now, rev: c.rev + 1, hash: contentHash(content) }
                }),
              })),
            }
      )
      afterChange({ books })
    },

    writeChapterContent(chapterId, content, snapshotLabel) {
      const s = get()
      if (!chapterId) return false
      let found = false
      for (const b of s.books) {
        for (const v of b.volumes) {
          if (v.chapters.some((c) => c.id === chapterId)) {
            found = true
            break
          }
        }
        if (found) break
      }
      if (!found) return false
      if (snapshotLabel) get().pushVersion(chapterId, snapshotLabel)
      const now = Date.now()
      const books = s.books.map((b) => {
        let touched = false
        const volumes = b.volumes.map((v) => {
          if (!v.chapters.some((c) => c.id === chapterId)) return v
          touched = true
          return {
            ...v,
            chapters: v.chapters.map((c) => {
              if (c.id !== chapterId) return c
              // 正文已被整段替换：移除桌面端富文本 HTML，避免旧格式与纯文本不一致
              const { contentHtml: _drop, ...rest } = c
              return { ...rest, content, updatedAt: now, rev: c.rev + 1, hash: contentHash(content) }
            }),
          }
        })
        return touched ? { ...b, updatedAt: now, volumes } : b
      })
      afterChange({ books })
      return true
    },

    formatCurrent(blank) {
      const s = get()
      const preset = s.presets.find((p) => p.id === s.presetId) ?? DEFAULT_PRESET
      const useBlank = typeof blank === 'boolean' ? blank : Boolean(preset.blankBetweenParagraphs)
      const book = s.books.find((b) => b.id === s.currentBookId)
      const chapter = book?.volumes.flatMap((v) => v.chapters).find((c) => c.id === s.currentChapterId)
      if (!chapter) return
      const content = applyLayout(chapter.content, {
        indentChars: preset.bodyIndentChars,
        blankBetweenParagraphs: useBlank,
        trimTrailingSpace: true,
      })
      if (content === chapter.content) return
      get().pushVersion(chapter.id, '排版前快照')
      get().updateContent(content)
    },

    setPresetId(id) {
      afterChange({ presetId: id })
    },

    addCharacter(name) {
      const s = get()
      if (!s.currentBookId || !name.trim()) return null
      const palette = ['#4f7cff', '#e05a5a', '#3aa675', '#b06ad4', '#d99a2b', '#2c9bb5']
      const c: Character = {
        id: uid('ch'),
        bookId: s.currentBookId,
        name: name.trim(),
        color: palette[s.characters.length % palette.length],
        aliases: [],
      }
      afterChange({ characters: [...s.characters, c] })
      return c
    },

    updateCharacter(id, patch) {
      const s = get()
      afterChange({ characters: s.characters.map((c) => (c.id === id ? { ...c, ...patch } : c)) })
    },

    removeCharacter(id) {
      const s = get()
      afterChange({
        characters: s.characters.filter((c) => c.id !== id),
        relations: s.relations.filter((r) => r.from !== id && r.to !== id),
      })
    },

    addRelation(from, to, kind, label) {
      const s = get()
      if (!s.currentBookId || !from || !to || from === to) return null
      const r: CharacterRelation = {
        id: uid('r'),
        bookId: s.currentBookId,
        from,
        to,
        kind,
        label: label.trim() || kind,
      }
      afterChange({ relations: [...s.relations, r] })
      return r
    },

    removeRelation(id) {
      const s = get()
      afterChange({ relations: s.relations.filter((r) => r.id !== id) })
    },

    addOutline(parentId, title) {
      const s = get()
      if (!s.currentBookId) return null
      const siblings = s.outlines.filter((n) => n.parentId === parentId)
      const node: OutlineNode = {
        id: uid('o'),
        bookId: s.currentBookId,
        parentId,
        title,
        content: '',
        order: siblings.length,
        collapsed: false,
        colorIndex: siblings.length % 6,
        children: [],
      }
      afterChange({ outlines: [...s.outlines, node] })
      return node
    },

    updateOutline(id, patch) {
      const s = get()
      afterChange({ outlines: s.outlines.map((n) => (n.id === id ? { ...n, ...patch } : n)) })
    },

    removeOutline(id) {
      const s = get()
      const remove = new Set([id])
      let grew = true
      while (grew) {
        grew = false
        for (const n of s.outlines) {
          if (n.parentId && remove.has(n.parentId) && !remove.has(n.id)) {
            remove.add(n.id)
            grew = true
          }
        }
      }
      afterChange({ outlines: s.outlines.filter((n) => !remove.has(n.id)) })
    },

    toggleOutline(id) {
      const s = get()
      afterChange({ outlines: s.outlines.map((n) => (n.id === id ? { ...n, collapsed: !n.collapsed } : n)) })
    },

    setAllOutlineCollapsed(collapsed) {
      const s = get()
      afterChange({
        outlines: s.outlines.map((n) => (n.bookId === s.currentBookId ? { ...n, collapsed } : n)),
      })
    },

    addStoryNode(input) {
      const s = get()
      const book = s.books.find((b) => b.id === s.currentBookId)
      if (!book) return null
      const curChapter = book.volumes.flatMap((v) => v.chapters).find((c) => c.id === s.currentChapterId)
      let volumeId: string | undefined
      if (input && 'volumeId' in input) {
        volumeId = input.volumeId && book.volumes.some((v) => v.id === input.volumeId) ? input.volumeId : undefined
      } else {
        volumeId = curChapter?.volumeId
      }
      const sameGroup = s.storyNodes.filter((n) => n.bookId === book.id && (n.volumeId ?? '') === (volumeId ?? ''))
      const order = sameGroup.reduce((m, n) => Math.max(m, n.order), -1) + 1
      const now = Date.now()
      const count = s.storyNodes.filter((n) => n.bookId === book.id).length
      const chapterIds = Array.from(
        new Set((input?.chapterIds ?? []).filter((id) => book.volumes.some((v) => v.chapters.some((c) => c.id === id))))
      )
      const node: StoryNode = {
        id: uid('sn'),
        bookId: book.id,
        ...(volumeId ? { volumeId } : {}),
        title: input?.title?.trim() || `新节点 ${count + 1}`,
        summary: input?.summary ?? '',
        keyPoints: [],
        links: [],
        order,
        ...(chapterIds.length ? { chapterIds } : {}),
        ...(input?.sourceOutlineId ? { sourceOutlineId: input.sourceOutlineId } : {}),
        createdAt: now,
        updatedAt: now,
      }
      afterChange({ storyNodes: [...s.storyNodes, node] })
      return node
    },

    updateStoryNode(id, patch) {
      const s = get()
      const target = s.storyNodes.find((n) => n.id === id)
      if (!target) return
      const book = s.books.find((b) => b.id === target.bookId)
      const n: StoryNode = { ...target }
      if ('volumeId' in patch) {
        if (patch.volumeId && book?.volumes.some((v) => v.id === patch.volumeId)) n.volumeId = patch.volumeId
        else delete n.volumeId
      }
      if ('chapterIds' in patch) {
        const valid = new Set((book?.volumes ?? []).flatMap((v) => v.chapters.map((c) => c.id)))
        const ids = Array.from(new Set((Array.isArray(patch.chapterIds) ? patch.chapterIds : []).filter((cid) => valid.has(cid))))
        if (ids.length) n.chapterIds = ids
        else delete n.chapterIds
      }
      if ('dueDate' in patch) {
        if (patch.dueDate && patch.dueDate.trim()) n.dueDate = patch.dueDate.trim()
        else delete n.dueDate
      }
      if (patch.title !== undefined) n.title = patch.title
      if (patch.summary !== undefined) n.summary = patch.summary
      if (patch.plannedWords !== undefined) {
        const w = Math.floor(Number(patch.plannedWords))
        if (w > 0) n.plannedWords = w
        else delete n.plannedWords
      }
      if (patch.manualDone !== undefined) {
        if (patch.manualDone) n.manualDone = true
        else delete n.manualDone
      }
      if (patch.tags !== undefined) n.tags = patch.tags
      if (patch.order !== undefined) n.order = patch.order
      n.updatedAt = Date.now()
      afterChange({ storyNodes: s.storyNodes.map((x) => (x.id === id ? n : x)) })
    },

    removeStoryNode(id) {
      const s = get()
      const next = s.storyNodes.filter((n) => n.id !== id)
      if (next.length === s.storyNodes.length) return
      afterChange({ storyNodes: next })
    },

    addKeyPoint(nodeId, text, keywords) {
      const s = get()
      const target = s.storyNodes.find((n) => n.id === nodeId)
      const t = text.trim()
      if (!target || !t) return null
      const kws = (keywords ?? []).map((k) => k.trim()).filter(Boolean)
      const kp: StoryNodeKeyPoint = { id: uid('kp'), text: t, done: false, ...(kws.length ? { keywords: kws } : {}) }
      const n: StoryNode = { ...target, keyPoints: [...target.keyPoints, kp], updatedAt: Date.now() }
      if (n.manualDone) delete n.manualDone
      afterChange({ storyNodes: s.storyNodes.map((x) => (x.id === nodeId ? n : x)) })
      return kp
    },

    updateKeyPoint(nodeId, kpId, patch) {
      const s = get()
      const target = s.storyNodes.find((n) => n.id === nodeId)
      if (!target) return
      let changed = false
      const keyPoints = target.keyPoints.map((kp) => {
        if (kp.id !== kpId) return kp
        changed = true
        const next: StoryNodeKeyPoint = { ...kp }
        if (patch.text !== undefined) next.text = patch.text
        if (patch.keywords !== undefined) {
          const kws = patch.keywords.map((k) => k.trim()).filter(Boolean)
          if (kws.length) next.keywords = kws
          else delete next.keywords
        }
        if (patch.done !== undefined) {
          next.done = !!patch.done
          if (next.done) next.doneAt = Date.now()
          else delete next.doneAt
        }
        return next
      })
      if (!changed) return
      const n: StoryNode = { ...target, keyPoints, updatedAt: Date.now() }
      afterChange({ storyNodes: s.storyNodes.map((x) => (x.id === nodeId ? n : x)) })
    },

    removeKeyPoint(nodeId, kpId) {
      const s = get()
      const target = s.storyNodes.find((n) => n.id === nodeId)
      if (!target) return
      const keyPoints = target.keyPoints.filter((k) => k.id !== kpId)
      if (keyPoints.length === target.keyPoints.length) return
      afterChange({
        storyNodes: s.storyNodes.map((x) => (x.id === nodeId ? { ...target, keyPoints, updatedAt: Date.now() } : x)),
      })
    },

    setStoryNodeCompleted(nodeId, done) {
      const s = get()
      const target = s.storyNodes.find((n) => n.id === nodeId)
      if (!target) return
      const n: StoryNode = { ...target, updatedAt: Date.now() }
      if (target.keyPoints.length > 0) {
        n.keyPoints = target.keyPoints.map((kp) => {
          if (done) return { ...kp, done: true, doneAt: Date.now() }
          const { doneAt: _doneAt, ...rest } = kp
          return { ...rest, done: false }
        })
      } else if (done) {
        n.manualDone = true
      } else {
        delete n.manualDone
      }
      afterChange({ storyNodes: s.storyNodes.map((x) => (x.id === nodeId ? n : x)) })
    },

    markKeyPointsDone(nodeId, kpIds) {
      const s = get()
      const target = s.storyNodes.find((n) => n.id === nodeId)
      if (!target || !kpIds.length) return
      const ids = new Set(kpIds)
      const now = Date.now()
      let changed = false
      const keyPoints = target.keyPoints.map((kp) => {
        if (!ids.has(kp.id) || kp.done) return kp
        changed = true
        return { ...kp, done: true, doneAt: now }
      })
      if (!changed) return
      afterChange({
        storyNodes: s.storyNodes.map((x) => (x.id === nodeId ? { ...target, keyPoints, updatedAt: now } : x)),
      })
    },

    addNodeLink(nodeId, kind, name, note) {
      const s = get()
      const target = s.storyNodes.find((n) => n.id === nodeId)
      const t = name.trim()
      if (!target || !t) return null
      const link: StoryNodeLink = { id: uid('nl'), kind, name: t }
      if (note?.trim()) link.note = note.trim()
      if (kind === 'foreshadow') link.resolved = false
      const n: StoryNode = { ...target, links: [...target.links, link], updatedAt: Date.now() }
      afterChange({ storyNodes: s.storyNodes.map((x) => (x.id === nodeId ? n : x)) })
      return link
    },

    updateNodeLink(nodeId, linkId, patch) {
      const s = get()
      const target = s.storyNodes.find((n) => n.id === nodeId)
      if (!target) return
      let changed = false
      const links = target.links.map((l) => {
        if (l.id !== linkId) return l
        changed = true
        const next: StoryNodeLink = { ...l, ...patch }
        if (!next.note) delete next.note
        if (next.kind !== 'foreshadow') delete next.resolved
        return next
      })
      if (!changed) return
      afterChange({
        storyNodes: s.storyNodes.map((x) => (x.id === nodeId ? { ...target, links, updatedAt: Date.now() } : x)),
      })
    },

    removeNodeLink(nodeId, linkId) {
      const s = get()
      const target = s.storyNodes.find((n) => n.id === nodeId)
      if (!target) return
      const links = target.links.filter((l) => l.id !== linkId)
      if (links.length === target.links.length) return
      afterChange({
        storyNodes: s.storyNodes.map((x) => (x.id === nodeId ? { ...target, links, updatedAt: Date.now() } : x)),
      })
    },

    addNodeWritingMs(nodeId, ms) {
      const s = get()
      const target = s.storyNodes.find((n) => n.id === nodeId)
      if (!target || !(ms > 0)) return
      const n: StoryNode = { ...target, writingMs: (target.writingMs ?? 0) + Math.round(ms) }
      afterChange({ storyNodes: s.storyNodes.map((x) => (x.id === nodeId ? n : x)) })
    },

    convertOutlineToStoryNode(outlineId) {
      const s = get()
      const book = s.books.find((b) => b.id === s.currentBookId)
      if (!book) return { ok: false, error: '请先打开一本书' }
      const outline = s.outlines.find((n) => n.id === outlineId && n.bookId === book.id)
      if (!outline) return { ok: false, error: '未找到对应的大纲节点' }
      const existed = s.storyNodes.find((n) => n.bookId === book.id && n.sourceOutlineId === outlineId)
      if (existed) return { ok: false, existed: true, node: existed }
      const draft = outlineToStoryDraft(outline)
      const node = get().addStoryNode({
        title: draft.title,
        summary: draft.summary,
        volumeId: null,
        sourceOutlineId: outlineId,
      })
      if (!node) return { ok: false, error: '创建小说节点失败' }
      return { ok: true, node }
    },

    convertStoryNodeToOutline(nodeId) {
      const s = get()
      const book = s.books.find((b) => b.id === s.currentBookId)
      if (!book) return { ok: false, error: '请先打开一本书' }
      const node = s.storyNodes.find((n) => n.id === nodeId && n.bookId === book.id)
      if (!node) return { ok: false, error: '未找到对应的小说节点' }
      const existed = s.outlines.find((n) => n.bookId === book.id && n.sourceStoryNodeId === nodeId)
      if (existed) return { ok: false, existed: true, outline: existed }
      const draft = storyNodeToOutlineDraft(node)
      const roots = s.outlines.filter((n) => n.parentId === null && n.bookId === book.id)
      const order = roots.reduce((m, n) => Math.max(m, n.order + 1), 0)
      const outline: OutlineNode = {
        id: uid('o'),
        bookId: book.id,
        parentId: null,
        title: draft.title,
        content: draft.content,
        order,
        collapsed: false,
        colorIndex: order % 6,
        children: [],
        sourceStoryNodeId: nodeId,
      }
      afterChange({ outlines: [...s.outlines, outline] })
      return { ok: true, outline }
    },

    pushVersion(chapterId, label) {
      const s = get()
      if (!chapterId) return null
      let book: Book | undefined
      let chapter: Chapter | undefined
      for (const b of s.books) {
        for (const v of b.volumes) {
          const c = v.chapters.find((x) => x.id === chapterId)
          if (c) {
            book = b
            chapter = c
            break
          }
        }
        if (book) break
      }
      if (!book || !chapter) return null
      const content = chapter.content ?? ''
      if (!content.trim()) return null
      const mine = s.history.filter((h) => h.chapterId === chapterId)
      const latest = mine[mine.length - 1]
      if (latest && latest.content === content) return null
      const version: ChapterVersion = {
        id: uid('h'),
        chapterId,
        bookId: book.id,
        content,
        createdAt: Date.now(),
        label: label || '手动快照',
        words: countChineseWords(content),
      }
      let history = [...s.history, version]
      const sameChapter = history.filter((h) => h.chapterId === chapterId)
      const excess = sameChapter.length - 50
      if (excess > 0) {
        const drop = new Set(sameChapter.slice(0, excess).map((h) => h.id))
        history = history.filter((h) => !drop.has(h.id))
      }
      afterChange({ history })
      return version
    },

    restoreVersion(versionId) {
      const s = get()
      const version = s.history.find((h) => h.id === versionId)
      if (!version) return false
      const book = s.books.find((b) => b.id === version.bookId)
      const chapter = book?.volumes.flatMap((v) => v.chapters).find((c) => c.id === version.chapterId)
      if (!book || !chapter) return false
      // 恢复前自动保存当前版本，方便反悔
      get().pushVersion(version.chapterId, '恢复前快照')
      const now = Date.now()
      const books = get().books.map((b) =>
        b.id !== version.bookId
          ? b
          : {
              ...b,
              updatedAt: now,
              volumes: b.volumes.map((v) => ({
                ...v,
                chapters: v.chapters.map((c) =>
                  c.id === version.chapterId
                    ? { ...c, content: version.content, updatedAt: now, rev: c.rev + 1, hash: contentHash(version.content) }
                    : c
                ),
              })),
            }
      )
      afterChange({ books })
      return true
    },

    deleteVersion(versionId) {
      const s = get()
      afterChange({ history: s.history.filter((h) => h.id !== versionId) })
    },

    addInspiration(title, content, tags = []) {
      const s = get()
      if (!s.currentBookId) return null
      const body = content.trim()
      const head = title.trim()
      if (!body && !head) return null
      const now = Date.now()
      const note: InspirationNote = {
        id: uid('n'),
        bookId: s.currentBookId,
        title: head,
        content: body,
        tags: normalizeTags(tags),
        pinned: false,
        createdAt: now,
        updatedAt: now,
      }
      afterChange({ inspirations: [note, ...s.inspirations] })
      return note
    },

    updateInspiration(id, patch) {
      const s = get()
      const now = Date.now()
      const inspirations = s.inspirations.map((n) => {
        if (n.id !== id) return n
        const next: InspirationNote = { ...n, updatedAt: now }
        if (patch.title !== undefined) next.title = patch.title.trim()
        if (patch.content !== undefined) next.content = patch.content.trim()
        if (patch.tags !== undefined) next.tags = normalizeTags(patch.tags)
        if (patch.pinned !== undefined) next.pinned = patch.pinned
        return next
      })
      afterChange({ inspirations })
    },

    removeInspiration(id) {
      const s = get()
      afterChange({ inspirations: s.inspirations.filter((n) => n.id !== id) })
    },

    toggleFavorite(n) {
      const s = get()
      const exists = s.favoriteNames.some((x) => x.full === n.full)
      afterChange({
        favoriteNames: exists ? s.favoriteNames.filter((x) => x.full !== n.full) : [...s.favoriteNames, n],
      })
    },

    rollNames(category, subCategory, gender = 'n', count = 6) {
      return generateNameBatch(count, { category, subCategory, gender })
    },

    addSensitiveWords(words) {
      const s = get()
      const existing = new Set<string>([...BUILTIN_SENSITIVE_WORDS, ...s.sensitiveWords])
      const next = [...s.sensitiveWords]
      let added = 0
      for (const raw of words) {
        const w = String(raw ?? '').trim()
        if (!w || existing.has(w)) continue
        existing.add(w)
        next.push(w)
        added++
      }
      if (added > 0) afterChange({ sensitiveWords: next })
      return added
    },

    removeSensitiveWord(word) {
      const s = get()
      const next = s.sensitiveWords.filter((w) => w !== word)
      if (next.length === s.sensitiveWords.length) return
      afterChange({ sensitiveWords: next })
    },

    updateFeeSettings(patch) {
      const s = get()
      const cur = s.feeSettings
      const next: FeeSettings = {
        pricePerK:
          typeof patch.pricePerK === 'number' && Number.isFinite(patch.pricePerK) && patch.pricePerK >= 0
            ? Math.round(patch.pricePerK * 100) / 100
            : cur.pricePerK,
        dailyWords:
          typeof patch.dailyWords === 'number' && Number.isFinite(patch.dailyWords) && patch.dailyWords >= 0
            ? Math.round(patch.dailyWords)
            : cur.dailyWords,
        daysPerMonth:
          typeof patch.daysPerMonth === 'number' && Number.isFinite(patch.daysPerMonth)
            ? Math.min(31, Math.max(1, Math.round(patch.daysPerMonth)))
            : cur.daysPerMonth,
      }
      afterChange({ feeSettings: next })
    },

    updatePomodoroSettings(patch) {
      const s = get()
      const cur = s.pomodoro
      const next: PomodoroSettings = {
        focusMin:
          typeof patch.focusMin === 'number' && Number.isFinite(patch.focusMin)
            ? Math.min(120, Math.max(1, Math.round(patch.focusMin)))
            : cur.focusMin,
        breakMin:
          typeof patch.breakMin === 'number' && Number.isFinite(patch.breakMin)
            ? Math.min(60, Math.max(1, Math.round(patch.breakMin)))
            : cur.breakMin,
        records: cur.records,
      }
      if (next.focusMin === cur.focusMin && next.breakMin === cur.breakMin) return
      afterChange({ pomodoro: next })
    },

    recordPomodoro(minutes) {
      const s = get()
      const key = todayKey()
      const mins = Math.max(1, Math.round(minutes || 0))
      const records = s.pomodoro.records.slice()
      const idx = records.findIndex((r) => r.date === key)
      if (idx >= 0) {
        records[idx] = { ...records[idx], count: records[idx].count + 1, minutes: records[idx].minutes + mins }
      } else {
        records.push({ date: key, count: 1, minutes: mins })
      }
      const trimmed = records.length > 120 ? records.slice(-120) : records
      afterChange({ pomodoro: { ...s.pomodoro, records: trimmed } })
    },

    addSession(session) {
      const s = get()
      const sessions = [...s.sessions, session]
      const trimmed = sessions.length > 500 ? sessions.slice(-500) : sessions
      afterChange({ sessions: trimmed })
    },
  }
})

function normalizeTags(raw: string[] | string): string[] {
  const list = Array.isArray(raw) ? raw : String(raw || '').split(/[,，、;；\s#]+/)
  const out: string[] = []
  for (const t of list) {
    const v = String(t).trim().replace(/^#+/, '')
    if (v && !out.includes(v) && v.length <= 20) out.push(v)
    if (out.length >= 10) break
  }
  return out
}

/** 导出当前项目的可序列化快照（供云同步引擎抽取条目 / 计算哈希）。 */
export function snapshotProject(): MobileProjectData {
  return serialize(useProject.getState())
}

/** 导出当前书名/章节/字数的常用选择器（纯函数，供各页面复用）。 */
export function selectCurrentBook(s: Pick<AppState, 'books' | 'currentBookId'>): Book | null {
  return s.books.find((b) => b.id === s.currentBookId) ?? null
}
export function selectCurrentChapter(s: Pick<AppState, 'books' | 'currentBookId' | 'currentChapterId'>): Chapter | null {
  const book = selectCurrentBook(s)
  if (!book) return null
  for (const v of book.volumes) {
    const c = v.chapters.find((x) => x.id === s.currentChapterId)
    if (c) return c
  }
  return null
}
export function selectTotalWords(book: Book | null): number {
  if (!book) return 0
  return book.volumes.reduce((sum, v) => sum + v.chapters.reduce((n, c) => n + countWords(c.content), 0), 0)
}
function countWords(t: string): number {
  return countChineseWords(t)
}
