/** 纠错清单（只检查当前章节）：人物名疑似误写 + 常见错别字，逐条确认后才替换正文并先存时光机快照。 */
import React, { useEffect, useMemo, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { applyProofFix } from '../core'
import { useProject } from '../store'
import { colors, radius, spacing } from '../theme'
import { Btn, EmptyHint } from '../ui'
import { notice } from '../confirm'
import { buildProofItems } from '../review'

export function ProofPanel({ active = true }: { active?: boolean }) {
  const books = useProject((s) => s.books)
  const currentBookId = useProject((s) => s.currentBookId)
  const currentChapterId = useProject((s) => s.currentChapterId)
  const characters = useProject((s) => s.characters)
  const pushVersion = useProject((s) => s.pushVersion)
  const updateContent = useProject((s) => s.updateContent)

  const book = books.find((b) => b.id === currentBookId)
  const chapter = book?.volumes.flatMap((v) => v.chapters).find((c) => c.id === currentChapterId)
  const raw = chapter?.content ?? ''

  const characterNames = useMemo(
    () =>
      characters
        .filter((c) => c.bookId === currentBookId)
        .flatMap((c) => [c.name, ...(c.aliases || [])])
        .map((n) => (n || '').trim())
        .filter((n) => n.length >= 2 && n.length <= 6),
    [characters, currentBookId]
  )

  const items = useMemo(() => buildProofItems(raw, characterNames), [raw, characterNames])
  const [ignored, setIgnored] = useState<Record<string, boolean>>({})
  const [lastFix, setLastFix] = useState('')

  // 切换章节 / 收起后重新打开：忽略状态与上次修改提示都是本窗口临时的
  useEffect(() => {
    if (!active) return
    setIgnored({})
    setLastFix('')
  }, [currentChapterId, active])

  const visible = items.filter((it) => !ignored[it.key])
  const characterItems = visible.filter((it) => it.kind === 'character')
  const typoItems = visible.filter((it) => it.kind === 'typo')
  const ignoredCount = items.length - visible.length

  function applyFix(it: (typeof items)[number]) {
    if (!chapter) return
    const result = applyProofFix(raw, it)
    if (!result.ok) {
      notice('修改失败', '正文已经变化，位置对不上。已按最新正文重新扫描，请再确认一次。')
      return
    }
    pushVersion(chapter.id, '纠错替换前快照')
    updateContent(result.text)
    setLastFix(`已把「${it.wrong}」改为「${it.expected}」`)
  }

  function restoreIgnored() {
    setIgnored({})
  }

  function renderRow(it: (typeof visible)[number]) {
    const isCharacter = it.kind === 'character'
    return (
      <View key={it.key} style={styles.row}>
        <View style={styles.ctxWrap}>
          <Text style={styles.ctx} numberOfLines={2}>
            {it.before}
            <Text style={[styles.wrong, { color: isCharacter ? '#c27420' : colors.danger }]}>{it.wrong}</Text>
            {it.after}
          </Text>
        </View>
        <View style={styles.fixRow}>
          <Text style={styles.arrow}>→</Text>
          <Text style={styles.expected}>{it.expected}</Text>
          <Text style={[styles.tag, isCharacter ? styles.tagCharacter : styles.tagTypo]}>
            {isCharacter ? `人物卡「${it.character}」` : '常见错别字'}
          </Text>
        </View>
        <Text style={styles.reason}>{it.reason}</Text>
        <View style={styles.actions}>
          <Btn label={`改为「${it.expected}」`} small kind="primary" onPress={() => applyFix(it)} />
          <Btn
            label="忽略"
            small
            onPress={() => setIgnored((prev) => ({ ...prev, [it.key]: true }))}
            style={{ marginLeft: 8 }}
          />
        </View>
      </View>
    )
  }

  return (
    <View>
      {!raw.trim() ? (
        <EmptyHint>当前章节还没有正文，写点内容后再来检查。</EmptyHint>
      ) : (
        <>
          <View style={[styles.summary, items.length === 0 && styles.summaryOk]}>
            {items.length === 0 ? (
              <Text style={styles.summaryText}>未发现疑似错别字或人物名误写 ✓</Text>
            ) : (
              <Text style={styles.summaryText}>
                共 {items.length} 处疑似问题：人物名误写 {items.filter((i) => i.kind === 'character').length} 处，
                常见错别字 {items.filter((i) => i.kind === 'typo').length} 处；待确认 {visible.length} 处
                {ignoredCount ? `（已忽略 ${ignoredCount} 处）` : ''}
              </Text>
            )}
            {ignoredCount > 0 ? (
              <Btn label="恢复已忽略" small onPress={restoreIgnored} style={{ marginTop: 8, alignSelf: 'flex-start' }} />
            ) : null}
          </View>

          {lastFix ? <Text style={styles.lastFix}>{lastFix}</Text> : null}

          {items.length > 0 ? (
            <>
              <View style={styles.groupHead}>
                <Text style={styles.groupTitle}>人物纠错</Text>
                <Text style={styles.groupCount}>{characterItems.length}</Text>
              </View>
              <Text style={styles.groupHint}>
                依据人物卡姓名 / 别名：同长度且只差一个形近或同音字时才提示。
              </Text>
              {characterItems.length ? (
                characterItems.map(renderRow)
              ) : (
                <Text style={styles.groupEmpty}>
                  {items.some((i) => i.kind === 'character') ? '本组已全部处理或忽略' : '未发现与人物卡姓名相近的误写'}
                </Text>
              )}

              <View style={styles.groupHead}>
                <Text style={styles.groupTitle}>错字提示</Text>
                <Text style={styles.groupCount}>{typoItems.length}</Text>
              </View>
              <Text style={styles.groupHint}>常见错别字词表匹配（如「长用→常用」「按装→安装」）。</Text>
              {typoItems.length ? (
                typoItems.map(renderRow)
              ) : (
                <Text style={styles.groupEmpty}>
                  {items.some((i) => i.kind === 'typo') ? '本组已全部处理或忽略' : '未发现常见错别字'}
                </Text>
              )}
            </>
          ) : null}

          <Text style={styles.foot}>
            只有点击「改为…」才会替换正文，并先保存一份「纠错替换前快照」到时光机；「忽略」只是在本清单里隐藏，不改动正文。
          </Text>
        </>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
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
  lastFix: { fontSize: 12, color: colors.success, marginBottom: 8 },
  groupHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 },
  groupTitle: { fontSize: 14, fontWeight: '700', color: colors.text },
  groupCount: { fontSize: 12, color: colors.textDim },
  groupHint: { fontSize: 11.5, color: colors.textDim, lineHeight: 17, marginTop: 2, marginBottom: 6 },
  groupEmpty: { fontSize: 12, color: colors.textDim, marginBottom: 8 },
  row: {
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 10,
    marginBottom: 8,
  },
  ctxWrap: { backgroundColor: colors.bg, borderRadius: radius.sm, paddingHorizontal: 8, paddingVertical: 6 },
  ctx: { fontSize: 13, color: colors.text, lineHeight: 20 },
  wrong: { fontWeight: '700' },
  fixRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', marginTop: 7 },
  arrow: { fontSize: 12, color: colors.textDim, marginRight: 4 },
  expected: { fontSize: 14, fontWeight: '700', color: colors.text, marginRight: 8 },
  tag: {
    fontSize: 10.5,
    borderRadius: radius.pill,
    paddingHorizontal: 6,
    paddingVertical: 1,
    overflow: 'hidden',
  },
  tagCharacter: { color: '#c27420', backgroundColor: '#fbefdc' },
  tagTypo: { color: colors.danger, backgroundColor: '#fbe6e6' },
  reason: { fontSize: 11.5, color: colors.textDim, lineHeight: 17, marginTop: 4 },
  actions: { flexDirection: 'row', marginTop: 8 },
  foot: { fontSize: 11.5, color: colors.textDim, lineHeight: 18, marginTop: spacing.sm },
})
