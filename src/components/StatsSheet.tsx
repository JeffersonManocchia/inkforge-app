/** 番茄钟与码字统计：专注计时（完成记录按天累计）+ 近 7 天码字、有效时长、速度与番茄统计。 */
import React, { useMemo, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import type { PomodoroSettings } from '../core'
import { formatClock, usePomodoro } from '../pomodoro'
import {
  buildRecentStats,
  formatDuration,
  speedPerMin,
  summarizeDays,
  type DayStat,
} from '../stats'
import { useProject } from '../store'
import { colors, radius, spacing } from '../theme'
import { Btn, Field } from '../ui'
import { Sheet } from './Sheet'

export function StatsSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const sessions = useProject((s) => s.sessions)
  const pomodoro = useProject((s) => s.pomodoro)
  const updatePomodoroSettings = useProject((s) => s.updatePomodoroSettings)

  const rows = useMemo(() => buildRecentStats(sessions, pomodoro), [sessions, pomodoro])
  const today = rows[rows.length - 1]

  return (
    <Sheet visible={visible} title="番茄钟与码字统计" onClose={onClose}>
      {visible ? (
        <>
          <PomodoroCard focusMin={pomodoro.focusMin} breakMin={pomodoro.breakMin} update={updatePomodoroSettings} today={today} />
          <StatsCard rows={rows} />
        </>
      ) : null}
    </Sheet>
  )
}

