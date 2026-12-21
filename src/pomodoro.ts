/**
 * 番茄钟运行时（内存态）：在弹层关闭、切换底部标签页时继续保持计时；
 * 时长设置与完成记录持久化在 project store（ProjectData.pomodoro，与桌面端同构）。
 */
import { Platform, Vibration } from 'react-native'
import { create } from 'zustand'
import { useProject } from './store'

export type PomodoroPhase = 'focus' | 'break'

interface PomodoroRuntimeState {
  phase: PomodoroPhase
  running: boolean
  remainingMs: number
  totalMs: number
  /** 运行中的目标结束时间戳（暂停 / 归零后为 0） */
  endAt: number
  start: () => void
  pause: () => void
  reset: () => void
  skip: () => void
  tick: () => void
  /** 设置变更后（未运行状态下）同步当前阶段剩余时长 */
  syncSettings: () => void
}

export function phaseDurationMs(phase: PomodoroPhase): number {
  const p = useProject.getState().pomodoro
  return Math.max(1, phase === 'focus' ? p.focusMin : p.breakMin) * 60000
}

function initialMs(): number {
  const p = useProject.getState().pomodoro
  return Math.max(1, p.focusMin) * 60000
}

export const usePomodoro = create<PomodoroRuntimeState>((set, get) => ({
  phase: 'focus',
  running: false,
  remainingMs: initialMs(),
  totalMs: initialMs(),
  endAt: 0,

  start() {
    const s = get()
    if (s.running) return
    const total = phaseDurationMs(s.phase)
    const remaining = s.remainingMs > 0 && s.remainingMs <= total ? s.remainingMs : total
    set({ running: true, remainingMs: remaining, totalMs: total, endAt: Date.now() + remaining })
  },

  pause() {
    const s = get()
    if (!s.running) return
    set({ running: false, remainingMs: Math.max(0, s.endAt - Date.now()), endAt: 0 })
  },

  reset() {
    const ms = phaseDurationMs('focus')
    set({ phase: 'focus', running: false, remainingMs: ms, totalMs: ms, endAt: 0 })
  },

  skip() {
    const next: PomodoroPhase = get().phase === 'focus' ? 'break' : 'focus'
    const ms = phaseDurationMs(next)
    set({ phase: next, running: false, remainingMs: ms, totalMs: ms, endAt: 0 })
  },

  tick() {
    const s = get()
    if (!s.running) return
    const rem = Math.max(0, s.endAt - Date.now())
    if (rem > 0) {
      // 约每 200ms 刷新一次显示，避免高频重渲染
      if (Math.abs(rem - s.remainingMs) >= 180) set({ remainingMs: rem })
      return
    }
    // 到点：专注阶段记一次番茄；切到下一阶段并停下等待手动开始（与桌面端一致）
    const finished = s.phase
    if (finished === 'focus') {
      const p = useProject.getState().pomodoro
      useProject.getState().recordPomodoro(p.focusMin)
    }
    if (Platform.OS !== 'web') {
      try {
        Vibration.vibrate([0, 180, 120, 180])
      } catch {
        /* 设备不支持震动时忽略 */
      }
    }
    const next: PomodoroPhase = finished === 'focus' ? 'break' : 'focus'
    const ms = phaseDurationMs(next)
    set({ phase: next, running: false, remainingMs: ms, totalMs: ms, endAt: 0 })
  },

  syncSettings() {
    const s = get()
    if (s.running) return
    const ms = phaseDurationMs(s.phase)
    set({ remainingMs: ms, totalMs: ms })
  },
}))

/** 毫秒 → mm:ss（向上取整秒，避免 00:00 提前显示而尚未完成）。 */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}
