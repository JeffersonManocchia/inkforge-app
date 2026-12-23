/**
 * 移动端云同步运行时：登录态（邮箱验证码）、同步状态机、自动同步调度与基线持久化。
 * 合并规则全部来自共享核心 core/sync/engine（与桌面端同一份代码）；本文件只做 I/O 编排与写回 store。
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import { create } from 'zustand'
import {
  createEmptySyncBase,
  extractSyncRecords,
  isStarterProject,
  reconcileSync,
  type SyncBase,
} from './core'
import { getCloud } from './cloud'
import { fetchCloudUser, pullSyncRecords, pushSyncRecords, signOutCloud } from './cloudAdapter'
import { snapshotProject, useProject, type MobileProjectData } from './store'
import { setLocalChangeListener } from './syncBus'

/** 本机同步基线 / 开关的存储键（与草稿分开存放，不随草稿导出）。 */
export const SYNC_META_KEY = 'inkforge.sync.v1'
/** 与 core sync/engine 的删除墓碑哨兵一致。 */
const SYNC_DELETED = '~del'
const AUTO_SYNC_DELAY = 2000
const FOREGROUND_THROTTLE = 30000

export interface SyncUser {
  id: string
  name?: string
  email?: string
}

export interface SyncSummary {
  pushed: number
  applied: number
  conflicts: number
  adopted: boolean
  at: number
}

export interface SyncOutcome {
  ok: boolean
  error?: string
  pushed?: number
  applied?: number
  conflicts?: number
  adopted?: boolean
  changed?: boolean
}

interface SyncMeta {
  base: SyncBase
  lastSyncAt: number
  autoSync: boolean
  userId?: string
  /** 本机时钟偏移（毫秒，服务端时间 - 本机时间）：用于把冲突时间对齐到服务端时钟。 */
  clockOffsetMs?: number
}

function emptyMeta(): SyncMeta {
  return { base: createEmptySyncBase(), lastSyncAt: 0, autoSync: true }
}

async function readMeta(): Promise<SyncMeta> {
  try {
    const raw = await AsyncStorage.getItem(SYNC_META_KEY)
    if (!raw) return emptyMeta()
    const d = JSON.parse(raw) as Partial<SyncMeta> | null
    if (!d || typeof d !== 'object') return emptyMeta()
    const hashes: Record<string, string> = {}
    const src = d.base && typeof d.base === 'object' ? (d.base as Partial<SyncBase>).hashes : undefined
    if (src && typeof src === 'object') {
      for (const [k, v] of Object.entries(src)) if (typeof v === 'string') hashes[k] = v
    }
    const fieldHashes: Record<string, Record<string, string>> = {}
    const fsrc = d.base && typeof d.base === 'object' ? (d.base as Partial<SyncBase>).fieldHashes : undefined
    if (fsrc && typeof fsrc === 'object') {
      for (const [k, m] of Object.entries(fsrc)) {
        if (m && typeof m === 'object' && !Array.isArray(m)) {
          const mm: Record<string, string> = {}
          for (const [f, h] of Object.entries(m as Record<string, unknown>)) if (typeof h === 'string') mm[f] = h
          if (Object.keys(mm).length) fieldHashes[k] = mm
        }
      }
    }
    const lastSeq = Number(d.base?.lastSeq)
    return {
      base: { lastSeq: Number.isFinite(lastSeq) && lastSeq > 0 ? lastSeq : 0, hashes, fieldHashes },
      lastSyncAt: typeof d.lastSyncAt === 'number' ? d.lastSyncAt : 0,
      autoSync: d.autoSync !== false,
      userId: typeof d.userId === 'string' ? d.userId : undefined,
      clockOffsetMs:
        typeof d.clockOffsetMs === 'number' && Number.isFinite(d.clockOffsetMs) ? d.clockOffsetMs : undefined,
    }
  } catch {
    return emptyMeta()
  }
}

async function writeMeta(meta: SyncMeta): Promise<void> {
  try {
    await AsyncStorage.setItem(SYNC_META_KEY, JSON.stringify(meta))
  } catch {
    /* 写入失败只影响增量基线，下次同步会重新对齐 */
  }
}

let metaCache: SyncMeta | null = null
let metaLoading: Promise<SyncMeta> | null = null
let syncInFlight = false
let autoTimer: ReturnType<typeof setTimeout> | null = null
let syncRetryTimer: ReturnType<typeof setTimeout> | null = null
const MAX_SYNC_RETRIES = 4
const RETRY_DELAYS_MS = [2000, 4000, 8000, 15000]
let retryCount = 0
let lastForegroundAt = 0
let listenerBound = false

