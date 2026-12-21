/** 稿费激励 / 目标进度卡片：按千字单价与全书字数估算稿费，并设置单价、日更与目标字数。 */
import React, { useEffect, useMemo, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { countChineseWords, forecastFee } from '../core'
import { useProject } from '../store'
import { colors, radius, spacing } from '../theme'
import { Field } from '../ui'
import { Sheet } from './Sheet'

function groupNum(n: number): string {
  return String(Math.max(0, Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

function fmtMoney(n: number): string {
  const v = Math.max(0, Math.round(n * 100) / 100)
  const [int, dec] = v.toFixed(2).split('.')
  return `¥${int.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${dec}`
}

function fmtPrice(p: number): string {
  return Number.isInteger(p) ? String(p) : String(Math.round(p * 100) / 100)
}

export function FeeSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const books = useProject((s) => s.books)
  const currentBookId = useProject((s) => s.currentBookId)
  const currentChapterId = useProject((s) => s.currentChapterId)
  const feeSettings = useProject((s) => s.feeSettings)
  const updateFeeSettings = useProject((s) => s.updateFeeSettings)
  const updateBook = useProject((s) => s.updateBook)

  const book = books.find((b) => b.id === currentBookId)
  const chapter = book?.volumes.flatMap((v) => v.chapters).find((c) => c.id === currentChapterId)

  const words = useMemo(() => {
    if (!book) return 0
    return book.volumes.reduce(
      (sum, v) => sum + v.chapters.reduce((n, c) => n + countChineseWords(c.content || ''), 0),
      0
    )
  }, [book])
  const chapterWords = countChineseWords(chapter?.content ?? '')
  const targetWords = book?.targetWords && book.targetWords > 0 ? book.targetWords : 0

  const r = useMemo(
    () =>
      forecastFee({
        words,
        targetWords,
        pricePerK: feeSettings.pricePerK,
        dailyWords: feeSettings.dailyWords,
        daysPerMonth: feeSettings.daysPerMonth,
      }),
    [words, targetWords, feeSettings]
  )
  const pct = targetWords > 0 ? Math.min(100, Math.round((words / targetWords) * 100)) : 0

  // 输入框草稿：合法输入即时写入 store，失焦时用于回填 / 规范化
  const [priceDraft, setPriceDraft] = useState('')
  const [dailyDraft, setDailyDraft] = useState('')
  const [daysDraft, setDaysDraft] = useState('')
  const [targetDraft, setTargetDraft] = useState('')

  useEffect(() => {
    if (!visible) return
    setPriceDraft(String(feeSettings.pricePerK))
    setDailyDraft(String(feeSettings.dailyWords))
    setDaysDraft(String(feeSettings.daysPerMonth))
    setTargetDraft(targetWords > 0 ? String(targetWords) : '')
    // 只在每次打开时同步一次草稿，避免输入过程中被 store 回写打断
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible])

  function onPriceChange(t: string) {
    setPriceDraft(t)
    const s = t.trim()
    if (!s) return
    const n = Number(s)
    if (Number.isFinite(n) && n >= 0) updateFeeSettings({ pricePerK: n })
  }
  function onPriceEnd() {
    const s = priceDraft.trim()
    const n = Number(s)
    if (!s || !Number.isFinite(n) || n < 0) setPriceDraft(String(feeSettings.pricePerK))
    else setPriceDraft(String(Math.round(n * 100) / 100))
  }

  function onDailyChange(t: string) {
    setDailyDraft(t)
    const s = t.trim()
    if (!s) return
    const n = Number(s)
    if (Number.isFinite(n) && n >= 0) updateFeeSettings({ dailyWords: n })
  }
  function onDailyEnd() {
    const s = dailyDraft.trim()
    const n = Number(s)
    if (!s || !Number.isFinite(n) || n < 0) setDailyDraft(String(feeSettings.dailyWords))
    else setDailyDraft(String(Math.round(n)))
  }

  function onDaysChange(t: string) {
    setDaysDraft(t)
    const s = t.trim()
    if (!s) return
    const n = Number(s)
    if (Number.isFinite(n) && n >= 1) updateFeeSettings({ daysPerMonth: Math.min(31, n) })
  }
  function onDaysEnd() {
    // 合法输入已在 onChange 时写入 store；失焦后统一回填规范化后的值（非法 / 越界则回到 store 值）
    setDaysDraft(String(feeSettings.daysPerMonth))
  }

  function onTargetChange(t: string) {
    setTargetDraft(t)
    if (!book) return
    const s = t.trim()
    if (!s) return
    const n = Number(s)
    if (Number.isFinite(n) && n > 0) updateBook(book.id, { targetWords: Math.floor(n) })
  }
  function onTargetEnd() {
    if (!book) return
    const s = targetDraft.trim()
    const n = Number(s)
    if (!s || !Number.isFinite(n) || n <= 0) {
      updateBook(book.id, { targetWords: 0 })
      setTargetDraft('')
      return
    }
    const v = Math.floor(n)
    updateBook(book.id, { targetWords: v })
    setTargetDraft(String(v))
  }

  return (
    <Sheet visible={visible} title="稿费激励" onClose={onClose}>
      <View style={styles.card}>
        <View style={styles.cardHead}>
          <Text style={styles.badge}>稿费激励</Text>
          <Text style={styles.headMeta}>
            千字 ¥{fmtPrice(feeSettings.pricePerK)} · 日更 {groupNum(feeSettings.dailyWords)} 字
          </Text>
        </View>

        <Text style={styles.mainLabel}>当前稿费（按全书 {groupNum(words)} 字估算）</Text>
        <Text style={styles.mainFee} accessibilityLabel="当前稿费">
          {fmtMoney(r.currentFee)}
        </Text>

        <View style={styles.grid}>
          <Stat label="日稿费" value={fmtMoney(r.dailyFee)} sub={`日更 ${groupNum(feeSettings.dailyWords)} 字`} />
          <Stat label="月稿费" value={fmtMoney(r.monthlyFee)} sub={`每月更新 ${feeSettings.daysPerMonth} 天`} />
          <Stat label="本章字数" value={`${groupNum(chapterWords)} 字`} sub="当前章节" />
          <Stat
            label={targetWords > 0 ? '预计总稿费' : '千字单价'}
            value={targetWords > 0 ? fmtMoney(r.finalFee) : `¥${fmtPrice(feeSettings.pricePerK)}`}
            sub={targetWords > 0 ? `目标 ${groupNum(targetWords)} 字` : '未设目标字数'}
          />
        </View>

        {targetWords > 0 ? (
          <>
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${pct}%` as `${number}%` }]} />
            </View>
            <Text style={styles.progressText}>
              {r.remainingWords > 0
                ? `距目标 ${groupNum(targetWords)} 字还差 ${groupNum(r.remainingWords)} 字（${pct}%）` +
                  (r.daysToTarget > 0
                    ? `\n按日更 ${groupNum(feeSettings.dailyWords)} 字约 ${groupNum(r.daysToTarget)} 天` +
                      (r.monthsToTarget >= 0.1 ? `（约 ${r.monthsToTarget} 个月）写完` : '写完')
                    : '')
                : `已达成目标 ${groupNum(targetWords)} 字 🎉`}
            </Text>
          </>
        ) : (
          <Text style={styles.progressText}>还没有设置目标字数，在下面填写后显示目标总稿费与进度。</Text>
        )}
        <Text style={styles.note}>按千字单价 × 字数估算，不含全勤、分成等浮动收入；设置会随草稿自动保存。</Text>
      </View>

      <Text style={styles.secTitle}>稿费与目标设置</Text>
      <Field
        label="千字单价（元 / 千字）"
        value={priceDraft}
        onChangeText={onPriceChange}
        onEndEditing={onPriceEnd}
        keyboardType="decimal-pad"
        placeholder="例如：30"
      />
      <Field
        label="预计日更字数"
        value={dailyDraft}
        onChangeText={onDailyChange}
        onEndEditing={onDailyEnd}
        keyboardType="number-pad"
        placeholder="例如：4000"
      />
      <Field
        label="每月更新天数（1–31）"
        value={daysDraft}
        onChangeText={onDaysChange}
        onEndEditing={onDaysEnd}
        keyboardType="number-pad"
        placeholder="例如：30"
      />
      <Field
        label="目标字数（全书预设完结字数，留空表示不设）"
        value={targetDraft}
        onChangeText={onTargetChange}
        onEndEditing={onTargetEnd}
        keyboardType="number-pad"
        placeholder="例如：1000000"
      />
    </Sheet>
  )
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
      {sub ? <Text style={styles.statSub}>{sub}</Text> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 12,
    marginBottom: spacing.md,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 },
  badge: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.accent,
    backgroundColor: colors.accentSoft,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
    marginRight: 8,
    overflow: 'hidden',
  },
  headMeta: { fontSize: 12, color: colors.textDim },
  mainLabel: { fontSize: 12, color: colors.textDim },
  mainFee: { fontSize: 30, fontWeight: '700', color: colors.text, marginTop: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 8 },
  stat: {
    width: '50%',
    paddingVertical: 6,
    paddingRight: 8,
  },
  statLabel: { fontSize: 11.5, color: colors.textDim },
  statValue: { fontSize: 16, fontWeight: '700', color: colors.text, marginTop: 1 },
  statSub: { fontSize: 11, color: colors.textDim, marginTop: 1 },
  track: {
    height: 6,
    backgroundColor: colors.panel2,
    borderRadius: radius.pill,
    overflow: 'hidden',
    marginTop: 10,
  },
  fill: { height: 6, backgroundColor: colors.accent, borderRadius: radius.pill },
  progressText: { fontSize: 12, color: colors.text, lineHeight: 19, marginTop: 7 },
  note: { fontSize: 11.5, color: colors.textDim, lineHeight: 17, marginTop: 8 },
  secTitle: { fontSize: 14, fontWeight: '700', color: colors.text, marginBottom: spacing.sm },
})
