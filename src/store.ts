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
  generateNameBatch,
  type Book,
  type Chapter,
  type ChapterVersion,
  type Character,
  type CharacterRelation,
  type FeeSettings,
  type FormatPreset,
  type GeneratedName,
  type InspirationNote,
  type NameCategoryId,
  type OutlineNode,
  type ProjectData,
  type Volume,
} from './core'
import { loadRaw, saveRaw } from './storage'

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

function makeVolume(title: string, bookId: string, order: number): Volume {
  const v: Volume = { id: uid('v'), bookId, title, order, chapters: [] }
  v.chapters.push(makeChapter('第一章', v.id, 0))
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
  history: ChapterVersion[]
  inspirations: InspirationNote[]
  presets: FormatPreset[]
  favoriteNames: GeneratedName[]
  sensitiveWords: string[]
  feeSettings: FeeSettings
  currentBookId: string
  currentChapterId: string
  presetId: string
  loaded: boolean
  saveState: SaveState
  savedAt: number

  hydrate: () => Promise<void>
  persist: () => void
  flush: () => Promise<void>

  addBook: (title: string, author?: string, targetWords?: number) => Book | null
  updateBook: (bookId: string, patch: Partial<Pick<Book, 'title' | 'author' | 'targetWords'>>) => void
  deleteBook: (bookId: string) => boolean
  selectBook: (bookId: string) => void
  selectChapter: (chapterId: string) => void

  addVolume: () => void
  renameVolume: (volumeId: string, title: string) => void
  addChapter: (volumeId: string) => Chapter | null
  renameChapter: (chapterId: string, title: string) => void
  deleteChapter: (chapterId: string) => void
  updateContent: (content: string) => void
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
}

let saveTimer: ReturnType<typeof setTimeout> | null = null

function serialize(s: AppState): MobileProjectData {
  return {
    version: 1,
    books: s.books,
    characters: s.characters,
    relations: s.relations,
    outlines: s.outlines.map(({ children: _children, ...n }) => n as OutlineNode),
    sessions: [],
    history: s.history,
    inspirations: s.inspirations,
    presets: s.presets,
    favoriteNames: s.favoriteNames,
    sensitiveWords: s.sensitiveWords,
    feeSettings: s.feeSettings,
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
    history: [],
    inspirations: [],
    presets: mergePresets(),
    favoriteNames: [],
    sensitiveWords: [],
    feeSettings: mergeFeeSettings(),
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
            history: d.history ?? [],
            inspirations: d.inspirations ?? [],
            presets: mergePresets(d.presets),
            favoriteNames: d.favoriteNames ?? [],
            sensitiveWords: (d.sensitiveWords ?? []).filter((w) => typeof w === 'string' && w.trim()).map((w) => w.trim()),
            feeSettings: mergeFeeSettings(d.feeSettings),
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
        history: [],
        inspirations: [],
        presets: mergePresets(),
        favoriteNames: [],
        sensitiveWords: [],
        feeSettings: mergeFeeSettings(),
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

    addBook(title, author = '作者', targetWords) {
      const t = title.trim()
      if (!t) return null
      const id = uid('b')
      const now = Date.now()
      const v: Volume = { id: uid('v'), bookId: id, title: '第一卷', order: 0, chapters: [] }
      const c = makeChapter('第一章', v.id, 0)
      v.chapters.push(c)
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
      const v = makeVolume(`第${book.volumes.length + 1}卷`, book.id, book.volumes.length)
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

    addChapter(volumeId) {
      const s = get()
      const book = s.books.find((b) => b.id === s.currentBookId)
      if (!book) return null
      const vol = book.volumes.find((v) => v.id === volumeId)
      if (!vol) return null
      const c = makeChapter(`第${vol.chapters.length + 1}章`, vol.id, vol.chapters.length)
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
          const c = makeChapter('第一章', v.id, 0)
          nextBooks = nextBooks.map((b) =>
            b.id === book.id ? { ...b, volumes: b.volumes.map((x) => (x.id === v.id ? { ...x, chapters: [c] } : x)) } : b
          )
          afterChange({ books: nextBooks, currentChapterId: c.id })
          return
        }
      }
      afterChange({ books: nextBooks })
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
                chapters: v.chapters.map((c) =>
                  c.id === s.currentChapterId ? { ...c, content, updatedAt: now, rev: c.rev + 1, hash: contentHash(content) } : c
                ),
              })),
            }
      )
      afterChange({ books })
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
