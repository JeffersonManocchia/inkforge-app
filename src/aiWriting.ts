/**
 * AI 写作辅助：整章 / 选区润色与续写（复用核心提示词与输出清洗）。
 * 结果始终只是「提案」：由弹层对照确认后才写入正文，写入前自动在时光机保存快照。
 */
import {
  buildContinueMessages,
  buildPolishMessages,
  cleanContinueOutput,
  cleanPolishOutput,
} from './core'
import { aiChat } from './ai'

export interface AiPolishTarget {
  chapterId: string
  chapterTitle: string
  /** 打开弹层时的正文快照 */
  content: string
  mode: 'chapter' | 'selection'
  /** 局部润色选区（浏览态下不选或选区无效时为 null，仅整章） */
  selection: { start: number; end: number; text: string } | null
}

export interface AiContinueTarget {
  chapterId: string
  chapterTitle: string
  bookTitle: string
  volumeTitle: string
  /** 打开弹层时的正文快照 */
  original: string
  nodeHint: string
  characterHint: string
}

export interface AiRunMeta {
  model: string
  finishReason: string
  elapsedMs: number
}

/** AI 润色（整章 / 选区）；返回清洗后的润色稿与模型信息。 */
export async function askAiPolish(
  original: string,
  opts: { mode: 'chapter' | 'selection'; context?: string; signal?: AbortSignal }
): Promise<AiRunMeta & { text: string }> {
  const startedAt = Date.now()
  const messages = buildPolishMessages(original, {
    mode: opts.mode,
    ...(opts.mode === 'selection' && opts.context ? { context: opts.context } : {}),
  })
  const maxTokens = Math.min(8192, Math.max(1024, Math.ceil(original.length * 2.2)))
  const res = await aiChat(messages, {
    temperature: 0.35,
    maxTokens,
    signal: opts.signal,
    timeoutMs: 180000,
  })
  const text = cleanPolishOutput(res.content || '')
  return {
    text,
    model: res.model,
    finishReason: res.finishReason,
    elapsedMs: Date.now() - startedAt,
  }
}

/** AI 续写：仅发送原文末尾节选与参考信息，返回清洗后的新增正文。 */
export async function askAiContinue(
  target: Pick<AiContinueTarget, 'original' | 'bookTitle' | 'volumeTitle' | 'chapterTitle' | 'nodeHint' | 'characterHint'>,
  targetChars: number,
  signal?: AbortSignal
): Promise<AiRunMeta & { text: string }> {
  const startedAt = Date.now()
  const messages = buildContinueMessages(target.original, {
    bookTitle: target.bookTitle,
    volumeTitle: target.volumeTitle,
    chapterTitle: target.chapterTitle,
    nodeHint: target.nodeHint,
    characterHint: target.characterHint,
    targetChars,
  })
  const maxTokens = Math.min(4096, Math.max(1024, Math.ceil(targetChars * 2 + 256)))
  const res = await aiChat(messages, {
    temperature: 0.85,
    maxTokens,
    signal,
    timeoutMs: 180000,
  })
  const text = cleanContinueOutput(res.content || '', target.original)
  return {
    text,
    model: res.model,
    finishReason: res.finishReason,
    elapsedMs: Date.now() - startedAt,
  }
}

/** 续写追加：把新增正文接在原文末尾（统一换行；原文为空时只保留续写）。 */
export function appendContinueText(base: string, continued: string): string {
  const b = (base || '').replace(/\r\n?/g, '\n').trimEnd()
  const c = (continued || '').replace(/\r\n?/g, '\n').trim()
  if (!c) return b
  return b ? `${b}\n${c}` : c
}

/**
 * 局部润色替换：仅当正文中选区位置仍与润色时选中的文字完全一致才替换，否则返回 null（不改动正文）。
 */
export function applySelectionPolish(
  content: string,
  selection: { start: number; end: number; text: string },
  revised: string
): string | null {
  if (selection.start < 0 || selection.end > content.length || selection.end <= selection.start) return null
  if (content.slice(selection.start, selection.end) !== selection.text) return null
  const next = content.slice(0, selection.start) + revised + content.slice(selection.end)
  return next === content ? null : next
}

/** 是否视为「已取消」错误（用户主动取消 / 关闭弹层）。 */
export function isAbortError(e: unknown): boolean {
  return !!e && typeof e === 'object' && (e as { name?: string }).name === 'AbortError'
}