async function ensureMetaLoaded(): Promise<SyncMeta> {
  if (metaCache) return metaCache
  if (!metaLoading) metaLoading = readMeta()
  metaCache = await metaLoading
  metaLoading = null
  return metaCache
}

/** 本地相对基线尚未上传的条目数（删除也算改动）。 */
function countPendingLocalRecords(base: SyncBase): number {
  let project: MobileProjectData
  try {
    project = snapshotProject()
  } catch {
    return 0
  }
  const records = extractSyncRecords(project)
  const hasBase = base.lastSeq > 0 || Object.keys(base.hashes).length > 0
  if (!hasBase) return isStarterProject(project) ? 0 : records.length
  let n = 0
  const seen = new Set<string>()
  for (const r of records) {
    seen.add(r.key)
    if (base.hashes[r.key] !== r.hash) n++
  }
  for (const [k, h] of Object.entries(base.hashes)) {
    if (h !== SYNC_DELETED && !seen.has(k)) n++
  }
  return n
}

function hasAnyBase(base: SyncBase): boolean {
  return base.lastSeq > 0 || Object.keys(base.hashes).length > 0
}

function scheduleAutoSync(): void {
  if (!listenerBound) return
  const st = useSync.getState()
  if (!st.initialized || !st.user || !st.autoSync || st.syncing) return
  const meta = metaCache
  if (!meta) return
  if (countPendingLocalRecords(meta.base) === 0) return
  if (autoTimer) clearTimeout(autoTimer)
  autoTimer = setTimeout(() => {
    autoTimer = null
    void useSync.getState().syncNow({ auto: true })
  }, AUTO_SYNC_DELAY)
}

async function waitForProjectLoaded(): Promise<boolean> {
  for (let i = 0; i < 80; i++) {
    if (useProject.getState().loaded) return true
    await new Promise((r) => setTimeout(r, 50))
  }
  return useProject.getState().loaded
}

interface SyncState {
  initialized: boolean
  user: SyncUser | null
  syncing: boolean
  autoSync: boolean
  lastSyncAt: number
  statusText: string
  lastError: string
  /** 连续失败次数（自动重试计数），成功后清零。 */
  retryCount: number
  summary: SyncSummary | null
  /** 邮箱验证码登录弹层是否打开（与 AI 弹层同样按需挂载，保证叠放次序） */
  sheetOpen: boolean

  openSheet: () => void
  closeSheet: () => void
  init: () => Promise<void>
  setAutoSync: (on: boolean) => void
  syncNow: (opts?: { auto?: boolean; retry?: boolean }) => Promise<SyncOutcome>
  sendCode: (email: string) => Promise<{ ok: boolean; error?: string; verificationId?: string; isExistingUser?: boolean }>
  verifyCode: (args: {
    email: string
    verificationId: string
    isExistingUser: boolean
    code: string
  }) => Promise<{ ok: boolean; error?: string }>
  signOut: () => Promise<void>
}

