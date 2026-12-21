/** 敏感词检测（本章 / 当前书）：命中词与上下文清单 + 自定义敏感词管理（内置词库叠加）。 */
import React, { useEffect, useMemo, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { BUILTIN_SENSITIVE_WORDS, scanSensitive } from '../core'
import { useProject } from '../store'
import { colors, radius, spacing } from '../theme'
import { Btn, Chip, EmptyHint, Field } from '../ui'

const MAX_CONTEXTS = 2

export function SensitivePanel({ active = true }: { active?: boolean }) {
  const books = useProject((s) => s.books)
  const currentBookId = useProject((s) => s.currentBookId)
  const currentChapterId = useProject((s) => s.currentChapterId)
  const sensitiveWords = useProject((s) => s.sensitiveWords)
  const addSensitiveWords = useProject((s) => s.addSensitiveWords)
  const removeSensitiveWord = useProject((s) => s.removeSensitiveWord)

  const book = books.find((b) => b.id === currentBookId)
  const chapter = book?.volumes.flatMap((v) => v.chapters).find((c) => c.id === currentChapterId)

  const [scope, setScope] = useState<'chapter' | 'book'>('chapter')
  const [input, setInput] = useState('')
  const [hint, setHint] = useState('')
  const [hintBad, setHintBad] = useState(false)

  // 每次重新打开面板回到「本章」、清空上次输入与提示
  useEffect(() => {
    if (!active) return
    setScope('chapter')
    setInput('')
    setHint('')
    setHintBad(false)
  }, [active])

  const allWords = useMemo(
    () => Array.from(new Set([...BUILTIN_SENSITIVE_WORDS, ...sensitiveWords])),
    [sensitiveWords]
  )

  const scanText = useMemo(() => {
    if (scope === 'chapter') return chapter?.content ?? ''
    if (!book) return ''
    return book.volumes
      .flatMap((v) => v.chapters.map((c) => `${c.title}\n${c.content ?? ''}`))
      .join('\n')
  }, [scope, chapter, book])

  const result = useMemo(() => scanSensitive(scanText, allWords), [scanText, allWords])

  const grouped = useMemo(() => {
    const map = new Map<string, { word: string; count: number; contexts: string[] }>()
    for (const h of result.hits) {
      let g = map.get(h.word)
      if (!g) {
        g = { word: h.word, count: 0, contexts: [] }
        map.set(h.word, g)
      }
      g.count++
      if (g.contexts.length < MAX_CONTEXTS) g.contexts.push(h.context)
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count || a.word.localeCompare(b.word))
  }, [result])

  function addWords() {
    const rawParts = input
      .split(/[\n,，、;；]+/)
      .map((s) => s.trim())
      .filter(Boolean)
    if (!rawParts.length) {
      setHint('请先输入要添加的敏感词，多个词可用换行、逗号或顿号分隔。')
      setHintBad(true)
      return
    }
    const tooLong = rawParts.filter((w) => w.length > 30)
    const words = rawParts.filter((w) => w.length <= 30)
    if (!words.length) {
      setHint('每个敏感词最多 30 个字，请缩短后再试。')
      setHintBad(true)
      return
    }
    const added = addSensitiveWords(words)
    const skipped = rawParts.length - added
    setInput('')
    if (added === 0) {
      setHint('这些词已在词库中（含内置词），无需重复添加。')
      setHintBad(true)
    } else {
      setHint(
        `已添加到自定义词库 ${added} 个${skipped ? `，跳过已存在或超长的 ${skipped} 个` : ''}${tooLong.length ? `（超过 30 字的 ${tooLong.length} 个未添加）` : ''}`
      )
      setHintBad(false)
    }
  }

  const scopeLabel = scope === 'chapter' ? '本章' : '当前书'

  return (
    <View>
      <View style={styles.scopeRow}>
        <Chip label="本章" active={scope === 'chapter'} onPress={() => setScope('chapter')} />
        <Chip label="当前书" active={scope === 'book'} onPress={() => setScope('book')} />
        <Text style={styles.scopeWords}>
          {scopeLabel}共 {scanText.length} 字 · 词库 {allWords.length} 词
        </Text>
      </View>

      <View style={[styles.summary, result.total === 0 && styles.summaryOk]}>
        {result.total === 0 ? (
          <Text style={styles.summaryText}>
            未发现敏感词 ✓（扫描 {scanText.length} 字）
          </Text>
        ) : (
          <Text style={styles.summaryText}>
            发现 {result.wordCount} 个敏感词，共命中 {result.total} 处（扫描 {scanText.length} 字）
          </Text>
        )}
      </View>

      {result.total > 0 ? (
        grouped.map((g) => (
          <View key={g.word} style={styles.hitCard}>
            <View style={styles.hitHead}>
              <Text style={styles.hitWord}>{g.word}</Text>
              <Text style={styles.dim}>出现 {g.count} 次</Text>
            </View>
            {g.contexts.map((c, i) => (
              <Text key={i} style={styles.hitCtx} numberOfLines={2}>
                {c}
              </Text>
            ))}
            {g.count > g.contexts.length ? (
              <Text style={styles.dim}>其余 {g.count - g.contexts.length} 处上下文略</Text>
            ) : null}
          </View>
        ))
      ) : (
        <EmptyHint>
          当前范围内没有命中内置或自定义敏感词。内置词只覆盖广告引流、低俗擦边、暴力违禁、辱骂等通用类别，各平台正式审核规则请以平台最新公告为准。
        </EmptyHint>
      )}

      <Text style={styles.secTitle}>自定义敏感词（{sensitiveWords.length} 个）</Text>
      <Text style={styles.secHint}>
        内置词库 {BUILTIN_SENSITIVE_WORDS.length} 个词；可继续补充本书 / 本平台特有的词。检测只做提示，不会自动修改正文。
      </Text>
      {sensitiveWords.length ? (
        <View style={styles.tags}>
          {sensitiveWords.map((w) => (
            <View key={w} style={styles.tag}>
              <Text style={styles.tagText}>{w}</Text>
              <Btn
                label="×"
                small
                kind="ghost"
                onPress={() => removeSensitiveWord(w)}
                style={styles.tagDel}
              />
            </View>
          ))}
        </View>
      ) : (
        <Text style={[styles.dim, { marginBottom: 8 }]}>还没有自定义敏感词。</Text>
      )}
      <Field
        value={input}
        onChangeText={setInput}
        placeholder={'添加敏感词：每行一个，或用逗号、顿号分隔\n例如：加群、福利群'}
        multiline
      />
      <View style={styles.addRow}>
        <Btn label="添加到词库" small kind="primary" onPress={addWords} />
        {hint ? <Text style={[styles.hint, hintBad && { color: colors.danger }]}>{hint}</Text> : null}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  scopeRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', marginBottom: 4 },
  scopeWords: { fontSize: 11.5, color: colors.textDim, marginLeft: 4, marginBottom: 6 },
  summary: {
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 10,
    marginBottom: 10,
  },
  summaryOk: { borderColor: colors.success },
  summaryText: { fontSize: 12.5, color: colors.text, lineHeight: 19 },
  hitCard: {
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 10,
    marginBottom: 8,
  },
  hitHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  hitWord: { fontSize: 14, fontWeight: '700', color: colors.danger },
  hitCtx: { fontSize: 12.5, color: colors.text, lineHeight: 19, marginTop: 5, backgroundColor: colors.bg, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4 },
  dim: { fontSize: 11.5, color: colors.textDim },
  secTitle: { fontSize: 14, fontWeight: '700', color: colors.text, marginTop: spacing.md },
  secHint: { fontSize: 11.5, color: colors.textDim, lineHeight: 17, marginTop: 3, marginBottom: 8 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 4 },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.panel2,
    borderRadius: radius.pill,
    paddingLeft: 10,
    paddingRight: 2,
    marginRight: 6,
    marginBottom: 6,
  },
  tagText: { fontSize: 12, color: colors.text },
  tagDel: { paddingHorizontal: 6, paddingVertical: 2, borderWidth: 0 },
  addRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  hint: { fontSize: 11.5, color: colors.textDim, marginLeft: 8, flexShrink: 1, lineHeight: 17 },
})
