/**
 * 移动端 AI 能力（BYOK）：OpenAI 兼容 Chat Completions / 模型列表请求与设置持久化。
 * 密钥单独存在本机存储键 `inkforge.ai.v1`，不写入项目草稿、不随草稿导出 / 同步。
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import { create } from 'zustand'
import {
  AI_PROVIDERS,
  chatEndpointFor,
  explainChatError,
  modelsEndpointFor,
  parseChatCompletion,
  parseModelList,
  shouldDisableThinking,
  type ChatMessage,
} from './core'

export const AI_STORAGE_KEY = 'inkforge.ai.v1'
export const DEFAULT_AI_PROVIDER = 'deepseek'

export interface AiConfig {
  /** AI_PROVIDERS 中的 id，或 'custom'（自定义 OpenAI 兼容接口） */
  providerId: string
  baseUrl: string
  model: string
  apiKey: string
}

export function defaultAiConfig(): AiConfig {
  const p = AI_PROVIDERS.find((x) => x.id === DEFAULT_AI_PROVIDER) ?? AI_PROVIDERS[0]
  return { providerId: p.id, baseUrl: p.baseUrl, model: p.defaultModel, apiKey: '' }
}

export function normalizeAiConfig(raw: unknown): AiConfig {
  const base = defaultAiConfig()
  if (!raw || typeof raw !== 'object') return base
  const o = raw as Record<string, unknown>
  const providerId =
    typeof o.providerId === 'string' && (o.providerId === 'custom' || AI_PROVIDERS.some((p) => p.id === o.providerId))
      ? o.providerId
      : base.providerId
  return {
    providerId,
    baseUrl: typeof o.baseUrl === 'string' ? o.baseUrl.trim().slice(0, 500) : base.baseUrl,
    model: typeof o.model === 'string' ? o.model.trim().slice(0, 200) : base.model,
    apiKey: typeof o.apiKey === 'string' ? o.apiKey.trim().slice(0, 500) : '',
  }
}

export function aiProviderPreset(cfg: Pick<AiConfig, 'providerId'>) {
  return AI_PROVIDERS.find((p) => p.id === cfg.providerId) ?? null
}

/** 配置是否可用于发起请求：Base URL 合法、模型已填；需要 Key 的预设必须填 Key。 */
export function isAiConfigured(cfg: AiConfig | null | undefined): boolean {
  if (!cfg) return false
  if (!chatEndpointFor(cfg.baseUrl)) return false
  if (!cfg.model.trim()) return false
  const preset = aiProviderPreset(cfg)
  if (preset && preset.requiresKey && !cfg.apiKey.trim()) return false
  return true
}

interface AiStoreState {
  loaded: boolean
  config: AiConfig
  /** 全局 AI 配置弹层是否打开：设置页与各处 AI 入口统一复用同一个弹层实例 */
  sheetOpen: boolean
  openSheet: () => void
  closeSheet: () => void
  load: () => Promise<void>
  save: (cfg: AiConfig) => Promise<void>
}

export const useAi = create<AiStoreState>((set) => ({
  loaded: false,
  config: defaultAiConfig(),
  sheetOpen: false,

  openSheet() {
    set({ sheetOpen: true })
  },

  closeSheet() {
    set({ sheetOpen: false })
  },

  async load() {
    try {
      const raw = await AsyncStorage.getItem(AI_STORAGE_KEY)
      if (raw) {
        set({ config: normalizeAiConfig(JSON.parse(raw)), loaded: true })
        return
      }
    } catch {
      /* 本地 AI 设置损坏时回退默认值 */
    }
    set({ loaded: true })
  },

  async save(cfg) {
    const clean = normalizeAiConfig(cfg)
    set({ config: clean, loaded: true })
    try {
      await AsyncStorage.setItem(AI_STORAGE_KEY, JSON.stringify(clean))
    } catch {
      throw new Error('本机存储写入失败')
    }
  },
}))

function abortError(): Error {
  const err = new Error('已取消')
  err.name = 'AbortError'
  return err
}

