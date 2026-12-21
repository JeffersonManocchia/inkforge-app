/** 码字统计视图辅助：按本地自然日汇总写作会话（WritingSession）与番茄钟记录。 */
import type { PomodoroSettings, WritingSession } from './core'
import { todayKey } from './store'

export interface DayStat {
  /** YYYY-MM-DD */
  date: string
  /** 今天 / 昨天 / M/D */
  label: string
  /** 当日码字：各次写作会话净增字数之和（单次为负按 0 计） */
  chars: number
  /** 当日有效写作时长（毫秒） */
  activeMs: number
  /** 当日完成番茄数 */
  pomodoros: number
  /** 当日专注分钟数 */
  focusMin: number
}

/** 从某天往前（含当天）连续 n 天的本地日期键，按时间升序（最后一项是当天）。 */
export function recentDayKeys(count = 7, endTs: number = Date.now()): string[] {
  const end = new Date(endTs)
  const keys: string[] = []
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(end.getFullYear(), end.getMonth(), end.getDate() - i, 12, 0, 0)
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    keys.push(`${d.getFullYear()}-${m}-${day}`)
  }
  return keys
}

function dayNumber(key: string): number {
  const [y, m, d] = key.split('-').map((x) => Number(x))
  return Date.UTC(y, (m || 1) - 1, d || 1)
}

/** 日期键的展示标签：今天 / 昨天 / M/D。 */
export function dayLabel(key: string, today: string = todayKey()): string {
  const diff = Math.round((dayNumber(today) - dayNumber(key)) / 86400000)
  if (diff === 0) return '今天'
  if (diff === 1) return '昨天'
  const [, m, d] = key.split('-')
  return `${Number(m)}/${Number(d)}`
}

/** 码字速度（净增字 / 分钟）；有效时长为 0 时返回 0。 */
export function speedPerMin(chars: number, activeMs: number): number {
  if (chars <= 0 || activeMs <= 0) return 0
  return Math.round(chars / (activeMs / 60000))
}

/** 时长展示：不足 1 分钟显示秒，不足 1 小时显示分，否则显示小时 + 分。 */
export function formatDuration(ms: number): string {
  const sec = Math.round(Math.max(0, ms) / 1000)
  if (sec < 60) return `${sec} 秒`
  const min = Math.floor(sec / 60)
  if (min < 60) return `${min} 分`
  const h = Math.floor(min / 60)
  const m = min % 60
  return m ? `${h} 小时 ${m} 分` : `${h} 小时`
}

/** 汇总最近 days 天（升序，最后一项为今天）：码字、有效时长、番茄数与专注分钟。 */
export function buildRecentStats(
  sessions: WritingSession[],
  pomodoro: PomodoroSettings,
  days = 7,
  now: number = Date.now()
): DayStat[] {
  const keys = recentDayKeys(days, now)
  const today = todayKey(now)
  const map = new Map<string, DayStat>()
  for (const k of keys) {
    map.set(k, { date: k, label: dayLabel(k, today), chars: 0, activeMs: 0, pomodoros: 0, focusMin: 0 })
  }
  for (const s of sessions) {
    if (!Number.isFinite(s.endedAt)) continue
    const row = map.get(todayKey(s.endedAt))
    if (!row) continue
    row.chars += Math.max(0, (s.charsAdded || 0) - (s.charsDeleted || 0))
    row.activeMs += Math.max(0, s.activeMs || 0)
  }
  for (const r of pomodoro.records) {
    const row = map.get(r.date)
    if (!row) continue
    row.pomodoros += Math.max(0, r.count || 0)
    row.focusMin += Math.max(0, r.minutes || 0)
  }
  return keys.map((k) => map.get(k) as DayStat)
}

export interface StatsSummary {
  chars: number
  activeMs: number
  pomodoros: number
  focusMin: number
}

export function summarizeDays(rows: DayStat[]): StatsSummary {
  const out: StatsSummary = { chars: 0, activeMs: 0, pomodoros: 0, focusMin: 0 }
  for (const r of rows) {
    out.chars += r.chars
    out.activeMs += r.activeMs
    out.pomodoros += r.pomodoros
    out.focusMin += r.focusMin
  }
  return out
}
