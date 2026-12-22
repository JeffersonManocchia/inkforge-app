/**
 * AI 续写弹层：紧接当前章末尾续写一段正文（仅发送末尾节选与参考信息）。
 * 结果只在此预览，确认后才追加到章节末尾；追加前原稿自动存入时光机。
 */
import React, { useEffect, useRef, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { CONTINUE_TARGET_DEFAULT, CONTINUE_TARGET_OPTIONS, countChineseWords } from '../core'
import {
  appendContinueText,
  askAiContinue,
  isAbortError,
  type AiContinueTarget,
  type AiRunMeta,
} from '../aiWriting'
import { confirmAction, notice } from '../confirm'
import { useProject } from '../store'
import { colors, radius, spacing } from '../theme'
import { Btn, Chip } from '../ui'
import { Sheet } from './Sheet'

export function ContinueSheet({
  visible,
  target,
  onClose,
}: {
  visible: boolean
  target: AiContinueTarget | null
  onClose: () => void
}) {
  const [targetChars, setTargetChars] = useState<number>(CONTINUE_TARGET_DEFAULT)
  const [ranChars, setRanChars] = useState<number>(CONTINUE_TARGET_DEFAULT)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<string | null>(null)
  const [truncated, setTruncated] = useState(false)
  const [meta, setMeta] = useState<AiRunMeta | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const seqRef = useRef(0)
  const targetRef = useRef<AiContinueTarget | null>(target)
  targetRef.current = target

  function abortRun() {
    seqRef.current++
    abortRef.current?.abort()
    abortRef.current = null
  }

  async function run(chars: number, t: AiContinueTarget) {
    abortRun()
    const seq = ++seqRef.current
    const ac = new AbortController()
    abortRef.current = ac
    setLoading(true)
    setError('')
    setResult(null)
    setTruncated(false)
    setMeta(null)
    setRanChars(chars)
    try {
      const res = await askAiContinue(t, chars, ac.signal)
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
    setTargetChars(CONTINUE_TARGET_DEFAULT)
    void run(CONTINUE_TARGET_DEFAULT, target)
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

  const revised = result?.trim() ?? ''
  const targetChanged = result != null && targetChars !== ranChars
  const refs: string[] = []
  if (target.nodeHint) refs.push('本章关联节点细纲')
  if (target.characterHint) refs.push('人物名单')

  function cancel() {
    abortRun()
    setLoading(false)
  }

  function apply() {
    const t = targetRef.current
    if (!t || result == null || loading || error) return
    const cont = result.trim()
    if (!cont) return
    const st = useProject.getState()
    const merged = appendContinueText(t.original, cont)
    if (!merged || merged === (t.original ?? '').trimEnd()) return
    if (!st.writeChapterContent(t.chapterId, merged, 'AI 续写前')) {
      setError('找不到对应章节（可能已被删除）或写入失败，本次未修改正文。')
      return
    }
    onClose()
    setTimeout(
      () =>
        notice(
          '已追加 AI 续写',
          `已在章节末尾追加 ${countChineseWords(cont)} 字（原文未改动）；追加前内容已存入时光机，可在「历史」中恢复。`
        ),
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
        '放弃续写结果',
        '关闭将丢弃本次 AI 续写结果，不会修改正文。',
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

  const rerunLabel =
    targetChars !== ranChars ? `按约 ${targetChars} 字重新续写` : '重新续写'

  return (
    <Sheet visible={visible} title="AI 续写" onClose={requestClose} maxHeight="90%">
      <View style={styles.chipRow}>
        {CONTINUE_TARGET_OPTIONS.map((n) => (
          <Chip
            key={n}
            label={`约 ${n} 字`}
            active={targetChars === n}
            onPress={() => {
              if (loading) return
              setTargetChars(n)
            }}
          />
        ))}
      </View>
      <Text style={styles.hint}>
        紧接「{target.chapterTitle || '未命名章节'}」末尾续写，只追加到章节末尾、不改原文；仅发送原文末尾约 3600 字
        {refs.length ? `与${refs.join('、')}` : '（当前没有关联节点细纲或人物名单参考）'}。
      </Text>

      {loading ? (
        <View style={styles.stateBox}>
          <Text style={styles.stateTitle}>AI 正在紧接原文末尾续写…</Text>
          <Text style={styles.hint}>
            期望约 {ranChars} 字；首次调用或免费档模型可能需要 10–60 秒，请稍候。
          </Text>
          <Btn label="取消" small onPress={cancel} style={{ alignSelf: 'flex-start', marginTop: 8 }} />
        </View>
      ) : error ? (
        <View style={styles.stateBox}>
          <Text style={[styles.stateTitle, { color: colors.danger }]}>续写失败</Text>
          <Text style={styles.errorText}>{error}</Text>
          <Text style={styles.hint}>请在底部「设置」中检查 AI 配置（模型 / 余额 / 网络），或换一个模型重试。</Text>
          <Btn
            label="重试"
            small
            kind="primary"
            onPress={() => {
              const t = targetRef.current
              if (t) void run(targetChars, t)
            }}
            style={{ alignSelf: 'flex-start', marginTop: 8 }}
          />
        </View>
      ) : result != null ? (
        <>
          <Text style={styles.stats}>
            续写 {countChineseWords(revised)} 字（期望约 {ranChars} 字）
            {meta?.model ? ` · ${meta.model}` : ''}
            {meta ? ` · 用时 ${(meta.elapsedMs / 1000).toFixed(1)} 秒` : ''}
          </Text>
          {truncated ? (
            <Text style={styles.warn}>
              ⚠ 模型输出达到长度上限，续写可能不完整；可改小篇幅，或换输出额度更大的模型后重新续写。
            </Text>
          ) : null}
          {targetChanged ? (
            <Text style={styles.tip}>篇幅已改为约 {targetChars} 字，点「{rerunLabel}」后生效。</Text>
          ) : null}
          <View style={styles.resultBox}>
            <Text selectable style={styles.resultText}>
              {result}
            </Text>
          </View>
        </>
      ) : (
        <View style={styles.stateBox}>
          <Text style={styles.stateTitle}>尚未生成续写结果</Text>
          <Text style={styles.hint}>可先选好篇幅，再点下方「开始续写」发起。</Text>
        </View>
      )}

      {!loading && !error ? (
        <Text style={styles.footTip}>
          确认追加后：把续写接在当前章正文末尾，原文不动；追加前自动存入时光机，可在「历史」中恢复。
        </Text>
      ) : null}

      {!loading && !error ? (
        <View style={styles.actions}>
          {result != null ? (
            <>
              <Btn
                label={rerunLabel}
                small
                onPress={() => {
                  const t = targetRef.current
                  if (t) void run(targetChars, t)
                }}
                style={{ marginRight: 8 }}
              />
              <Btn
                label="确认追加到正文"
                small
                kind="primary"
                disabled={!revised}
                onPress={apply}
                accessibilityLabel="确认追加到正文"
              />
            </>
          ) : (
            <Btn
              label="开始续写"
              small
              kind="primary"
              onPress={() => {
                const t = targetRef.current
                if (t) void run(targetChars, t)
              }}
            />
          )}
        </View>
      ) : null}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 4 },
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
  tip: { fontSize: 11.5, color: colors.accent, lineHeight: 17, marginBottom: spacing.sm },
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