function PomodoroCard({
  focusMin,
  breakMin,
  update,
  today,
}: {
  focusMin: number
  breakMin: number
  update: (patch: Partial<Pick<PomodoroSettings, 'focusMin' | 'breakMin'>>) => void
  today: DayStat
}) {
  const phase = usePomodoro((s) => s.phase)
  const running = usePomodoro((s) => s.running)
  const remainingMs = usePomodoro((s) => s.remainingMs)
  const totalMs = usePomodoro((s) => s.totalMs)

  // 草稿仅在卡片挂载（弹层打开）时取当前设置；合法输入即时写 store 并同步倒计时，失焦回填规范化值
  const [focusDraft, setFocusDraft] = useState(String(focusMin))
  const [breakDraft, setBreakDraft] = useState(String(breakMin))

  const pct = totalMs > 0 ? Math.min(100, Math.max(0, ((totalMs - remainingMs) / totalMs) * 100)) : 0
  const isFocus = phase === 'focus'

  function onFocusChange(t: string) {
    setFocusDraft(t)
    const s = t.trim()
    if (!s || running) return
    const n = Number(s)
    if (!Number.isFinite(n) || n < 1) return
    update({ focusMin: Math.min(120, Math.round(n)) })
    usePomodoro.getState().syncSettings()
  }
  function onFocusEnd() {
    setFocusDraft(String(useProject.getState().pomodoro.focusMin))
  }
  function onBreakChange(t: string) {
    setBreakDraft(t)
    const s = t.trim()
    if (!s || running) return
    const n = Number(s)
    if (!Number.isFinite(n) || n < 1) return
    update({ breakMin: Math.min(60, Math.round(n)) })
    usePomodoro.getState().syncSettings()
  }
  function onBreakEnd() {
    setBreakDraft(String(useProject.getState().pomodoro.breakMin))
  }

  return (
    <View style={styles.card}>
      <View style={styles.cardHead}>
        <Text style={styles.badge}>{isFocus ? '专注写作' : '休息一下'}</Text>
        <Text style={styles.headMeta}>
          今日 {today.pomodoros} 个番茄 · 专注 {today.focusMin} 分钟
        </Text>
      </View>

      <Text style={[styles.timer, !isFocus && { color: colors.success }]} accessibilityLabel="番茄钟剩余时间">
        {formatClock(remainingMs)}
      </Text>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${pct}%` as `${number}%` }, !isFocus && { backgroundColor: colors.success }]} />
      </View>

      <View style={styles.controls}>
        <Btn
          label={running ? '暂停' : '开始'}
          kind="primary"
          onPress={() => (running ? usePomodoro.getState().pause() : usePomodoro.getState().start())}
          style={{ flex: 1 }}
        />
        <Btn label="重置" onPress={() => usePomodoro.getState().reset()} style={{ flex: 1, marginLeft: 8 }} />
        <Btn label="跳过" onPress={() => usePomodoro.getState().skip()} style={{ flex: 1, marginLeft: 8 }} />
      </View>

      <View style={styles.durationRow}>
        <Field
          label="专注（1–120 分钟）"
          value={focusDraft}
          onChangeText={onFocusChange}
          onEndEditing={onFocusEnd}
          keyboardType="number-pad"
          editable={!running}
          style={{ flex: 1, marginBottom: 0 }}
        />
        <Field
          label="休息（1–60 分钟）"
          value={breakDraft}
          onChangeText={onBreakChange}
          onEndEditing={onBreakEnd}
          keyboardType="number-pad"
          editable={!running}
          style={{ flex: 1, marginLeft: 10, marginBottom: 0 }}
        />
      </View>
      <Text style={styles.note}>
        {running
          ? '计时进行中不可修改时长，先暂停或重置。'
          : '默认 25 分钟专注 / 5 分钟休息；专注结束自动记 1 个番茄并切到休息。'}
      </Text>
    </View>
  )
}

function StatsCard({ rows }: { rows: DayStat[] }) {
  const today = rows[rows.length - 1]
  const sum = useMemo(() => summarizeDays(rows), [rows])
  const maxChars = Math.max(1, ...rows.map((r) => r.chars))
  const desc = rows.slice().reverse()

  return (
    <>
      <View style={styles.card}>
        <View style={styles.cardHead}>
          <Text style={styles.badge}>码字统计</Text>
          <Text style={styles.headMeta}>近 7 天（含今天）</Text>
        </View>

        <View style={styles.grid}>
          <Stat label="今日码字" value={`${today.chars} 字`} sub="净增字数" />
          <Stat label="今日有效时长" value={formatDuration(today.activeMs)} sub="仅计时输入时段" />
          <Stat label="今日速度" value={`${speedPerMin(today.chars, today.activeMs)} 字/分`} sub="净增字数 ÷ 有效时长" />
          <Stat label="今日番茄" value={`${today.pomodoros} 个`} sub={`专注 ${today.focusMin} 分钟`} />
        </View>

        <Text style={styles.summary}>
          近 7 天累计 {sum.chars} 字 · 有效 {formatDuration(sum.activeMs)} · 番茄 {sum.pomodoros} 个（专注 {sum.focusMin} 分钟）
        </Text>
        <Text style={styles.note}>
          码字按每次结束编辑时记录；有效时长只累计相邻输入间隔不超过 3 秒的时间，停顿不计入。
        </Text>
      </View>

      <Text style={styles.secTitle}>每日明细</Text>
      <View style={styles.dayList}>
        {desc.map((r) => {
          const sp = speedPerMin(r.chars, r.activeMs)
          const barPct = r.chars > 0 ? Math.max(4, Math.round((r.chars / maxChars) * 100)) : 0
          return (
            <View key={r.date} style={styles.dayRow}>
              <Text style={styles.dayLabel}>{r.label}</Text>
              <View style={styles.dayMain}>
                <View style={styles.dayBarTrack}>
                  <View style={[styles.dayBarFill, { width: `${barPct}%` as `${number}%` }]} />
                </View>
                <Text style={styles.daySub}>
                  {r.chars} 字 · {formatDuration(r.activeMs)}
                  {sp > 0 ? ` · ${sp} 字/分` : ''}
                  {r.pomodoros > 0 ? ` · 番茄 ${r.pomodoros} 个` : ''}
                </Text>
              </View>
            </View>
          )
        })}
      </View>
    </>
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
  cardHead: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', marginBottom: 6 },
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
  timer: {
    fontSize: 44,
    fontWeight: '700',
    color: colors.text,
    textAlign: 'center',
    letterSpacing: 1,
    marginTop: 4,
  },
  track: {
    height: 6,
    backgroundColor: colors.panel2,
    borderRadius: radius.pill,
    overflow: 'hidden',
    marginTop: 8,
  },
  fill: { height: 6, backgroundColor: colors.accent, borderRadius: radius.pill },
  controls: { flexDirection: 'row', alignItems: 'center', marginTop: 12 },
  durationRow: { flexDirection: 'row', alignItems: 'flex-end', marginTop: 12 },
  note: { fontSize: 11.5, color: colors.textDim, lineHeight: 17, marginTop: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 4 },
  stat: { width: '50%', paddingVertical: 6, paddingRight: 8 },
  statLabel: { fontSize: 11.5, color: colors.textDim },
  statValue: { fontSize: 16, fontWeight: '700', color: colors.text, marginTop: 1 },
  statSub: { fontSize: 11, color: colors.textDim, marginTop: 1 },
  summary: { fontSize: 12, color: colors.text, lineHeight: 19, marginTop: 6 },
  secTitle: { fontSize: 14, fontWeight: '700', color: colors.text, marginBottom: spacing.sm },
  dayList: {
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  dayRow: { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 7 },
  dayLabel: { width: 40, fontSize: 12, fontWeight: '600', color: colors.text, marginTop: 1 },
  dayMain: { flex: 1 },
  dayBarTrack: { height: 6, backgroundColor: colors.panel2, borderRadius: radius.pill, overflow: 'hidden' },
  dayBarFill: { height: 6, backgroundColor: colors.accent, borderRadius: radius.pill },
  daySub: { fontSize: 11.5, color: colors.textDim, marginTop: 4 },
})
