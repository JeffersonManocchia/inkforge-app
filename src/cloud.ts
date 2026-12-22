/**
 * 移动端 WorkBuddy 云服务客户端与登录态存储适配器。
 *
 * - SDK 的 storage 接口是同步的，React Native 的 AsyncStorage 是异步的：
 *   这里用「内存镜像 + 写透 AsyncStorage」实现同步 CloudAuthStorage，并在创建客户端前先载入镜像。
 * - 客户端按需惰性创建（getCloud），未登录 / 未使用云同步时不触碰 SDK 存储与网络。
 * - publicConfig 与桌面端 apps/desktop/src/renderer/cloud.ts 保持一致（同一云应用「墨铸码字」）。
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import { createWorkBuddyCloud, type CloudAuthStorage } from '@tencent-ai/workbuddy-cloud-sdk'

export const PUBLIC_CONFIG = {
  endpoint: 'https://inkforge-writer.app.workbuddy.host',
  oauthRelayBaseUrl: 'https://www.workbuddy.cn/v2/as/genie-baas/oauth',
  publishableKey: 'wbpk_oWwUOj1Em50yNXSWuhZeXm_Br3QAST75V4tahVlyO4iB6Dk3nYZbqtz',
}

/** 云数据库 schema 类型（与桌面端 db.types.ts 的 sync_records 一致）。 */
export interface CloudDatabase {
  Tables: {
    sync_records: {
      Row: {
        id: string
        owner_id: string
        collection: string
        item_id: string
        data: Record<string, unknown> | null
        hash: string
        deleted: boolean
        client_updated_at: number
        seq: number
        updated_at: string
      }
      Insert: {
        id: string
        collection: string
        item_id: string
        data?: Record<string, unknown> | null
        hash?: string
        deleted?: boolean
        client_updated_at?: number
      }
      Update: {
        id?: string
        collection?: string
        item_id?: string
        data?: Record<string, unknown> | null
        hash?: string
        deleted?: boolean
        client_updated_at?: number
      }
      Relationships: []
    }
  }
  Views: Record<string, never>
  Functions: Record<string, never>
}

/** 登录态整包存放在本机的一个 AsyncStorage 键里（键名由 SDK 内部决定，这里原样镜像）。 */
export const CLOUD_SESSION_STORAGE_KEY = 'inkforge.cloud.session.v1'

const mirror = new Map<string, string>()
let blobLoaded: Promise<void> | null = null

function persistMirror(): void {
  try {
    const obj: Record<string, string> = {}
    for (const [k, v] of mirror.entries()) obj[k] = v
    void AsyncStorage.setItem(CLOUD_SESSION_STORAGE_KEY, JSON.stringify(obj)).catch(() => {
      /* 写盘失败不影响当前会话（内存里仍可用） */
    })
  } catch {
    /* ignore */
  }
}

const rnAuthStorage: CloudAuthStorage = {
  getItem(key: string): string | null {
    return mirror.has(key) ? (mirror.get(key) as string) : null
  },
  setItem(key: string, value: string): void {
    mirror.set(key, value)
    persistMirror()
  },
  removeItem(key: string): void {
    if (mirror.delete(key)) persistMirror()
  },
}

function loadMirror(): Promise<void> {
  if (!blobLoaded) {
    blobLoaded = (async () => {
      try {
        const raw = await AsyncStorage.getItem(CLOUD_SESSION_STORAGE_KEY)
        if (!raw) return
        const obj = JSON.parse(raw) as Record<string, unknown>
        if (obj && typeof obj === 'object') {
          for (const [k, v] of Object.entries(obj)) {
            if (typeof v === 'string') mirror.set(k, v)
          }
        }
      } catch {
        /* 本机登录态损坏时按未登录处理 */
      }
    })()
  }
  return blobLoaded
}

type CloudClient = ReturnType<typeof createWorkBuddyCloud<CloudDatabase>>

let client: CloudClient | null = null

/** 取得（必要时创建）云客户端；首次调用会先载入本机保存的登录态。 */
export async function getCloud(): Promise<CloudClient> {
  await loadMirror()
  if (!client) {
    // 自动化验证注入：页面加载前挂载全局自定义 fetch（生产环境不存在该全局，走默认 fetch）
    const injectedFetch = (globalThis as { __INKFORGE_CLOUD_FETCH__?: typeof fetch }).__INKFORGE_CLOUD_FETCH__
    client = createWorkBuddyCloud<CloudDatabase>({
      endpoint: PUBLIC_CONFIG.endpoint,
      oauthRelayBaseUrl: PUBLIC_CONFIG.oauthRelayBaseUrl,
      publishableKey: PUBLIC_CONFIG.publishableKey,
      storage: rnAuthStorage,
      ...(injectedFetch ? { fetch: injectedFetch } : {}),
    })
  }
  return client
}
