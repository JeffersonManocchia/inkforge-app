/**
 * AI 取名：复用核心提示词与 JSON 解析（与本地取名器相同的分类 / 子分类规则、同数量），
 * 结果只作为推荐展示，复制 / 收藏由用户决定；收藏时随 GeneratedName 一起落盘（tags 含 'AI'）。
 */
import { buildAiNamingMessages, parseAiNames, type GeneratedName } from './core'
import { aiChat } from './ai'

export interface AiNamingInput {
  category: string
  subCategory?: string
  count: number
  /** 本地当前批次 + 收藏 + 已有 AI 名字：提示词里要求避开，解析时再次去重 */
  existing?: string[]
  /** 本地同批名字示例：仅用于让 AI 对齐命名风格 */
  examples?: string[]
}

export interface AiNamingResult {
  names: GeneratedName[]
  model: string
  elapsedMs: number
}

/** 调用 AI 按当前分类生成名字（数量与本地一致）；失败抛出中文可读错误，主动取消抛 AbortError。 */
export async function askAiNames(input: AiNamingInput, signal?: AbortSignal): Promise<AiNamingResult> {
  const startedAt = Date.now()
  const count = Math.max(1, Math.min(12, Math.floor(input.count || 6)))
  const messages = buildAiNamingMessages({
    category: input.category,
    ...(input.subCategory ? { subCategory: input.subCategory } : {}),
    count,
    existing: input.existing ?? [],
    ...(input.examples?.length ? { examples: input.examples.slice(0, 4) } : {}),
  })
  const maxTokens = Math.min(4096, Math.max(1200, count * 260))
  const res = await aiChat(messages, {
    temperature: 0.9,
    maxTokens,
    timeoutMs: 90000,
    ...(signal ? { signal } : {}),
  })
  const names = parseAiNames(res.content || '', {
    category: input.category,
    ...(input.subCategory ? { subCategory: input.subCategory } : {}),
    existing: input.existing ?? [],
    count,
  })
  return { names, model: res.model, elapsedMs: Date.now() - startedAt }
}
