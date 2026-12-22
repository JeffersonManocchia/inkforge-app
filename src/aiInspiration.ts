/**
 * AI 灵感归纳与串联（复用核心纯函数）：只读当前书素材，手动触发；
 * 素材 ≤ 约 4,000 tokens 单次调用，超过则分块 map → reduce；
 * 结果先预览，确认后只新增一份带「AI 生成」「AI 归纳」标签的副本，不改动原始灵感与设定。
 */
import {
  DIGEST_FINAL_MAX_TOKENS,
  DIGEST_MAP_MAX_TOKENS,
  buildInspirationDigestMessages,
  buildInspirationDigestPlan,
  buildInspirationMapMessages,
  buildInspirationReduceMessages,
  formatInspirationDigestNote,
  inspirationDigestStats,
  parseInspirationDigestResponse,
  parseInspirationMapResponse,
  type Book,
  type Character,
  type CharacterRelation,
  type InspirationDigestInput,
  type InspirationDigestPlan,
  type InspirationDigestScope,
  type InspirationNote,
  type OutlineNode,
  type ParsedInspirationDigest,
  type RawDigestPoint,
  type StoryNode,
} from './core'
import { aiChat, aiProviderPreset, type AiConfig } from './ai'

export interface DigestRunMeta {
  bookId: string
  scope: InspirationDigestScope
  scopeLabel: string
  bookTitle: string
  providerName: string
  model: string
  totalTokens: number
  mode: 'direct' | 'chunked'
  chunkCount: number
  sourceCount: number
  citedSourceCount: number
  unresolvedSourceCount: number
  truncated: boolean
  estimatedTokens: number
  createdAt: number
}

export interface DigestRunResult {
  result: ParsedInspirationDigest
  meta: DigestRunMeta
  plan: InspirationDigestPlan
}

function abortError(): Error {
  const err = new Error('已取消')
  err.name = 'AbortError'
  return err
}

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw abortError()
}

/** 从当前书数据整理归纳输入（与桌面端口径一致：只读元信息与灵感内容，不读取正文全文）。 */
export function collectDigestInput(args: {
  book: Book
  inspirations: InspirationNote[]
  outlines: OutlineNode[]
  characters: Character[]
  relations: CharacterRelation[]
  storyNodes: StoryNode[]
  scope: InspirationDigestScope
  selectedIds: string[]
}): InspirationDigestInput {
  const { book } = args
  return {
    bookTitle: book.title,
    scope: args.scope,
    inspirations: args.inspirations.map((n) => ({
      id: n.id,
      title: n.title,
      content: n.content,
      tags: n.tags,
    })),
    selectedIds: [...args.selectedIds],
    outlines: args.outlines.map((n) => ({
      id: n.id,
      parentId: n.parentId,
      title: n.title,
      content: n.content,
      order: n.order,
    })),
    characters: args.characters.map((c) => ({
      id: c.id,
      name: c.name,
      gender: c.gender,
      role: c.role,
      importance: c.importance,
      faction: c.faction,
      appearance: c.appearance,
      personality: c.personality,
      background: c.background,
      description: c.description,
      aliases: c.aliases,
    })),
    relations: args.relations.map((r) => ({
      id: r.id,
      from: r.from,
      to: r.to,
      kind: r.kind,
      label: r.label,
      note: r.note,
    })),
    storyNodes: args.storyNodes.map((n) => ({
      id: n.id,
      volumeId: n.volumeId,
      title: n.title,
      summary: n.summary,
      keyPoints: n.keyPoints.map((kp) => ({ text: kp.text, done: kp.done })),
      links: n.links.map((l) => ({ kind: l.kind, name: l.name, note: l.note, resolved: l.resolved })),
      tags: n.tags,
      order: n.order,
    })),
    volumes: book.volumes.map((v) => ({
      id: v.id,
      title: v.title,
      chapters: v.chapters.map((c) => ({ id: c.id, title: c.title })),
    })),
  }
}

/** 当前范围内没有任何素材时给作者的可操作提示。 */
export function emptyDigestMaterialMessage(scope: InspirationDigestScope): string {
  if (scope === 'selected') return '请先勾选至少一条灵感随笔，再重新归纳。'
  if (scope === 'inspirations') return '当前书还没有灵感随笔，请先记录几条，或切换到「全书设定总览」。'
  return '当前书还没有可用于归纳的素材：请先写灵感随笔，或补充大纲 / 人物 / 节点 / 章节。'
}

/**
 * 执行 AI 灵感归纳（单次或分块 map → reduce）。
 * 失败抛出中文可读错误；主动取消抛 AbortError；任何步骤都会检查 signal 中止。
 */