export const useSync = create<SyncState>((set, get) => ({
  initialized: false,
  user: null,
  syncing: false,
  autoSync: true,
  lastSyncAt: 0,
  statusText: '未登录云端',
  lastError: '',
  retryCount: 0,
  summary: null,
  sheetOpen: false,

  openSheet() {
    set({ sheetOpen: true })
  },

  closeSheet() {
    set({ sheetOpen: false })
  },

  async init() {
    if (get().initialized) return
    if (!listenerBound) {
      listenerBound = true
      setLocalChangeListener(scheduleAutoSync)
    }
    const meta = await ensureMetaLoaded()
    set({ autoSync: meta.autoSync, lastSyncAt: meta.lastSyncAt })
    let user: SyncUser | null = null
    try {
      user = await fetchCloudUser()
    } catch {
      user = null
    }
    set({
      user,
      initialized: true,
      statusText: user ? (meta.lastSyncAt ? '已登录' : '已登录，等待同步') : '未登录云端',
    })
    if (user && meta.autoSync) {
      // 登录后自动同步一次：首次（无基线）或有未上传改动时执行
      const need = !hasAnyBase(meta.base) || countPendingLocalRecords(meta.base) > 0
      if (need) {
        await waitForProjectLoaded()
        void get().syncNow({ auto: true })
      }
    }
  },

  setAutoSync(on) {
    const meta = metaCache ?? emptyMeta()
    metaCache = { ...meta, autoSync: on }
    set({ autoSync: on })
    if (!on) clearSyncRetry()
    void writeMeta(metaCache)
    if (on) scheduleAutoSync()
  },

  async syncNow(opts) {
    if (syncInFlight) return { ok: false, error: '正在同步中' }
    if (!get().initialized) return { ok: false, error: '同步尚未初始化' }
    if (!useProject.getState().loaded) return { ok: false, error: '草稿尚未载入完成' }
    syncInFlight = true
    if (autoTimer) {
      clearTimeout(autoTimer)
      autoTimer = null
    }
    clearSyncRetry()
    if (!opts?.retry) retryCount = 0
    const startedAt = Date.now()
    set({ syncing: true, statusText: '正在同步…', lastError: '', retryCount })
    try {
      let user = get().user
      if (!user) {
        user = await fetchCloudUser()
        if (user) set({ user })
      }
      if (!user) {
        set({ syncing: false, statusText: '请先登录云端账号' })
        return { ok: false, error: '请先登录云端账号' }
      }
      const meta = await ensureMetaLoaded()
      const base = meta.base
      // 先把本地待同步修改落盘，保证内存与草稿一致
      await useProject.getState().flush()
      const pull = await pullSyncRecords(base.lastSeq)
      if (!pull.ok) {
        const err = pull.error || '拉取云端数据失败'
        failSync(err)
        return { ok: false, error: err }
      }
      const result = reconcileSync(snapshotProject(), base, pull.records, startedAt, {
        clockOffsetMs: meta.clockOffsetMs,
      })
      const applied = result.applied.upserts + result.applied.deletes
      if (result.changed) {
        useProject.getState().applyMergedProject(result.project)
      }
      let pushed = 0
      if (result.push.length) {
        set({ statusText: `正在上传 ${result.push.length} 项…` })
        const pr = await pushSyncRecords(result.push)
        if (!pr.ok) {
          // 推送失败：不推进基线；已应用的远端合并结果仍落盘，下次同步自动重试推送
          if (result.changed) await useProject.getState().flush()
          const err = pr.error || '上传失败'
          failSync(err)
          return { ok: false, error: err, applied, conflicts: result.conflicts.length, changed: result.changed }
        }
        pushed = result.push.length
        if (typeof pr.clockOffsetMs === 'number' && Number.isFinite(pr.clockOffsetMs)) {
          meta.clockOffsetMs = pr.clockOffsetMs
        }
      }
      const now = Date.now()
      metaCache = {
        base: result.base,
        lastSyncAt: now,
        autoSync: get().autoSync,
        userId: user.id,
        clockOffsetMs: meta.clockOffsetMs,
      }
      await writeMeta(metaCache)
      const summary: SyncSummary = {
        pushed,
        applied,
        conflicts: result.conflicts.length,
        adopted: result.adopted,
        at: now,
      }
      await useProject.getState().flush()
      let text = '已是最新'
      if (result.adopted) text = '已载入云端作品'
      else if (pushed || applied || result.conflicts.length) {
        const parts: string[] = []
        if (pushed) parts.push(`上传 ${pushed} 项`)
        if (applied) parts.push(`更新 ${applied} 项`)
        if (result.conflicts.length) parts.push(`冲突 ${result.conflicts.length} 个（已保留副本）`)
        text = `同步完成：${parts.join('，')}`
      }
      retryCount = 0
      set({ syncing: false, lastSyncAt: now, summary, statusText: text, lastError: '', retryCount: 0 })
      return {
        ok: true,
        pushed,
        applied,
        conflicts: result.conflicts.length,
        adopted: result.adopted,
        changed: result.changed,
      }
    } catch (e) {
      const err = e instanceof Error ? e.message : String(e)
      failSync(err)
      return { ok: false, error: err }
    } finally {
      syncInFlight = false
    }
  },

  async sendCode(email) {
    try {
      const cloud = await getCloud()
      const r = await cloud.auth.sendOtp({ email })
      if (r.error) return { ok: false, error: r.error.message || '发送验证码失败' }
      return { ok: true, verificationId: r.data.verificationId, isExistingUser: r.data.isExistingUser }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) }
    }
  },

  async verifyCode({ email, verificationId, isExistingUser, code }) {
    try {
      const cloud = await getCloud()
      const r = await cloud.auth.verifyOtp({ email, verificationId, isExistingUser, token: code })
      if (r.error) return { ok: false, error: r.error.message || '验证码错误' }
      const user = await fetchCloudUser()
      set({ user, lastError: '', statusText: user ? '已登录，准备同步…' : '登录状态异常' })
      if (user) {
        await waitForProjectLoaded()
        // 登录后立即同步一次（拉取云端作品 / 上传本地改动）
        void get().syncNow({ auto: false })
      }
      return { ok: Boolean(user), error: user ? undefined : '登录状态异常，请重试' }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) }
    }
  },

  async signOut() {
    if (autoTimer) {
      clearTimeout(autoTimer)
      autoTimer = null
    }
    try {
      await signOutCloud()
    } catch {
      /* 即使远端退出失败也清理本地登录态 */
    }
    // 清空基线，避免下一个账号沿用上一个账号的同步基线
    clearSyncRetry()
    retryCount = 0
    const meta = metaCache ?? emptyMeta()
    metaCache = { base: createEmptySyncBase(), lastSyncAt: 0, autoSync: meta.autoSync, clockOffsetMs: meta.clockOffsetMs }
    await writeMeta(metaCache)
    set({ user: null, lastSyncAt: 0, summary: null, statusText: '已退出登录', lastError: '', retryCount: 0 })
  },
}))

