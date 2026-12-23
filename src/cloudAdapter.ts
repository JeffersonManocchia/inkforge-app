/**
 * 移动端云同步适配器：sync_records 表的读写封装（与桌面端 cloudAdapter.ts 同协议）。
 *
 *  - 每个 (owner_id, collection, item_id) 一行；owner_id 由数据库 auth.uid() 默认填充，客户端不传。
 *  - 增量拉取：seq > sinceSeq，按 seq 升序分页。
 *  - 批量推送：按 (owner_id, collection, item_id) upsert，.select() 校验未被 RLS 过滤。
 *  - 合并 / 冲突 / 墓碑语义在共享核心 core/sync/engine 中，本文件不做业务判断。
 */
import {
  type RemoteSyncRecord,
  type SyncCollection,
  type SyncPushRecord,
} from './core'
import { getCloud, type CloudDatabase } from './cloud'

export interface CloudSyncUser {
  id: string
  name?: string
  email?: string
}

type SyncRecordRow = CloudDatabase['Tables']['sync_records']['Row']

const PULL_PAGE = 200
const PUSH_BATCH = 100
/** 单批推送的估算载荷上限（序列化后约 512KB）；超大章节单条自成一批。 */
const PUSH_MAX_PAYLOAD = 512 * 1024
const MAX_PULL_PAGES = 500

type SyncInsertRow = CloudDatabase['Tables']['sync_records']['Insert']

/** 按条数与估算载荷双重上限切分推送批次（避免一次请求体积过大）。 */
function chunkPushRows(rows: SyncInsertRow[]): SyncInsertRow[][] {
  const batches: SyncInsertRow[][] = []
  let cur: SyncInsertRow[] = []
  let curSize = 0
  for (const row of rows) {
    let size = 256
    try {
      size = JSON.stringify(row).length * 2 + 64
    } catch {
      size = 4096
    }
    if (cur.length && (cur.length >= PUSH_BATCH || curSize + size > PUSH_MAX_PAYLOAD)) {
      batches.push(cur)
      cur = []
      curSize = 0
    }
    cur.push(row)
    curSize += size
  }
  if (cur.length) batches.push(cur)
  return batches
}

/** 当前登录用户（仅读取本机会话）。 */
export async function fetchCloudUser(): Promise<CloudSyncUser | null> {
  const cloud = await getCloud()
  const { data: session, error } = await cloud.auth.getSession()
  if (error || !session) return null
  const u = session.user
  // getSession 还原的 user 可能不带 email，回落到原始会话载荷
  const raw = (u.raw ?? {}) as Record<string, unknown>
  const email = u.email || (typeof raw.email === 'string' ? raw.email : undefined)
  return { id: u.id, name: u.name || undefined, email }
}

export async function signOutCloud(): Promise<void> {
  const cloud = await getCloud()
  await cloud.auth.signOut()
}

export interface PullResult {
  ok: boolean
  records: RemoteSyncRecord[]
  maxSeq: number
  error?: string
}

/** 拉取 seq > sinceSeq 的全部远端记录（按 seq 升序分页）。 */
export async function pullSyncRecords(sinceSeq: number): Promise<PullResult> {
  const records: RemoteSyncRecord[] = []
  let maxSeq = sinceSeq
  let offset = 0
  try {
    const cloud = await getCloud()
    for (let page = 0; page < MAX_PULL_PAGES; page++) {
      const { data, error } = await cloud.database
        .from('sync_records')
        .select('collection, item_id, data, hash, deleted, client_updated_at, seq')
        .gt('seq', sinceSeq)
        .order('seq', { ascending: true })
        .range(offset, offset + PULL_PAGE - 1)
      if (error) return { ok: false, records: [], maxSeq, error: error.message || '拉取云端数据失败' }
      const rows = (data ?? []) as unknown as Array<Partial<SyncRecordRow>>
      for (const r of rows) {
        if (typeof r.collection !== 'string' || typeof r.item_id !== 'string') continue
        const seq = Number(r.seq ?? 0)
        if (!Number.isFinite(seq)) continue
        if (seq > maxSeq) maxSeq = seq
        records.push({
          collection: r.collection as SyncCollection,
          itemId: r.item_id,
          data: r.data ?? null,
          hash: typeof r.hash === 'string' && r.hash ? r.hash : undefined,
          deleted: !!r.deleted,
          clientUpdatedAt: typeof r.client_updated_at === 'number' ? r.client_updated_at : undefined,
          seq,
        })
      }
      if (rows.length < PULL_PAGE) break
      offset += PULL_PAGE
    }
    return { ok: true, records, maxSeq }
  } catch (e) {
    return { ok: false, records: [], maxSeq, error: e instanceof Error ? e.message : String(e) }
  }
}

export interface PushResult {
  ok: boolean
  written: number
  error?: string
  /** 本机时钟偏移（毫秒，服务端时间 - 本机时间）：按写入行 updated_at 与请求区间中点估算；无有效服务端时间时为 undefined。 */
  clockOffsetMs?: number
}

/** 批量 upsert 待推送记录（含墓碑）。 */
export async function pushSyncRecords(records: SyncPushRecord[]): Promise<PushResult> {
  if (!records.length) return { ok: true, written: 0 }
  let written = 0
  const offsets: number[] = []
  try {
    const cloud = await getCloud()
    for (let i = 0; i < records.length; i += PUSH_BATCH) {
      const batch = records.slice(i, i + PUSH_BATCH)
      const rows: SyncInsertRow[] = batch.map((r) => ({
        id: r.key,
        collection: r.collection,
        item_id: r.itemId,
        data: r.deleted ? null : ((r.data ?? null) as Record<string, unknown> | null),
        hash: r.deleted ? '' : r.hash,
        deleted: r.deleted,
        client_updated_at: Math.round(r.clientUpdatedAt || 0),
      }))
      for (const chunk of chunkPushRows(rows)) {
        const sentAt = Date.now()
        const { data, error } = await cloud.database
          .from('sync_records')
          .upsert(chunk, { onConflict: 'owner_id,collection,item_id' })
          .select('id, updated_at')
        const recvAt = Date.now()
        if (error) return { ok: false, written, error: error.message || '上传到云端失败' }
        const savedRows = (Array.isArray(data) ? data : []) as unknown as Array<{ updated_at?: unknown }>
        const saved = savedRows.length
        if (saved < chunk.length) {
          return { ok: false, written, error: '云端拒绝了部分写入（可能登录已过期或无权写入）' }
        }
        for (const row of savedRows) {
          const serverTs =
            typeof row.updated_at === 'string'
              ? Date.parse(row.updated_at)
              : typeof row.updated_at === 'number'
                ? row.updated_at
                : NaN
          if (!Number.isFinite(serverTs)) continue
          const diff = serverTs - Math.round((sentAt + recvAt) / 2)
          if (Math.abs(diff) <= 7 * 86400000) offsets.push(diff)
        }
        written += saved
      }
    }
    let clockOffsetMs: number | undefined
    if (offsets.length) {
      offsets.sort((a, b) => a - b)
      clockOffsetMs = Math.round(offsets[Math.floor(offsets.length / 2)])
    }
    return { ok: true, written, clockOffsetMs }
  } catch (e) {
    return { ok: false, written, error: e instanceof Error ? e.message : String(e) }
  }
}
