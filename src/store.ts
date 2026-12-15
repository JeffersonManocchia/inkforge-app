/**
 * 移动端项目状态：与桌面端共享同一份领域模型（src/core），
 * 采用不可变更新 + 650ms 防抖自动保存到 AsyncStorage。
 */
import { create } from 'zustand'
import {
  BUILTIN_PRESETS,
  DEFAULT_PRESET,
  applyLayout,
  contentHash,
  countChineseWords,
  generateNameBatch,
  type Book,
  type Chapter,
  type Character,
  type CharacterRelation,
  type FormatPreset,
  type GeneratedName,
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
  presets: FormatPreset[]
  favoriteNames: GeneratedName[]
  currentBookId: string
  currentChapterId: string
  presetId: string
  loaded: boolean
  saveState: SaveState
  savedAt: number

  hydrate: () => Promise<void>
  persist: () => void
  flush: () => Promise<void>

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

  toggleFavorite: (n: GeneratedName) => void
  rollNames: (category: NameCategoryId | string, subCategory?: string, gender?: 'm' | 'f' | 'n', count?: number) => GeneratedName[]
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
    presets: s.presets,
    favoriteNames: s.favoriteNames,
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
    presets: mergePresets(),
    favoriteNames: [],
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
            presets: mergePresets(d.presets),
            favoriteNames: d.favoriteNames ?? [],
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
        presets: mergePresets(),
        favoriteNames: [],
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
          ? { ...b, volumes: b.volumes.map((v) => (v.id === volumeId ? { ...v, chapters: [...v.chapters, c] } : v)) }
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
      afterChange({ outlines: s.outlines.map((n) => ({ ...n, collapsed })) })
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
  }
})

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