function clearSyncRetry(): void {
  if (syncRetryTimer) {
    clearTimeout(syncRetryTimer)
    syncRetryTimer = null
  }
}

/** 同步失败：记录错误并按指数退避安排自动重试（仅登录且开启自动同步时）。 */
function failSync(err: string): void {
  retryCount += 1
  const st = useSync.getState()
  if (!st.user || !st.autoSync || retryCount > MAX_SYNC_RETRIES) {
    const suffix = retryCount > MAX_SYNC_RETRIES ? `（已重试 ${MAX_SYNC_RETRIES} 次，可稍后手动重试）` : ''
    useSync.setState({ syncing: false, statusText: `同步失败：${err}${suffix}`, lastError: err, retryCount })
    return
  }
  const delay = RETRY_DELAYS_MS[Math.min(retryCount - 1, RETRY_DELAYS_MS.length - 1)]
  clearSyncRetry()
  useSync.setState({
    syncing: false,
    statusText: `同步失败：${err}（${Math.round(delay / 1000)} 秒后第 ${retryCount} 次重试）`,
    lastError: err,
    retryCount,
  })
  syncRetryTimer = setTimeout(() => {
    syncRetryTimer = null
    const s = useSync.getState()
    if (!s.user || !s.autoSync) return
    void s.syncNow({ auto: true, retry: true })
  }, delay)
}

/** 启动时离线 / 令牌过期未能恢复登录态：回到前台时段流重试恢复（30 秒内不重复）。 */
let lastRestoreAttemptAt = 0
async function retryRestoreUser(): Promise<void> {
  if (Date.now() - lastRestoreAttemptAt < FOREGROUND_THROTTLE) return
  lastRestoreAttemptAt = Date.now()
  try {
    const user = await fetchCloudUser()
    if (!user) return
    useSync.setState({ user, statusText: '已登录' })
    const meta = await ensureMetaLoaded()
    if (meta.autoSync && (!hasAnyBase(meta.base) || countPendingLocalRecords(meta.base) > 0)) {
      await waitForProjectLoaded()
      void useSync.getState().syncNow({ auto: true })
    }
  } catch {
    /* 仍不可用时等下一次前台事件再试 */
  }
}

/** 回到前台：已登录且开启自动同步时拉取一次云端变更（30 秒内不重复触发）。 */
export function foregroundSync(): void {
  const st = useSync.getState()
  if (!st.initialized) return
  if (!st.user) {
    void retryRestoreUser()
    return
  }
  if (!st.autoSync || st.syncing) return
  if (Date.now() - lastForegroundAt < FOREGROUND_THROTTLE) return
  lastForegroundAt = Date.now()
  void st.syncNow({ auto: true })
}

/** 切到后台前：若自动同步开启且有未上传改动，补一次同步（不等待结果）。 */
export function backgroundSync(): void {
  const st = useSync.getState()
  if (!st.initialized || !st.user || !st.autoSync || st.syncing) return
  const meta = metaCache
  if (!meta) return
  if (countPendingLocalRecords(meta.base) === 0) return
  void st.syncNow({ auto: true })
}

/** 本机是否还有未同步到云端的改动（供界面展示；基于当前内存基线）。 */
export function hasPendingLocalChanges(): boolean {
  if (!metaCache) return false
  return countPendingLocalRecords(metaCache.base) > 0
}
