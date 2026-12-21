/**
 * 强制锁定：设置目标字数 / 时长的弹层，以及码字页锁定中的紧凑状态条。
 * 运行时状态在 src/lock.ts（内存态）；锁定期间由 App.tsx 根部定时 tick 检测完成。
 */
import React, { useEffect, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { countChineseWords } from '../core'
import { useLock } from '../lock'
import { formatClock } from '../pomodoro'
import { useProject } from '../store'
import { colors, radius, spacing } from '../theme'
import { Btn, Chip, Field } from '../ui'
import { Sheet } from './Sheet'
import { confirmAction, notice } from '../confirm'

const CHAR_PRESETS = [500, 1000, 1500, 2000, 3000]
const MINUTE_PRESETS = [15, 25, 30, 45, 60]

/** 锁定中显示在码字页工具栏下方的紧凑状态条：实时字数进度 + 剩余时间。 */
export function LockBar({ chapterWords, onOpen }: { chapterWords: number; onOpen: () => void }) {
  const active = useLock((s) => s.active)
  const goalChars = useLock((s) => s.goalChars)
  const startWords = useLock((s) => s.startWords)
  const endAt = useLock((s) => s.endAt)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!active) return
    setNow(Date.now())
    const t = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(t)
  }, [active])

  if (!active) return null
  const gained = Math.max(0, chapterWords - startWords)
  const ratio = Math.min(1, gained / Math.max(1, goalChars))
  const remainMs = Math.max(0, endAt - now)

  return (
    <View style={styles.bar} accessibilityLabel="强制锁定状态">
      <View style={styles.barRow}>
        <Text style={styles.barTitle} numberOfLines={1}>
          🔒 锁定中 +{gained}/{goalChars} 字 · 剩 {formatClock(remainMs)}
        </Text>
        <Btn label="详情" small onPress={onOpen} />
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${Math.round(ratio * 100)}%` }]} />
      </View>
    </View>
  )
}

function ActivePanel({ onClose }: { onClose: () => void }) {
  const goalChars = useLock((s) => s.goalChars)
  const goalMinutes = useLock((s) => s.goalMinutes)
  const startWords = useLock((s) => s.startWords)
  const startAt = useLock((s) => s.startAt)
  const endAt = useLock((s) => s.endAt)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(t)
  }, [])

  // 锁定期间锁定的是同一章，直接读实时正文字数
  const books = useProject((s) => s.books)
  const bookId = useLock((s) => s.bookId)
  const chapterId = useLock((s) => s.chapterId)
  const book = books.find((b) => b.id === bookId)
  const chapter = book ? book.volumes.flatMap((v) => v.chapters).find((c) => c.id === chapterId) : undefined
  const gained = Math.max(0, countChineseWords(chapter?.content ?? '') - startWords)
  const ratio = Math.min(1, gained / Math.max(1, goalChars))
  const remainMs = Math.max(0, endAt - now)
  const elapsedMs = Math.max(0, now - startAt)

  return (
    <View>
      <View style={styles.card}>
        <Text style={styles.cardBig}>
          +{gained} / {goalChars} 字
        </Text>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${Math.round(ratio * 100)}%` }]} />
        </View>
        <Text style={styles.cardMeta}>
          剩余 {formatClock(remainMs)}（共 {goalMinutes} 分钟） · 已用时 {formatClock(elapsedMs)}
        </Text>
        <Text style={styles.cardMeta}>当前章：{chapter?.title ?? '（章节不存在）'}</Text>
      </View>
      <Text style={styles.hint}>
        锁定期间不能切换书籍和章节，也不能在目录里新建、删除、排序或移动章节。当前章新增字数达到 {goalChars} 字，或倒计时结束，会自动解锁并提示。
      </Text>
      <View style={styles.rowEnd}>
        <Btn label="关闭" onPress={onClose} style={{ marginRight: 8 }} />
        <Btn
          label="放弃锁定"
          kind="danger"
          onPress={() =>
            confirmAction(
              '放弃强制锁定',
              '放弃后本次锁定不计入完成，并立即解除锁定。',
              () => {
                useLock.getState().abandon()
                onClose()
              },
              { confirmLabel: '放弃' }
            )
          }
        />
      </View>
    </View>
  )
}

