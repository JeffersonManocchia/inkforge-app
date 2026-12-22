/**
 * 小说节点「AI 完成度核对」执行器：复用核心 nodeEval / ai/writing 的分批、提示词与证据校验，
 * 逐批请求 OpenAI 兼容接口并合并结论（全部批次按重要内容 OR 合并，证据须为正文原文摘录）。
 */
import {
  buildNodeEvalBatches,
  buildNodeEvalMessages,
  mergeNodeEvalResults,
  parseNodeEvalResponse,
  type KeyPointEvalResult,
  type NodeEvalBatchOutcome,
  type StoryNode,
} from './core'
import { aiChat, type AiConfig } from './ai'

export interface AiNodeEvalChapter {
  id: string
  title: string
  content: string
  volumeTitle?: string
}

export interface AiNodeEvalOutput {
  results: KeyPointEvalResult[]
  batchCount: number
}

export async function runAiNodeEval(
  node: Pick<StoryNode, 'title' | 'summary' | 'keyPoints'>,
  chapters: AiNodeEvalChapter[],
  onProgress?: (batchIndex: number, batchCount: number) => void,
  opts: { signal?: AbortSignal; config?: AiConfig } = {}
): Promise<AiNodeEvalOutput> {
  const batches = buildNodeEvalBatches(chapters)
  if (!batches.length) throw new Error('关联章节都还没有正文，无法核对')
  const outcomes: NodeEvalBatchOutcome[] = []
  for (const batch of batches) {
    if (opts.signal?.aborted) {
      const err = new Error('已取消')
      err.name = 'AbortError'
      throw err
    }
    onProgress?.(batch.index, batches.length)
    const messages = buildNodeEvalMessages(node, batch, batches.length)
    const reply = await aiChat(messages, { config: opts.config, signal: opts.signal })
    try {
      const parsed = parseNodeEvalResponse(reply.content, node.keyPoints, batch.sourceText)
      outcomes.push({ batchIndex: batch.index, results: parsed })
    } catch (e) {
      const msg = e instanceof Error ? e.message : '返回内容无法解析'
      throw new Error(`第 ${batch.index}/${batches.length} 批解析失败：${msg}`)
    }
  }
  return { results: mergeNodeEvalResults(node.keyPoints, outcomes), batchCount: batches.length }
}
