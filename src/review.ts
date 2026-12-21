/**
 * 正文检查（错字 + 人物名误写）的视图辅助：把核心层 `proofreadText` 的结果
 * 整理成移动端清单所需的结构（稳定 key、上下文片段、人物名字列表）。
 */
import { proofreadText, type Character, type ProofHit } from './core'

export interface ProofItem extends ProofHit {
  key: string
  before: string
  after: string
}

/** 收集当前书人物卡的姓名与别名（用于人物名误写检测）。 */
export function collectCharacterNames(characters: Character[], bookId: string): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const c of characters) {
    if (c.bookId !== bookId) continue
    const list = [c.name, ...(c.aliases || [])]
    for (const raw of list) {
      const n = (raw || '').trim()
      if (n.length < 2 || n.length > 6 || seen.has(n)) continue
      seen.add(n)
      out.push(n)
    }
  }
  return out
}

function contextOf(raw: string, start: number, end: number): { before: string; after: string } {
  const radius = 16
  const bStart = Math.max(0, start - radius)
  const aEnd = Math.min(raw.length, end + radius)
  const before = (bStart > 0 ? '…' : '') + raw.slice(bStart, start).replace(/[\r\n]+/g, ' ')
  const after = raw.slice(end, aEnd).replace(/[\r\n]+/g, ' ') + (aEnd < raw.length ? '…' : '')
  return { before, after }
}

/** 扫描正文并生成待确认条目；key 由类型/位置/错词/建议词组成，等长替换后其余条目保持稳定。 */
export function buildProofItems(text: string, characterNames: string[]): ProofItem[] {
  if (!text || !text.trim()) return []
  const hits = proofreadText(text, { characterNames })
  return hits.map((h) => {
    const { before, after } = contextOf(text, h.start, h.end)
    return {
      ...h,
      key: `${h.kind}|${h.start}|${h.wrong}|${h.expected}`,
      before,
      after,
    }
  })
}