interface JsonResult {
  res: Response
  json: unknown
  text: string
}

async function fetchJsonWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  externalSignal?: AbortSignal
): Promise<JsonResult> {
  const ctr = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    ctr.abort()
  }, timeoutMs)
  const onAbort = () => ctr.abort()
  if (externalSignal) {
    if (externalSignal.aborted) ctr.abort()
    else externalSignal.addEventListener('abort', onAbort)
  }
  try {
    const res = await fetch(url, { ...init, signal: ctr.signal })
    const text = await res.text()
    let json: unknown = null
    try {
      json = text ? JSON.parse(text) : null
    } catch {
      json = text
    }
    return { res, json, text }
  } catch {
    if (externalSignal?.aborted) throw abortError()
    if (timedOut) {
      throw new Error(`请求超时（${Math.max(1, Math.round(timeoutMs / 1000))} 秒），请检查网络或换用更快的模型`)
    }
    throw new Error('网络请求失败：请检查网络连接、Base URL 是否正确，以及该地址在真机上是否可访问')
  } finally {
    clearTimeout(timer)
    externalSignal?.removeEventListener('abort', onAbort)
  }
}

function authHeaders(apiKey: string): Record<string, string> {
  const headers: Record<string, string> = {}
  if (apiKey.trim()) headers.Authorization = `Bearer ${apiKey.trim()}`
  return headers
}

/** 发送一轮非流式对话请求，返回助手文本（请求失败抛出中文可读错误）。 */
export async function aiChat(
  messages: ChatMessage[],
  opts: {
    config?: AiConfig
    signal?: AbortSignal
    timeoutMs?: number
    temperature?: number
    maxTokens?: number
  } = {}
): Promise<{
  content: string
  model: string
  finishReason: string
  usage: { promptTokens: number; completionTokens: number; totalTokens: number }
}> {
  const cfg = opts.config ?? useAi.getState().config
  const endpoint = chatEndpointFor(cfg.baseUrl)
  if (!endpoint) throw new Error('Base URL 无效：请填写 http:// 或 https:// 开头的接口地址')
  const model = cfg.model.trim()
  if (!model) throw new Error('未填写模型 ID')

  const body: Record<string, unknown> = { model, messages, stream: false }
  if (typeof opts.temperature === 'number' && Number.isFinite(opts.temperature)) body.temperature = opts.temperature
  if (typeof opts.maxTokens === 'number' && Number.isFinite(opts.maxTokens)) body.max_tokens = Math.round(opts.maxTokens)
  if (shouldDisableThinking(cfg.providerId, model)) body.thinking = { type: 'disabled' }

  const { res, json, text } = await fetchJsonWithTimeout(
    endpoint,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders(cfg.apiKey) },
      body: JSON.stringify(body),
    },
    opts.timeoutMs ?? 90000,
    opts.signal
  )
  if (!res.ok) throw new Error(explainChatError(res.status, json ?? text))
  const parsed = parseChatCompletion(json)
  return {
    content: parsed.content,
    model: parsed.model,
    finishReason: parsed.finishReason,
    usage: parsed.usage,
  }
}

/** 拉取模型列表（同时用于测试连接 / API Key 是否有效）。 */
export async function aiFetchModels(
  cfg: AiConfig,
  opts: { signal?: AbortSignal; timeoutMs?: number } = {}
): Promise<string[]> {
  const endpoint = modelsEndpointFor(cfg.baseUrl)
  if (!endpoint) throw new Error('Base URL 无效：请填写 http:// 或 https:// 开头的接口地址')
  const { res, json, text } = await fetchJsonWithTimeout(
    endpoint,
    { method: 'GET', headers: authHeaders(cfg.apiKey) },
    opts.timeoutMs ?? 20000,
    opts.signal
  )
  if (!res.ok) throw new Error(explainChatError(res.status, json ?? text))
  try {
    return parseModelList(json)
  } catch (e) {
    throw new Error(e instanceof Error ? e.message : '模型列表解析失败')
  }
}
