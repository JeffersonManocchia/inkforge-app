/**
 * 小说节点写作计时（内存态运行，与桌面端 StoryNodesWindow 计时逻辑同构）：
 * - 计时绑定到单个节点，可切到「码字」页或其它标签页继续累计（App.tsx 根部每秒 tick）；
 * - 计时期间每 30 秒把已过时长结算写入 StoryNode.writingMs（随草稿持久化）；
 * - 暂停 / 切换节点 / 切换书籍 / 删除节点 / 退到后台时自动结算；强杀应用即解除。
 */
import { create } from 'zustand'
import type { StoryNode } from './core'
import { useProject } from './store'

/** 30 秒自动累计一次，避免异常退出丢太多时长（与桌面端一致）。 */
const AUTO_COMMIT_MS = 30000

interface NodeTimerState {
  /** 计时中的节点 id；空串表示未计时 */
  nodeId: string
  /** 当前计时段开始时间戳（毫秒）；0 表示未计时 */
  startedAt: number
  /** 最近一次刷新时间（仅用于运行中的实时显示） */
  now: number
  /** 结算当前计时段并开始为指定节点计时（会先结算上一个节点） */
  start: (nodeId: string) => void
  /** 结算当前计时段并停止计时 */
  pause: () => void
  /** 直接停止计时且不结算（节点被删除等场景） */
  stop: () => void
  /** 立刻把已过时长累计到节点但保持计时（切后台落盘 / 每 30 秒自动累计） */
  checkpoint: () => void
  /** 每秒刷新显示；满 30 秒自动累计一次；节点已不存在时自动停止 */
  tick: () => void
}

export const useNodeTimer = create<NodeTimerState>((set, get) => ({
  nodeId: '',
  startedAt: 0,
  now: Date.now(),

  start(nodeId) {
    const s = get()
    if (s.nodeId === nodeId && s.startedAt > 0) return
    get().pause()
    const now = Date.now()
    set({ nodeId, startedAt: now, now })
  },

  pause() {
    const s = get()
    if (!s.nodeId || !s.startedAt) {
      if (s.nodeId || s.startedAt) set({ nodeId: '', startedAt: 0, now: Date.now() })
      return
    }
    const elapsed = Math.max(0, Date.now() - s.startedAt)
    // 不足 1 秒的误触不计入累计（与桌面端一致）
    if (elapsed >= 1000) {
      useProject.getState().addNodeWritingMs(s.nodeId, elapsed)
    }
    set({ nodeId: '', startedAt: 0, now: Date.now() })
  },

  stop() {
    const s = get()
    if (!s.nodeId && !s.startedAt) return
    set({ nodeId: '', startedAt: 0, now: Date.now() })
  },

  checkpoint() {
    const s = get()
    if (!s.nodeId || !s.startedAt) return
    const now = Date.now()
    const elapsed = Math.max(0, now - s.startedAt)
    if (elapsed >= 1000) useProject.getState().addNodeWritingMs(s.nodeId, elapsed)
    set({ startedAt: now, now })
  },

  tick() {
    const s = get()
    if (!s.nodeId || !s.startedAt) return
    const now = Date.now()
    const node = useProject.getState().storyNodes.find((n) => n.id === s.nodeId)
    if (!node) {
      // 节点被删除或切走：直接停止，不再结算
      set({ nodeId: '', startedAt: 0, now })
      return
    }
    if (now - s.startedAt >= AUTO_COMMIT_MS) {
      useProject.getState().addNodeWritingMs(s.nodeId, now - s.startedAt)
      set({ startedAt: now, now })
    } else {
      set({ now })
    }
  },
}))

/** 某节点包含当前计时段在内的实时累计写作毫秒数。 */
export function liveWritingMs(node: Pick<StoryNode, 'id' | 'writingMs'>, nodeId: string, startedAt: number, now: number): number {
  const base = node.writingMs ?? 0
  if (nodeId === node.id && startedAt > 0) return base + Math.max(0, now - startedAt)
  return base
}

/** 毫秒 → 可读时长（与桌面端 fmtMs 一致：不足 1 分钟显示秒，否则显示分钟 / 小时）。 */
export function formatWritingMs(ms: number): string {
  const safe = Math.max(0, Math.round(ms || 0))
  const totalMin = Math.floor(safe / 60000)
  if (totalMin <= 0) return `${Math.floor(safe / 1000)} 秒`
  const h = Math.floor(totalMin / 60)
  const m = totalMin % 60
  return h > 0 ? `${h} 小时 ${m} 分` : `${m} 分钟`
}