export function LockSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const active = useLock((s) => s.active)
  const [charsText, setCharsText] = useState('1000')
  const [minutesText, setMinutesText] = useState('30')

  function startLock() {
    const goalChars = Number(charsText)
    const goalMinutes = Number(minutesText)
    if (!Number.isFinite(goalChars) || goalChars <= 0) {
      notice('目标字数无效', '请输入大于 0 的目标字数（50–50000）。')
      return
    }
    if (!Number.isFinite(goalMinutes) || goalMinutes <= 0) {
      notice('目标时长无效', '请输入大于 0 的分钟数（1–240）。')
      return
    }
    const ok = useLock.getState().start({ goalChars, goalMinutes })
    if (!ok) {
      notice('无法开始锁定', '当前没有可编辑的章节。')
      return
    }
    onClose()
  }

  return (
    <Sheet visible={visible} title={active ? '强制锁定中' : '强制锁定'} onClose={onClose}>
      {active ? (
        <ActivePanel onClose={onClose} />
      ) : (
        <View>
          <Text style={styles.hint}>
            开启后进入专注写作：锁定期间不能切换书籍和章节，也不能在目录里新建、删除、排序或移动章节。当前章新增字数达标或倒计时结束自动解锁；需要中途停止可在「锁定中」里放弃。
          </Text>

          <Text style={styles.label}>目标字数（当前章新增）</Text>
          <View style={styles.chips}>
            {CHAR_PRESETS.map((n) => (
              <Chip key={n} label={`${n} 字`} active={charsText === String(n)} onPress={() => setCharsText(String(n))} />
            ))}
          </View>
          <Field
            label="自定义字数（50–50000）"
            value={charsText}
            onChangeText={(t) => setCharsText(t.replace(/[^\d]/g, ''))}
            keyboardType="number-pad"
            placeholder="1000"
          />

          <Text style={styles.label}>目标时长</Text>
          <View style={styles.chips}>
            {MINUTE_PRESETS.map((n) => (
              <Chip key={n} label={`${n} 分`} active={minutesText === String(n)} onPress={() => setMinutesText(String(n))} />
            ))}
          </View>
          <Field
            label="自定义分钟（1–240）"
            value={minutesText}
            onChangeText={(t) => setMinutesText(t.replace(/[^\d]/g, ''))}
            keyboardType="number-pad"
            placeholder="30"
          />

          <View style={styles.rowEnd}>
            <Btn label="取消" onPress={onClose} style={{ marginRight: 8 }} />
            <Btn label="开始锁定" kind="primary" onPress={startLock} />
          </View>
        </View>
      )}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  bar: {
    marginHorizontal: spacing.lg,
    marginTop: 2,
    marginBottom: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.sm,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: '#c3d0f8',
  },
  barRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  barTitle: { flex: 1, fontSize: 12, color: colors.accent, fontWeight: '600', marginRight: 8 },
  track: {
    height: 5,
    borderRadius: 3,
    backgroundColor: '#d5dcef',
    overflow: 'hidden',
    marginTop: 5,
  },
  fill: { height: 5, borderRadius: 3, backgroundColor: colors.accent },
  card: {
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 12,
    marginBottom: 10,
  },
  cardBig: { fontSize: 20, fontWeight: '700', color: colors.text, marginBottom: 8 },
  cardMeta: { fontSize: 12, color: colors.textDim, marginTop: 6, lineHeight: 18 },
  hint: { fontSize: 12, color: colors.textDim, lineHeight: 19, marginBottom: 12 },
  label: { fontSize: 13, fontWeight: '600', color: colors.text, marginTop: 4, marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 2 },
  rowEnd: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 8 },
})
