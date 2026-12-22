/**
 * AI 润色弹层：整章 / 选区润色，结果仅在此对照预览，确认后才替换正文；
 * 替换前自动把原稿存入时光机快照，可随时恢复。
 */
import React, { useEffect, useRef, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { countChineseWords } from '../core'
import {
  applySelectionPolish,
  askAiPolish,
  isAbortError,
  type AiPolishTarget,
  type AiRunMeta,
} from '../aiWriting'
import { confirmAction, notice } from '../confirm'
import { useProject } from '../store'
import { colors, radius, spacing } from '../theme'
import { Btn, Chip } from '../ui'
import { Sheet } from './Sheet'

type Mode = 'chapter' | 'selection'

export function PolishSheet({
  visible,
  target,
  onClose,
}: {
  visible: boolean
  target: AiPolishTarget | null
  onClose: () => void
}) {
  const [mode, setMode] = useState<Mode>('chapter')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<string | null>(null)
  const [truncated, setTruncated] = useState(false)
  const [meta, setMeta] = useState<AiRunMeta | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const seqRef = useRef(0)
  const targetRef = useRef<AiPolishTarget | null>(target)
  targetRef.current = target

  function abortRun() {
    seqRef.current++
    abortRef.current?.abort()
    abortRef.current = null
  }

  async function run(m: Mode, t: AiPolishTarget) {
    abortRun()
    const seq = ++seqRef.current
    const ac = new AbortController()
    abortRef.current = ac
    setLoading(true)
    setError('')
    setResult(null)
    setTruncated(false)
    setMeta(null)
    try {
      const original = m === 'selection' && t.selection ? t.selection.text : t.content
      let context: string | undefined
      if (m === 'selection' && t.selection) {
        const c = t.content
        context = `${c.slice(Math.max(0, t.selection.start - 240), t.selection.start)}${t.selection.text}${c.slice(
          t.selection.end,
          t.selection.end + 240
        )}`
      }
      const res = await askAiPolish(original, { mode: m, ...(context ? { context } : {}), signal: ac.signal })
      if (seq !== seqRef.current) return
      if (!res.text) {
        setError('AI 返回了空内容，请重试或换一个模型。')
        return
      }
      setResult(res.text)
      setTruncated(res.finishReason === 'length')
      setMeta({ model: res.model, finishReason: res.finishReason, elapsedMs: res.elapsedMs })
    } catch (e) {
      if (seq !== seqRef.current || isAbortError(e)) return
      setError(e instanceof Error ? e.message : 'AI 调用失败')
    } finally {
      if (seq === seqRef.current) {
        setLoading(false)
        abortRef.current = null
      }
    }
  }

  useEffect(() => {
    if (!visible || !target) return
    const initial: Mode = target.mode === 'selection' && target.selection?.text.trim() ? 'selection' : 'chapter'
    setMode(initial)
    void run(initial, target)
    return () => {
      abortRun()
      setLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, target])

  useEffect(
    () => () => {
      abortRun()
    },
    []
  )

  if (!target) return null

  const selection = target.selection
  const originalText = mode === 'selection' && selection ? selection.text : target.content
  const revised = result?.trim() ?? ''
  const changed = result != null && revised !== originalText.trim()

  function switchMode(m: Mode) {
    const t = targetRef.current
    if (!t || loading || m === mode) return
    if (m === 'selection' && !t.selection) return
    setMode(m)
    void run(m, t)
  }

  function cancel() {
    abortRun()
    setLoading(false)
  }

  function apply() {
    const t = targetRef.current
    if (!t || result == null || loading || error) return
    const text = result.trim()
    if (!text) return
    const st = useProject.getState()
    const cur = st.books.flatMap((b) => b.volumes.flatMap((v) => v.chapters)).find((c) => c.id === t.chapterId)
    if (!cur) {
      setError('找不到对应章节（可能已被删除），本次未修改正文。')
      return
    }
    if (mode === 'chapter') {
      if (text === (cur.content ?? '').trim()) return
      if (!st.writeChapterContent(t.chapterId, text, 'AI 润色前原稿')) {
        setError('写入正文失败，请重试。')
        return
      }
      onClose()
      setTimeout(
        () => notice('已应用 AI 润色', '整章已替换为润色稿；润色前原稿已存入时光机，可在「历史」中恢复。'),
        260
      )
      return
    }
    const sel = t.selection
    if (!sel) return
    const next = applySelectionPolish(cur.content ?? '', sel, text)
    if (next == null) {
      setError('找不到原来的选区（正文可能已在别处改动），本次未修改正文；可重新选区后再试。')
      return
    }
    if (!st.writeChapterContent(t.chapterId, next, 'AI 局部润色前')) {
      setError('写入正文失败，请重试。')
      return
    }
    onClose()
    setTimeout(
      () => notice('已应用 AI 局部润色', `已替换选中的 ${sel.text.length} 字，其余内容未动；替换前内容已存入时光机，可在「历史」中恢复。`),
      260
    )
  }

  function requestClose() {
    const hasPending = result != null && !loading && !error
    if (loading) {
      abortRun()
      setLoading(false)
    }
    if (hasPending) {
      confirmAction(
        '放弃润色结果',
        '关闭将丢弃本次 AI 润色结果，不会修改正文。',
        () => {
          abortRun()
          onClose()
        },
        { confirmLabel: '放弃', destructive: true }
      )
      return
    }
    abortRun()
    onClose()
  }

  return (
    <Sheet visible={visible} title="AI 润色" onClose={requestClose} maxHeight="90%">
      <View style={styles.modeRow}>
        <Chip
          label={`整章（${countChineseWords(target.content)} 字）`}
          active={mode === 'chapter'}
          onPress={() => switchMode('chapter')}
        />
        <Chip
          label={selection ? `选中文字（${countChineseWords(selection.text)} 字）` : '选中文字（未选中）'}
          active={mode === 'selection'}
          onPress={() => switchMode('selection')}
        />
      </View>
      <Text style={styles.hint}>
        章节：{target.chapterTitle || '未命名章节'} · 润色结果仅在此预览，确认后才替换正文；替换前自动保存时光机快照。
      </Text>

      {loading ? (
        <View style={styles.stateBox}>
          <Text style={styles.stateTitle}>AI 正在润色{mode === 'chapter' ? '整章' : '选中文字'}…</Text>
          <Text style={styles.hint}>
            原文 {countChineseWords(originalText)} 字；首次调用或免费档模型可能需要 10–60 秒，请稍候。
          </Text>
          <Btn label="取消" small onPress={cancel} style={{ alignSelf: 'flex-start', marginTop: 8 }} />
        </View>
      ) : error ? (
        <View style={styles.stateBox}>
          <Text style={[styles.stateTitle, { color: colors.danger }]}>润色失败</Text>
          <Text style={styles.errorText}>{error}</Text>
          <Text style={styles.hint}>请在底部「设置」中检查 AI 配置（模型 / 余额 / 网络），或换一个模型重试。</Text>
          <Btn
            label="重试"
            small
            kind="primary"
            onPress={() => {
              const t = targetRef.current
              if (t) void run(mode, t)
            }}
            style={{ alignSelf: 'flex-start', marginTop: 8 }}
          />
        </View>
      ) : result != null ? (
        <>
          <Text style={styles.stats}>
            原文 {countChineseWords(originalText)} 字 → 润色后 {countChineseWords(revised)} 字
            {meta?.model ? ` · ${meta.model}` : ''}
            {meta ? ` · 用时 ${(meta.elapsedMs / 1000).toFixed(1)} 秒` : ''}
          </Text>
          {truncated ? (
            <Text style={styles.warn}>
              ⚠ 模型输出达到长度上限，润色稿可能不完整；可改用「选中文字」分段润色，或换输出额度更大的模型。
            </Text>
          ) : null}
          {!changed ? (
            <Text style={styles.hint}>AI 认为原文无需修改（或只做了无法体现的空白调整）。</Text>
          ) : null}
          <View style={styles.resultBox}>
            <Text selectable style={styles.resultText}>
              {result}
            </Text>
          </View>
        </>
      ) : (
        <View style={styles.stateBox}>
          <Text style={styles.stateTitle}>已取消本次润色</Text>
          <Text style={styles.hint}>未修改正文。可点下方「开始润色」重新发起。</Text>
        </View>
      )}

      {!loading && !error ? (
        <Text style={styles.footTip}>
          {mode === 'chapter'
            ? '确认替换后：当前章改为润色稿；替换前原稿自动存入时光机，可在「历史」中恢复。'
            : '确认替换后：只替换选中的文字，其余内容不动；替换前自动写入时光机快照。'}
        </Text>
      ) : null}

      {!loading && !error ? (
        <View style={styles.actions}>
          {result != null ? (
            <>
              <Btn
                label={mode === 'selection' ? '重新润色选中' : '重新润色整章'}
                small
                onPress={() => {
                  const t = targetRef.current
                  if (t) void run(mode, t)
                }}
                style={{ marginRight: 8 }}
              />
              <Btn
                label={mode === 'chapter' ? '确认替换整章' : '确认替换选中文字'}
                small
                kind="primary"
                disabled={!changed}
                onPress={apply}
                accessibilityLabel={mode === 'chapter' ? '确认替换整章' : '确认替换选中文字'}
              />
            </>
          ) : (
            <Btn
              label="开始润色"
              small
              kind="primary"
              onPress={() => {
                const t = targetRef.current
                if (t) void run(mode, t)
              }}
            />
          )}
        </View>
      ) : null}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  modeRow: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 4 },
  hint: { fontSize: 11.5, color: colors.textDim, lineHeight: 17, marginBottom: spacing.sm },
  stateBox: {
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  stateTitle: { fontSize: 13.5, fontWeight: '700', color: colors.text, marginBottom: 6 },
  errorText: { fontSize: 12.5, color: colors.danger, lineHeight: 19, marginBottom: 6 },
  stats: { fontSize: 11.5, color: colors.textDim, marginBottom: 6 },
  warn: {
    fontSize: 11.5,
    color: '#9a5b12',
    lineHeight: 17,
    backgroundColor: '#fdf1df',
    borderRadius: radius.sm,
    paddingHorizontal: 8,
    paddingVertical: 6,
    marginBottom: spacing.sm,
    overflow: 'hidden',
  },
  resultBox: {
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  resultText: { fontSize: 14, lineHeight: 23, color: colors.text },
  footTip: { fontSize: 11.5, color: colors.textDim, lineHeight: 17, marginBottom: spacing.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
})
