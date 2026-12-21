/**
 * 强制锁定运行时（内存态）：锁定期间限制切换书籍 / 章节与调整目录；
 * 当前章新增字数达到目标或倒计时结束时自动解锁并提示。
 * 不做持久化——强杀应用即自动解除，避免用户被无法解除的锁定困住。
 */
import { Platform, Vibration } from 'react-native'
import { create } from 'zustand'
import { countChineseWords } from './core'
import { selectCurrentChapter, useProject } from './store'

export interface LockStartOptions {
  goalChars: number
  goalMinutes: number
}

export interface LockResult {
  goalChars: number
  goalMinutes: number
  gainedChars: number
  elapsedMs: number
  reason: 'chars' | 'time'
}

interface LockRuntimeState {
  active: boolean
  bookId: string
  chapterId: string
  /** 开始锁定时当前章的字数基线 */
  startWords: number
  startAt: number
  endAt: number
  goalChars: number
  goalMinutes: number
  /** 最近一次完成的结果，界面提示后清除 */
  finished: LockResult | null
  start: (opts: LockStartOptions) => boolean
  abandon: () => void
  tick: () => void
  clearFinished: () => void
}

export function clampLockChars(n: number): number {
  if (!Number.isFinite(n)) return 1000
  return Math.min(50000, Math.max(50, Math.round(n)))
}

export function clampLockMinutes(n: number): number {
  if (!Number.isFinite(n)) return 30
  return Math.min(240, Math.max(1, Math.round(n)))
}

/** 当前章实时字数（锁定期间不允许切章；若当前章被外部移除则按 0 计）。 */
export function currentLockWords(): number {
  const st = useProject.getState()
  const chapter = selectCurrentChapter({
    books: st.books,
    currentBookId: st.currentBookId,
    currentChapterId: st.currentChapterId,
  })
  return countChineseWords(chapter?.content ?? '')
}

function vibrate() {
  if (Platform.OS === 'web') return
  try {
    Vibration.vibrate([0, 180, 120, 180])
  } catch {
    /* 设备不支持震动时忽略 */
  }
}

export const useLock = create<LockRuntimeState>((set, get) => ({
  active: false,
  bookId: '',
  chapterId: '',
  startWords: 0,
  startAt: 0,
  endAt: 0,
  goalChars: 1000,
  goalMinutes: 30,
  finished: null,

  start(opts) {
    const st = useProject.getState()
    const chapter = selectCurrentChapter({
      books: st.books,
      currentBookId: st.currentBookId,
      currentChapterId: st.currentChapterId,
    })
    if (!chapter) return false
    const goalChars = clampLockChars(opts.goalChars)
    const goalMinutes = clampLockMinutes(opts.goalMinutes)
    const now = Date.now()
    set({
      active: true,
      bookId: st.currentBookId,
      chapterId: chapter.id,
      startWords: countChineseWords(chapter.content ?? ''),
      startAt: now,
      endAt: now + goalMinutes * 60000,
      goalChars,
      goalMinutes,
      finished: null,
    })
    return true
  },

  abandon() {
    if (!get().active) return
    set({ active: false, endAt: 0 })
  },

  tick() {
    const s = get()
    if (!s.active) return
    const now = Date.now()
    const gained = Math.max(0, currentLockWords() - s.startWords)
    const timeUp = now >= s.endAt
    if (gained < s.goalChars && !timeUp) return
    const reason: LockResult['reason'] = gained >= s.goalChars ? 'chars' : 'time'
    vibrate()
    set({
      active: false,
      endAt: 0,
      finished: {
        goalChars: s.goalChars,
        goalMinutes: s.goalMinutes,
        gainedChars: gained,
        elapsedMs: Math.max(0, now - s.startAt),
        reason,
      },
    })
  },

  clearFinished() {
    if (get().finished) set({ finished: null })
  },
}))

/** 锁定结果提示文案。 */
export function formatLockResult(r: LockResult): string {
  const mins = Math.max(1, Math.round(r.elapsedMs / 60000))
  const head =
    r.reason === 'chars'
      ? `已写 +${r.gainedChars} 字，达成目标 ${r.goalChars} 字`
      : `已到 ${r.goalMinutes} 分钟，共写 +${r.gainedChars} 字`
  return `${head}，用时约 ${mins} 分钟。锁定已解除，可以切换章节或休息一下了。`
}