export async function runAiInspiration(
  input: InspirationDigestInput,
  opts: { config: AiConfig; signal?: AbortSignal; onProgress?: (text: string) => void; bookId: string }
): Promise<DigestRunResult> {
  const { config, signal, onProgress } = opts
  throwIfAborted(signal)
  onProgress?.('正在整理素材…')
  const plan = buildInspirationDigestPlan(input)
  if (!plan.sources.length) throw new Error(emptyDigestMaterialMessage(plan.scope))

  let providerName = config.providerId === 'custom' ? '自定义接口' : aiProviderPreset(config)?.name || ''
  let model = config.model.trim()
  let totalTokens = 0

  let parsed: ParsedInspirationDigest
  if (plan.mode === 'direct') {
    onProgress?.(`正在归纳（素材约 ${plan.estimatedTokens} tokens）…`)
    throwIfAborted(signal)
    const res = await aiChat(buildInspirationDigestMessages(plan), {
      config,
      temperature: 0.3,
      maxTokens: DIGEST_FINAL_MAX_TOKENS,
      timeoutMs: 120000,
      ...(signal ? { signal } : {}),
    })
    if (res.model) model = res.model
    totalTokens += res.usage?.totalTokens || 0
    try {
      parsed = parseInspirationDigestResponse(res.content || '', plan.sources)
    } catch (err) {
      throw new Error(`AI 返回无法解析：${err instanceof Error ? err.message : String(err)}`)
    }
  } else {
    const chunkResults: Array<{ chunk: (typeof plan.chunks)[number]; points: RawDigestPoint[] }> = []
    for (let i = 0; i < plan.chunks.length; i++) {
      const chunk = plan.chunks[i]
      throwIfAborted(signal)
      onProgress?.(`正在提取要点 · 第 ${i + 1}/${plan.chunks.length} 块（${chunk.title}）…`)
      const res = await aiChat(buildInspirationMapMessages(plan, chunk, plan.chunks.length), {
        config,
        temperature: 0.2,
        maxTokens: DIGEST_MAP_MAX_TOKENS,
        timeoutMs: 120000,
        ...(signal ? { signal } : {}),
      })
      if (res.model) model = res.model
      totalTokens += res.usage?.totalTokens || 0
      let points: RawDigestPoint[]
      try {
        points = parseInspirationMapResponse(res.content || '', new Set(chunk.sourceKeys))
      } catch (err) {
        throw new Error(
          `第 ${i + 1}/${plan.chunks.length} 块返回无法解析：${err instanceof Error ? err.message : String(err)}`
        )
      }
      chunkResults.push({ chunk, points })
    }
    const pointCount = chunkResults.reduce((n, r) => n + r.points.length, 0)
    if (!pointCount) throw new Error('AI 未从素材中提取出有效要点，请重试或换用能力更强的模型。')
    throwIfAborted(signal)
    onProgress?.(`正在汇总并串联 ${pointCount} 条要点（来自 ${chunkResults.length} 块）…`)
    const res = await aiChat(buildInspirationReduceMessages(plan, chunkResults), {
      config,
      temperature: 0.3,
      maxTokens: DIGEST_FINAL_MAX_TOKENS,
      timeoutMs: 120000,
      ...(signal ? { signal } : {}),
    })
    if (res.model) model = res.model
    totalTokens += res.usage?.totalTokens || 0
    try {
      parsed = parseInspirationDigestResponse(res.content || '', plan.sources)
    } catch (err) {
      throw new Error(`AI 返回无法解析：${err instanceof Error ? err.message : String(err)}`)
    }
  }

  const stats = inspirationDigestStats(parsed)
  const meta: DigestRunMeta = {
    bookId: opts.bookId,
    scope: plan.scope,
    scopeLabel: plan.scopeLabel,
    bookTitle: plan.bookTitle,
    providerName,
    model,
    totalTokens,
    mode: plan.mode,
    chunkCount: plan.chunks.length,
    sourceCount: plan.sources.length,
    citedSourceCount: stats.citedSourceCount,
    unresolvedSourceCount: stats.unresolvedSourceCount,
    truncated: plan.truncated,
    estimatedTokens: plan.estimatedTokens,
    createdAt: Date.now(),
  }
  return { result: parsed, meta, plan }
}

/** 把归纳结果格式化为新灵感副本（标题 / 正文 / 标签）。 */
export function digestToNote(result: ParsedInspirationDigest, meta: DigestRunMeta) {
  return formatInspirationDigestNote(result, meta)
}
