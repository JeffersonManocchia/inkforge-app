/** 小说节点工作台：细纲、重要内容清单（完成度）、关联章节与本地关键词检测、AI 完成度核对、关联设定、写作计时、大纲互转。 */
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import {
  STORY_NODE_LINK_KINDS,
  countChineseWords,
  detectKeyPointMatches,
  linkKindLabel,
  nodeProgress,
  nodeStatus,
  type KeyPointEvalResult,
  type KeyPointMatch,
  type StoryNode,
  type StoryNodeKeyPoint,
  type StoryNodeLinkKind,
} from '../core'
import { aiProviderPreset, isAiConfigured, useAi } from '../ai'
import { runAiNodeEval } from '../nodeEvalRun'
import { confirmAction } from '../confirm'
import { formatClock } from '../pomodoro'
import { formatWritingMs, useNodeTimer } from '../nodeTimer'
import { selectCurrentBook, useProject } from '../store'
import { colors, radius, spacing } from '../theme'
import { Btn, Chip, EmptyHint, Field, SectionTitle, Segmented } from '../ui'
import { AiSheet } from './AiSheet'
import { Sheet } from './Sheet'

type StatusFilter = 'all' | 'todo' | 'doing' | 'done'

const STATUS_LABEL: Record<'done' | 'doing' | 'todo', string> = {
  done: '已完成',
  doing: '进行中',
  todo: '未开始',
}

function excerpt(text: string, len = 44): string {
  const t = (text || '').replace(/\s+/g, ' ').trim()
  return t.length > len ? t.slice(0, len) + '…' : t
}

function parseKeywords(raw: string): string[] {
  return raw
    .split(/[,，、;；]+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

/** 节点卡上的写作时长标签：计时中的节点每秒刷新实时累计，其余只显示已结算时长。 */
function WritingMsTag({ node, running }: { node: StoryNode; running: boolean }) {
  const ms = useNodeTimer((s) =>
    running && s.startedAt > 0 && s.nodeId === node.id
      ? (node.writingMs ?? 0) + Math.max(0, s.now - s.startedAt)
      : node.writingMs ?? 0
  )
  return (
    <Text style={[styles.metaTag, running && styles.metaTagActive]}>
      {running ? `⏱ 计时中 ${formatWritingMs(ms)}` : `已写 ${formatWritingMs(ms)}`}
    </Text>
  )
}

/** 工具栏汇总：各节点已结算时长 + 正在计时的实时增量。 */
function WritingTotalTag({ base, running }: { base: number; running: boolean }) {
  const extra = useNodeTimer((s) => (running && s.startedAt > 0 ? Math.max(0, s.now - s.startedAt) : 0))
  const total = base + extra
  if (total <= 0) return null
  return <Text> · 节点累计已写 {formatWritingMs(total)}</Text>
}

/** 节点详情里的写作时长统计与开始 / 暂停计时。 */
function NodeTimerSection({ node, onToggle }: { node: StoryNode; onToggle: () => void }) {
  const running = useNodeTimer((s) => s.nodeId === node.id && s.startedAt > 0)
  const totalMs = useNodeTimer((s) =>
    s.nodeId === node.id && s.startedAt > 0
      ? (node.writingMs ?? 0) + Math.max(0, s.now - s.startedAt)
      : node.writingMs ?? 0
  )
  const sessionMs = useNodeTimer((s) =>
    s.nodeId === node.id && s.startedAt > 0 ? Math.max(0, s.now - s.startedAt) : 0
  )
  return (
    <View style={styles.timerCard} accessibilityLabel="节点写作计时">
      <View style={styles.timerHead}>
        <View style={{ flex: 1, marginRight: 8 }}>
          <Text style={styles.timerTitle}>写作时长统计</Text>
          <Text style={styles.timerTotal}>
            累计 {formatWritingMs(totalMs)}
            {running ? ` · 本次 ${formatClock(sessionMs)}` : ''}
          </Text>
        </View>
        <Btn
          label={running ? '暂停计时' : '开始计时写作'}
          small
          kind={running ? 'default' : 'primary'}
          onPress={onToggle}
        />
      </View>
      <Text style={styles.timerHint}>
        针对该节点计时写作：开始后可切到「码字」页继续写，计时不中断；每 30 秒自动累计一次，暂停、为其它节点开始计时或切换书籍时自动结算。
      </Text>
    </View>
  )
}

export function StoryNodesPanel({
  openNodeId,
  onConsumedOpenNode,
}: {
  openNodeId?: string
  onConsumedOpenNode?: () => void
}) {
  const currentBookId = useProject((s) => s.currentBookId)
  const book = useProject(selectCurrentBook)
  const allNodes = useProject((s) => s.storyNodes)
  const nodes = useMemo(
    () =>
      allNodes
        .filter((n) => n.bookId === currentBookId)
        .sort((a, b) => a.order - b.order || a.createdAt - b.createdAt),
    [allNodes, currentBookId]
  )
  const addStoryNode = useProject((s) => s.addStoryNode)
  const updateStoryNode = useProject((s) => s.updateStoryNode)
  const removeStoryNode = useProject((s) => s.removeStoryNode)
  const addKeyPoint = useProject((s) => s.addKeyPoint)
  const updateKeyPoint = useProject((s) => s.updateKeyPoint)
  const removeKeyPoint = useProject((s) => s.removeKeyPoint)
  const setStoryNodeCompleted = useProject((s) => s.setStoryNodeCompleted)
  const markKeyPointsDone = useProject((s) => s.markKeyPointsDone)
  const addNodeLink = useProject((s) => s.addNodeLink)
  const updateNodeLink = useProject((s) => s.updateNodeLink)
  const removeNodeLink = useProject((s) => s.removeNodeLink)
  const convertStoryNodeToOutline = useProject((s) => s.convertStoryNodeToOutline)

  const [filter, setFilter] = useState<StatusFilter>('all')
  const [selectedId, setSelectedId] = useState('')
  const [detailOpen, setDetailOpen] = useState(false)
  // 只订阅「正在计时的节点 id」，每秒的实时刷新由计时标签 / 详情计时区各自订阅，避免整页重渲染
  const runningId = useNodeTimer((s) => (s.nodeId && s.startedAt > 0 ? s.nodeId : ''))
  const [newKpText, setNewKpText] = useState('')
  const [kwDrafts, setKwDrafts] = useState<Record<string, string>>({})
  const [chapterPickerOpen, setChapterPickerOpen] = useState(false)
  const [detect, setDetect] = useState<{ nodeId: string; results: KeyPointMatch[] } | null>(null)
  const [aiOpen, setAiOpen] = useState(false)
  const [aiEval, setAiEval] = useState<{
    nodeId: string
    results: KeyPointEvalResult[]
    batchCount: number
    evaluatedAt: number
  } | null>(null)
  const [aiRunning, setAiRunning] = useState<{ nodeId: string; done: number; total: number } | null>(null)
  const aiAbortRef = useRef<AbortController | null>(null)
  const aiCancelSilentRef = useRef(false)
  const aiConfig = useAi((s) => s.config)
  const aiConfigured = isAiConfigured(aiConfig)
  const [notice, setNotice] = useState('')
  const [linkKind, setLinkKind] = useState<StoryNodeLinkKind>('foreshadow')
  const [linkName, setLinkName] = useState('')
  const [linkNote, setLinkNote] = useState('')
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const kwDraftsRef = useRef<Record<string, string>>({})
  kwDraftsRef.current = kwDrafts

  const current = useMemo(() => nodes.find((n) => n.id === selectedId) ?? null, [nodes, selectedId])

  useEffect(() => {
    return () => {
      if (noticeTimer.current) clearTimeout(noticeTimer.current)
      aiAbortRef.current?.abort()
    }
  }, [])

  useEffect(() => {
    // 切换书籍：正在计时的节点若不属于新书，先结算并停止
    const t = useNodeTimer.getState()
    if (t.nodeId && t.startedAt > 0) {
      const owner = useProject.getState().storyNodes.find((n) => n.id === t.nodeId)
      if (!owner || owner.bookId !== currentBookId) t.pause()
    }
    cancelAiEval(true)
    setAiEval(null)
    setSelectedId('')
    setDetailOpen(false)
    setDetect(null)
    setKwDrafts({})
  }, [currentBookId])

  // 从大纲节点跳转过来：定位并打开对应小说节点
  useEffect(() => {
    if (!openNodeId) return
    const target = nodes.find((n) => n.id === openNodeId)
    if (target) {
      setFilter('all')
      setSelectedId(target.id)
      setDetailOpen(true)
      setDetect(null)
      setAiEval(null)
      setKwDrafts({})
    }
    onConsumedOpenNode?.()
  }, [openNodeId, nodes, onConsumedOpenNode])

  function say(msg: string) {
    setNotice(msg)
    if (noticeTimer.current) clearTimeout(noticeTimer.current)
    noticeTimer.current = setTimeout(() => setNotice(''), 5000)
  }

  function commitKw(nodeId: string, kpId: string, raw: string) {
    updateKeyPoint(nodeId, kpId, { keywords: parseKeywords(raw) })
    if (kpId in kwDraftsRef.current) {
      const nextRef = { ...kwDraftsRef.current }
      delete nextRef[kpId]
      kwDraftsRef.current = nextRef
    }
    setKwDrafts((prev) => {
      const next = { ...prev }
      delete next[kpId]
      return next
    })
    setDetect(null)
    setAiEval(null)
  }

  function commitAllKw() {
    if (!current) return
    const drafts = kwDraftsRef.current
    for (const kpId of Object.keys(drafts)) {
      commitKw(current.id, kpId, drafts[kpId])
    }
  }

  function openNode(id: string) {
    cancelAiEval(true)
    setSelectedId(id)
    setDetailOpen(true)
    setNewKpText('')
    setKwDrafts({})
    setChapterPickerOpen(false)
    setNotice('')
    setLinkName('')
    setLinkNote('')
    setDetect(null)
    setAiEval(null)
  }

  function closeDetail() {
    commitAllKw()
    cancelAiEval(true)
    setDetailOpen(false)
  }

  function createNode() {
    const n = addStoryNode()
    if (!n) return
    setFilter('all')
    openNode(n.id)
    say('已新建小说节点（默认归入当前章节所在卷，可改为未分卷或其它卷）')
  }

  function askRemoveNode(n: StoryNode) {
    confirmAction(
      '删除小说节点',
      `确定删除「${n.title || '未命名节点'}」吗？细纲、重要内容清单、关联设定与写作时长都会删除，此操作不可撤销。`,
      () => {
        const t = useNodeTimer.getState()
        if (t.nodeId === n.id) t.stop()
        if (aiRunning?.nodeId === n.id) cancelAiEval(true)
        if (aiEval?.nodeId === n.id) setAiEval(null)
        removeStoryNode(n.id)
        setDetailOpen(false)
        setSelectedId('')
      },
      { confirmLabel: '删除' }
    )
  }

  function toggleTimer() {
    if (!current) return
    const t = useNodeTimer.getState()
    const title = current.title || '未命名节点'
    if (t.nodeId === current.id && t.startedAt > 0) {
      t.pause()
      say(`已暂停计时并累计到「${title}」`)
      return
    }
    const prevNode = t.nodeId && t.startedAt > 0 ? nodes.find((n) => n.id === t.nodeId) : null
    t.start(current.id)
    say(
      prevNode
        ? `已结算「${prevNode.title || '未命名节点'}」并开始为当前节点计时`
        : '开始为当前节点计时写作（切到码字页仍继续）'
    )
  }

  function toggleChapter(chapterId: string) {
    if (!current) return
    const cur = new Set(current.chapterIds ?? [])
    if (cur.has(chapterId)) cur.delete(chapterId)
    else cur.add(chapterId)
    // 保持全书目录顺序
    const ordered: string[] = []
    for (const v of book?.volumes ?? []) {
      for (const c of v.chapters) if (cur.has(c.id)) ordered.push(c.id)
    }
    updateStoryNode(current.id, { chapterIds: ordered })
    setDetect(null)
    setAiEval(null)
  }

  const linkedChapters = useMemo(() => {
    if (!current || !book) return []
    const ids = new Set(current.chapterIds ?? [])
    if (!ids.size) return []
    const out: Array<{ id: string; title: string; volumeTitle: string; words: number; content: string }> = []
    for (const v of book.volumes) {
      for (const c of v.chapters) {
        if (!ids.has(c.id)) continue
        out.push({
          id: c.id,
          title: c.title,
          volumeTitle: v.title,
          words: countChineseWords(c.content || ''),
          content: c.content || '',
        })
      }
    }
    return out
  }, [current, book])

  const groups = useMemo(() => {
    const list = nodes.filter((n) => filter === 'all' || nodeStatus(n) === filter)
    const volumes = book?.volumes ?? []
    const out: Array<{ key: string; title: string; nodes: StoryNode[] }> = []
    for (const v of volumes) {
      const arr = list.filter((n) => n.volumeId === v.id).sort((a, b) => a.order - b.order || a.createdAt - b.createdAt)
      if (arr.length) out.push({ key: v.id, title: v.title, nodes: arr })
    }
    const unassigned = list
      .filter((n) => !n.volumeId || !volumes.some((v) => v.id === n.volumeId))
      .sort((a, b) => a.order - b.order || a.createdAt - b.createdAt)
    if (unassigned.length) out.push({ key: '__none', title: '未分卷', nodes: unassigned })
    return out
  }, [nodes, filter, book])

  const stats = useMemo(() => {
    let done = 0
    let doing = 0
    let todo = 0
    let kpDone = 0
    let kpTotal = 0
    let writingMs = 0
    for (const n of nodes) {
      const s = nodeStatus(n)
      if (s === 'done') done++
      else if (s === 'doing') doing++
      else todo++
      const p = nodeProgress(n)
      kpDone += p.done
      kpTotal += p.total
      writingMs += n.writingMs ?? 0
    }
    return { total: nodes.length, done, doing, todo, kpDone, kpTotal, writingMs }
  }, [nodes])

  const curProgress = current ? nodeProgress(current) : { total: 0, done: 0, pct: 0, completed: false }
  const curStatus = current ? nodeStatus(current) : 'todo'
  const detectResults =
    detect && current && detect.nodeId === current.id ? detect.results : []
  const matchedCount = detectResults.filter((r) => r.matched).length
  const aiResultForCurrent = aiEval && current && aiEval.nodeId === current.id ? aiEval : null
  const aiMatchedCount = aiResultForCurrent ? aiResultForCurrent.results.filter((r) => r.matched).length : 0
  const aiBusyForCurrent = !!aiRunning && !!current && aiRunning.nodeId === current.id
  const aiProviderLabel = aiConfig.providerId === 'custom' ? '自定义' : aiProviderPreset(aiConfig)?.short || aiConfig.providerId

  function cancelAiEval(silent = false) {
    aiCancelSilentRef.current = silent
    const ac = aiAbortRef.current
    if (ac) ac.abort()
    else if (!silent) setAiRunning(null)
  }

  async function runAiEval() {
    if (!current || aiRunning) return
    if (!useAi.getState().loaded) await useAi.getState().load()
    const cfg = useAi.getState().config
    if (!isAiConfigured(cfg)) {
      setAiOpen(true)
      say('请先填写并保存 AI 设置（Base URL / 模型 / API Key），再开始 AI 核对。')
      return
    }
    if (!linkedChapters.length) {
      say('请先在「关联章节」中勾选要核对的章节（可多选）。')
      return
    }
    if (!current.keyPoints.length) {
      say('请先添加重要内容（细纲要点）。')
      return
    }
    const chapters = linkedChapters.filter((c) => c.content.trim())
    if (!chapters.length) {
      say('关联章节都还没有正文，无法核对。')
      return
    }
    commitAllKw()
    const node = current
    const ac = new AbortController()
    aiCancelSilentRef.current = false
    aiAbortRef.current = ac
    setAiEval(null)
    setAiRunning({ nodeId: node.id, done: 1, total: 0 })
    try {
      const out = await runAiNodeEval(
        node,
        chapters.map((c) => ({ id: c.id, title: c.title, content: c.content, volumeTitle: c.volumeTitle })),
        (batch, total) => {
          setAiRunning({ nodeId: node.id, done: batch, total })
        },
        { signal: ac.signal, config: cfg }
      )
      const matched = out.results.filter((r) => r.matched).length
      setAiEval({ nodeId: node.id, results: out.results, batchCount: out.batchCount, evaluatedAt: Date.now() })
      say(`AI 核对完成：命中 ${matched}/${out.results.length} 项（共 ${out.batchCount} 批）；确认后点「采纳 AI 命中项」。`)
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') {
        if (!aiCancelSilentRef.current) say('已取消 AI 核对')
      } else {
        say(e instanceof Error ? `AI 核对失败：${e.message}` : 'AI 核对失败')
      }
    } finally {
      if (aiAbortRef.current === ac) aiAbortRef.current = null
      aiCancelSilentRef.current = false
      setAiRunning(null)
    }
  }

  function adoptAiEval() {
    if (!current || !aiResultForCurrent) return
    const ids = aiResultForCurrent.results.filter((r) => r.matched).map((r) => r.keyPointId)
    if (!ids.length) return
    markKeyPointsDone(current.id, ids)
    setAiEval(null)
    say(`已勾选 ${ids.length} 项 AI 命中内容；未命中的可手动勾选，已勾选的也可随时取消。`)
  }

  function runDetect() {
    if (!current) return
    if (!linkedChapters.length) {
      say('请先在「关联章节」中勾选要检测的章节（可多选）。')
      return
    }
    if (!current.keyPoints.length) {
      say('请先添加重要内容（细纲要点）。')
      return
    }
    const text = linkedChapters.map((c) => c.content).join('\n')
    if (!text.trim()) {
      say('关联章节都还没有正文，无法检测。')
      return
    }
    setDetect({ nodeId: current.id, results: detectKeyPointMatches(text, current.keyPoints) })
  }

  function adoptDetect() {
    if (!current) return
    const ids = detectResults.filter((r) => r.matched).map((r) => r.id)
    if (!ids.length) return
    markKeyPointsDone(current.id, ids)
    setDetect(null)
    say(`已勾选 ${ids.length} 项命中内容；未命中的可手动勾选，已勾选的也可随时取消。`)
  }

  function submitNewKp() {
    if (!current) return
    const t = newKpText.trim()
    if (!t) return
    addKeyPoint(current.id, t)
    setNewKpText('')
    setDetect(null)
    setAiEval(null)
  }

  function submitLink() {
    if (!current) return
    if (!linkName.trim()) {
      say('请填写伏笔 / 道具 / 人物等的名称。')
      return
    }
    addNodeLink(current.id, linkKind, linkName, linkNote)
    setLinkName('')
    setLinkNote('')
  }

  function convertToOutline() {
    if (!current) return
    commitAllKw()
    const r = convertStoryNodeToOutline(current.id)
    if (r.existed) say('该节点已经转换过大纲节点，无需重复转换。')
    else if (r.ok) say('已转为大纲根节点，可在「大纲」或「思维导图」中查看。')
    else say(r.error || '转换失败')
  }

  return (
    <View style={styles.root}>
      <View style={styles.toolbar}>
        <Btn label="+ 新节点" small kind="primary" onPress={createNode} style={{ marginRight: 8 }} />
        <Text style={styles.statText}>
          共 {stats.total} 个 · 完成 {stats.done} · 进行中 {stats.doing} · 未开始 {stats.todo}
          {stats.kpTotal ? ` · 要点 ${stats.kpDone}/${stats.kpTotal}` : ''}
          <WritingTotalTag base={stats.writingMs} running={!!runningId && nodes.some((n) => n.id === runningId)} />
        </Text>
      </View>
      <View style={styles.filterRow}>
        <Segmented
          options={[
            { value: 'all', label: '全部' },
            { value: 'todo', label: '未开始' },
            { value: 'doing', label: '进行中' },
            { value: 'done', label: '已完成' },
          ]}
          value={filter}
          onChange={setFilter}
        />
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.listPad} keyboardShouldPersistTaps="handled">
        {groups.map((g) => (
          <View key={g.key} style={{ marginBottom: 6 }}>
            <Text style={styles.groupTitle}>{g.title}</Text>
            {g.nodes.map((n) => {
              const st = nodeStatus(n)
              const p = nodeProgress(n)
              const linkedCount = n.chapterIds?.length ?? 0
              const isRunning = runningId === n.id
              const hasMeta =
                linkedCount > 0 ||
                !!n.dueDate ||
                !!n.plannedWords ||
                n.links.length > 0 ||
                isRunning ||
                (n.writingMs ?? 0) > 0
              return (
                <Pressable
                  key={n.id}
                  onPress={() => openNode(n.id)}
                  style={({ pressed }) => [styles.card, pressed && { opacity: 0.8 }]}
                >
                  <View style={styles.cardHead}>
                    <Text style={styles.cardTitle} numberOfLines={1}>
                      {n.title || '未命名节点'}
                    </Text>
                    <View style={[styles.badge, badgeStyle(st)]}>
                      <Text style={[styles.badgeText, { color: statusColor(st) }]}>{STATUS_LABEL[st]}</Text>
                    </View>
                  </View>
                  {n.summary ? (
                    <Text style={styles.cardSub} numberOfLines={2}>
                      {excerpt(n.summary)}
                    </Text>
                  ) : null}
                  <View style={styles.progressRow}>
                    <View style={styles.progressTrack}>
                      <View style={[styles.progressFill, { width: `${p.pct}%`, backgroundColor: statusColor(st) }]} />
                    </View>
                    <Text style={styles.progressText}>
                      {p.total ? `${p.done}/${p.total}` : p.completed ? '完成' : '—'}
                    </Text>
                  </View>
                  {hasMeta ? (
                    <View style={styles.metaRow}>
                      {linkedCount > 0 ? <Text style={styles.metaTag}>关联 {linkedCount} 章</Text> : null}
                      {n.dueDate ? <Text style={styles.metaTag}>预计 {n.dueDate}</Text> : null}
                      {n.plannedWords ? <Text style={styles.metaTag}>预计 {n.plannedWords} 字</Text> : null}
                      {n.links.length > 0 ? <Text style={styles.metaTag}>设定 {n.links.length}</Text> : null}
                      {isRunning || (n.writingMs ?? 0) > 0 ? <WritingMsTag node={n} running={isRunning} /> : null}
                    </View>
                  ) : null}
                </Pressable>
              )
            })}
          </View>
        ))}
        {!groups.length ? (
          <EmptyHint>
            {nodes.length
              ? '当前筛选下没有节点，切回「全部」查看。'
              : '还没有小说节点，点击「+ 新节点」记录细纲与重要内容；也可以在大纲节点详情里一键转为小说节点。'}
          </EmptyHint>
        ) : null}
      </ScrollView>

      <Sheet visible={detailOpen && !!current} title="节点详情" onClose={closeDetail} maxHeight="90%">
        {current ? (
          <>
            {notice ? (
              <View style={styles.notice}>
                <Text style={styles.noticeText}>{notice}</Text>
              </View>
            ) : null}

            <Field
              label="节点标题"
              value={current.title}
              onChangeText={(t) => updateStoryNode(current.id, { title: t })}
              onEndEditing={() => {
                if (!current.title.trim()) updateStoryNode(current.id, { title: '未命名节点' })
              }}
              placeholder="节点标题"
            />

            <Text style={styles.fieldLabel}>归属卷</Text>
            <View style={styles.chipWrap}>
              <Chip
                label="未分卷"
                active={!current.volumeId}
                onPress={() => updateStoryNode(current.id, { volumeId: undefined })}
                style={{ marginRight: 6, marginBottom: 6 }}
              />
              {(book?.volumes ?? []).map((v) => (
                <Chip
                  key={v.id}
                  label={v.title || '未命名卷'}
                  active={current.volumeId === v.id}
                  onPress={() => updateStoryNode(current.id, { volumeId: v.id })}
                  style={{ marginRight: 6, marginBottom: 6 }}
                />
              ))}
            </View>

            <Field
              label={`细纲（${countChineseWords(current.summary || '')} 字）`}
              value={current.summary}
              onChangeText={(t) => updateStoryNode(current.id, { summary: t })}
              placeholder="起因 / 冲突 / 转折 / 伏笔……"
              multiline
              inputStyle={{ minHeight: 96 }}
            />

            {/* 完成度与状态 */}
            <View style={styles.statusCard}>
              <View style={styles.statusHead}>
                <Text style={styles.statusTitle}>
                  完成度 {curProgress.pct}%
                  <Text style={styles.statusSub}>
                    {'  '}
                    {curProgress.total ? `${curProgress.done}/${curProgress.total} 项要点` : curProgress.completed ? '已手动标记完成' : '暂无要点，可手动标记'}
                  </Text>
                </Text>
                <View style={[styles.badge, badgeStyle(curStatus)]}>
                  <Text style={[styles.badgeText, { color: statusColor(curStatus) }]}>{STATUS_LABEL[curStatus]}</Text>
                </View>
              </View>
              <View style={[styles.progressTrack, styles.statusTrack]}>
                <View
                  style={[styles.progressFill, { width: `${curProgress.pct}%`, backgroundColor: statusColor(curStatus) }]}
                />
              </View>
              <View style={styles.planRow}>
                <View style={styles.planCol}>
                  <Text style={styles.planLabel}>预计完成</Text>
                  <TextInput
                    style={styles.planInput}
                    value={current.dueDate ?? ''}
                    onChangeText={(t) => updateStoryNode(current.id, { dueDate: t })}
                    placeholder="YYYY-MM-DD"
                    placeholderTextColor="#a69d8e"
                  />
                </View>
                <View style={[styles.planCol, { marginLeft: 8 }]}>
                  <Text style={styles.planLabel}>预计字数</Text>
                  <TextInput
                    style={styles.planInput}
                    value={current.plannedWords ? String(current.plannedWords) : ''}
                    onChangeText={(t) => {
                      const digits = t.replace(/[^\d]/g, '')
                      updateStoryNode(current.id, { plannedWords: digits ? Number(digits) : 0 })
                    }}
                    keyboardType="number-pad"
                    placeholder="0"
                    placeholderTextColor="#a69d8e"
                  />
                </View>
              </View>
              <Btn
                label={curProgress.completed ? '取消完成' : '标记完成'}
                small
                onPress={() => {
                  const next = !curProgress.completed
                  setStoryNodeCompleted(current.id, next)
                  say(next ? '节点已标记完成' : '已取消完成标记')
                }}
                style={{ alignSelf: 'flex-start', marginTop: 8 }}
              />
            </View>

            {/* 重要内容清单 */}
            <SectionTitle>重要内容（全部勾选即视为节点完成）</SectionTitle>
            {current.keyPoints.map((kp: StoryNodeKeyPoint) => {
              const kwValue = kp.id in kwDrafts ? kwDrafts[kp.id] : (kp.keywords ?? []).join('、')
              return (
                <View key={kp.id} style={styles.kpRow}>
                  <Pressable
                    onPress={() => {
                      updateKeyPoint(current.id, kp.id, { done: !kp.done })
                      setDetect(null)
                    }}
                    hitSlop={6}
                    accessibilityLabel={`${kp.done ? '取消勾选' : '勾选'} ${kp.text}`}
                    style={[styles.checkbox, kp.done && styles.checkboxOn]}
                  >
                    <Text style={styles.checkboxMark}>{kp.done ? '✓' : ''}</Text>
                  </Pressable>
                  <View style={{ flex: 1 }}>
                    <TextInput
                      style={[styles.kpInput, kp.done && { color: colors.textDim, textDecorationLine: 'line-through' }]}
                      value={kp.text}
                      onChangeText={(t) => {
                        updateKeyPoint(current.id, kp.id, { text: t })
                        setDetect(null)
                        setAiEval(null)
                      }}
                      onBlur={() => {
                        if (!kp.text.trim()) updateKeyPoint(current.id, kp.id, { text: '未命名内容' })
                      }}
                      placeholder="重要内容，如「退婚」「觉醒金手指」"
                      placeholderTextColor="#a69d8e"
                    />
                    <TextInput
                      style={styles.kwInput}
                      value={kwValue}
                      onChangeText={(t) => {
                        kwDraftsRef.current = { ...kwDraftsRef.current, [kp.id]: t }
                        setKwDrafts((prev) => ({ ...prev, [kp.id]: t }))
                      }}
                      onBlur={() => commitKw(current.id, kp.id, kwDraftsRef.current[kp.id] ?? kwValue)}
                      placeholder="关键词（顿号或逗号分隔，留空自动提取）"
                      placeholderTextColor="#b3aa9a"
                    />
                  </View>
                  <Pressable
                    onPress={() =>
                      confirmAction('删除重要内容', `删除「${kp.text || '未命名内容'}」？`, () => {
                        removeKeyPoint(current.id, kp.id)
                        setDetect(null)
                        setAiEval(null)
                      }, { confirmLabel: '删除' })
                    }
                    hitSlop={6}
                    style={styles.kpDel}
                  >
                    <Text style={{ color: colors.danger, fontSize: 16 }}>×</Text>
                  </Pressable>
                </View>
              )
            })}
            <View style={styles.addRow}>
              <TextInput
                style={styles.addInput}
                value={newKpText}
                onChangeText={setNewKpText}
                placeholder="新增重要内容…"
                placeholderTextColor="#a69d8e"
                onSubmitEditing={submitNewKp}
                returnKeyType="done"
              />
              <Btn label="添加" small kind="primary" onPress={submitNewKp} />
            </View>

            {/* 关联章节与本地检测 */}
            <SectionTitle
              right={
                <Btn
                  label={chapterPickerOpen ? '收起章节' : '选择章节'}
                  small
                  onPress={() => setChapterPickerOpen((v) => !v)}
                />
              }
            >
              关联章节与本地检测
            </SectionTitle>
            {linkedChapters.length ? (
              <View style={styles.chipWrap}>
                {linkedChapters.map((c) => (
                  <Chip
                    key={c.id}
                    label={`${c.title} · ${c.words}字`}
                    active
                    onPress={() => toggleChapter(c.id)}
                    style={{ marginRight: 6, marginBottom: 6 }}
                  />
                ))}
              </View>
            ) : (
              <Text style={styles.hint}>尚未关联章节；点击右侧「选择章节」勾选，可多选（点已选标签可取消）。</Text>
            )}
            {chapterPickerOpen ? (
              <View style={styles.chapterPicker}>
                {(book?.volumes ?? []).map((v) => (
                  <View key={v.id} style={{ marginBottom: 6 }}>
                    <Text style={styles.volumeCaption}>{v.title}</Text>
                    {v.chapters.map((c) => {
                      const on = !!current.chapterIds?.includes(c.id)
                      return (
                        <Pressable
                          key={c.id}
                          onPress={() => toggleChapter(c.id)}
                          accessibilityLabel={`${on ? '取消关联' : '关联'} ${c.title}`}
                          style={styles.chapterRow}
                        >
                          <View style={[styles.checkbox, on && styles.checkboxOn]}>
                            <Text style={styles.checkboxMark}>{on ? '✓' : ''}</Text>
                          </View>
                          <Text style={styles.chapterTitle} numberOfLines={1}>
                            {c.title}
                          </Text>
                          <Text style={styles.chapterWords}>{countChineseWords(c.content || '')} 字</Text>
                        </Pressable>
                      )
                    })}
                  </View>
                ))}
              </View>
            ) : null}
            <View style={styles.rowBetween}>
              <Btn label="检测已写内容" small onPress={runDetect} />
              {detectResults.length ? (
                <Btn
                  label={`采纳命中项（${matchedCount}）`}
                  small
                  kind="primary"
                  disabled={!matchedCount}
                  onPress={adoptDetect}
                />
              ) : null}
            </View>
            {detectResults.length ? (
              <View style={styles.detectBox}>
                <Text style={styles.hint}>
                  本地关键词检测：命中 {matchedCount}/{detectResults.length} 项（仅作建议，采纳后才会勾选）。
                </Text>
                {detectResults.map((r) => {
                  const kp = current.keyPoints.find((k) => k.id === r.id)
                  if (!kp) return null
                  return (
                    <View key={r.id} style={styles.detectRow}>
                      <Text style={[styles.detectState, { color: r.matched ? colors.success : colors.textDim }]}>
                        {r.matched ? '命中' : '未见'}
                      </Text>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.detectText}>
                          {kp.text}
                          {kp.done ? '（已勾选）' : ''}
                        </Text>
                        <Text style={styles.detectSub}>
                          {r.keywords.length
                            ? `关键词：${r.keywords.join('、')}${r.hits.length ? ` · 命中：${r.hits.join('、')}` : ''}`
                            : '未能从描述中提取关键词，可填写关键词后再试'}
                        </Text>
                      </View>
                    </View>
                  )
                })}
              </View>
            ) : null}

            {/* AI 完成度核对（BYOK） */}
            <SectionTitle right={<Btn label="AI 设置" small onPress={() => setAiOpen(true)} />}>
              AI 完成度核对（BYOK）
            </SectionTitle>
            <View style={styles.aiBox} accessibilityLabel="AI 完成度核对">
              <Text style={styles.aiStatus}>
                {aiConfigured
                  ? `已配置：${aiProviderLabel} · ${aiConfig.model}`
                  : '尚未配置：点右上「AI 设置」填写 Base URL / 模型 / API Key。'}
              </Text>
              <Text style={styles.aiHint}>
                把关联章节按每批最多 6 章 / 约 6500 字分批交给 AI，逐项判断重要内容是否已写进正文；命中必须附正文原文摘录作为证据，否则按未见处理；仅作建议，采纳后才勾选。
              </Text>
              {aiBusyForCurrent ? (
                <View style={styles.aiProgressRow}>
                  <Text style={styles.aiProgress}>
                    正在核对第 {Math.max(1, aiRunning?.done ?? 1)}/{Math.max(1, aiRunning?.total ?? 1)} 批…
                  </Text>
                  <Btn label="取消核对" small onPress={() => cancelAiEval(false)} />
                </View>
              ) : (
                <View style={styles.aiActions}>
                  <Btn
                    label={aiResultForCurrent ? '重新 AI 核对' : 'AI 核对'}
                    small
                    kind="primary"
                    disabled={!!aiRunning}
                    onPress={runAiEval}
                    style={{ marginRight: 8 }}
                  />
                  {aiResultForCurrent ? (
                    <Btn
                      label={`采纳 AI 命中项（${aiMatchedCount}）`}
                      small
                      disabled={!aiMatchedCount}
                      onPress={adoptAiEval}
                    />
                  ) : null}
                </View>
              )}
              {!linkedChapters.length || !current.keyPoints.length ? (
                <Text style={styles.aiHint}>需先勾选至少一章有正文的关联章节，并添加重要内容。</Text>
              ) : null}
              {aiResultForCurrent ? (
                <View style={styles.aiResultBox}>
                  <Text style={styles.hint}>
                    {`AI 核对：命中 ${aiMatchedCount}/${aiResultForCurrent.results.length} 项 · 共 ${aiResultForCurrent.batchCount} 批（仅作建议，采纳后才勾选）。`}
                  </Text>
                  {aiResultForCurrent.results.map((r) => {
                    const kp = current.keyPoints.find((k) => k.id === r.keyPointId)
                    if (!kp) return null
                    return (
                      <View key={r.keyPointId} style={styles.detectRow}>
                        <Text style={[styles.detectState, { color: r.matched ? colors.success : colors.textDim }]}>
                          {r.matched ? '命中' : '未见'}
                        </Text>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.detectText}>
                            {kp.text}
                            {kp.done ? '（已勾选）' : ''}
                          </Text>
                          {r.matched ? <Text style={styles.aiEvidence}>证据：“{r.evidence}”</Text> : null}
                          <Text style={styles.detectSub}>
                            {r.matched
                              ? `置信 ${Math.round(r.confidence * 100)}%`
                              : r.invalidEvidence
                                ? '证据无效已忽略'
                                : ''}
                            {r.reason
                              ? `${r.matched || r.invalidEvidence ? ' · ' : ''}${r.reason}`
                              : ''}
                            {r.batchIndexes.length ? ` · 命中于第 ${r.batchIndexes.join('/')} 批` : ''}
                          </Text>
                        </View>
                      </View>
                    )
                  })}
                </View>
              ) : null}
            </View>

            {/* 关联设定 */}
            <SectionTitle>关联设定（伏笔 / 道具 / 人物 / 势力）</SectionTitle>
            {current.links.map((l) => (
              <View key={l.id} style={styles.linkRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.linkTitle}>
                    【{linkKindLabel(l.kind)}】{l.name}
                  </Text>
                  {l.note ? <Text style={styles.linkNote}>{l.note}</Text> : null}
                </View>
                {l.kind === 'foreshadow' ? (
                  <Chip
                    label={l.resolved ? '已回收' : '未回收'}
                    active={l.resolved}
                    onPress={() => updateNodeLink(current.id, l.id, { resolved: !l.resolved })}
                    style={{ marginRight: 6 }}
                  />
                ) : null}
                <Pressable onPress={() => removeNodeLink(current.id, l.id)} hitSlop={6} style={{ padding: 4 }}>
                  <Text style={{ color: colors.danger, fontSize: 16 }}>×</Text>
                </Pressable>
              </View>
            ))}
            <View style={styles.chipWrap}>
              {STORY_NODE_LINK_KINDS.map((k) => (
                <Chip
                  key={k.id}
                  label={k.label}
                  active={linkKind === k.id}
                  onPress={() => setLinkKind(k.id)}
                  style={{ marginRight: 6, marginBottom: 6 }}
                />
              ))}
            </View>
            <View style={styles.linkForm}>
              <TextInput
                style={[styles.addInput, { marginRight: 6 }]}
                value={linkName}
                onChangeText={setLinkName}
                placeholder="名称"
                placeholderTextColor="#a69d8e"
              />
              <TextInput
                style={[styles.addInput, { flex: 1.4 }]}
                value={linkNote}
                onChangeText={setLinkNote}
                placeholder="备注（可选）"
                placeholderTextColor="#a69d8e"
              />
            </View>
            <Btn label="+ 添加关联设定" small onPress={submitLink} style={{ alignSelf: 'flex-start', marginBottom: 10 }} />

            {/* 写作时长统计 */}
            <NodeTimerSection node={current} onToggle={toggleTimer} />

            {/* 互转与删除 */}
            <View style={styles.footerActions}>
              <Btn label="转为大纲节点" small kind="primary" onPress={convertToOutline} style={{ marginRight: 6 }} />
              <Btn label="删除节点" small kind="danger" onPress={() => askRemoveNode(current)} />
            </View>
            <Btn label="完成" onPress={closeDetail} />
          </>
        ) : null}
      </Sheet>

      <AiSheet
        visible={aiOpen}
        onClose={() => setAiOpen(false)}
        onSaved={() => say(`已保存 AI 设置（${useAi.getState().config.model}），可开始 AI 核对。`)}
      />
    </View>
  )
}

function statusColor(s: 'done' | 'doing' | 'todo'): string {
  return s === 'done' ? colors.success : s === 'doing' ? colors.accent : colors.textDim
}
function badgeStyle(s: 'done' | 'doing' | 'todo') {
  const c = statusColor(s)
  return { borderColor: c, backgroundColor: s === 'done' ? '#e6f3ec' : s === 'doing' ? colors.accentSoft : colors.panel2 }
}

const styles = StyleSheet.create({
  root: { flex: 1, width: '100%', minWidth: 0 },
  toolbar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, paddingTop: 4, paddingBottom: 4 },
  statText: { flex: 1, fontSize: 11, color: colors.textDim },
  filterRow: { paddingHorizontal: spacing.lg, paddingBottom: 6 },
  listPad: { paddingHorizontal: spacing.lg, paddingBottom: 24 },
  groupTitle: { fontSize: 12, fontWeight: '700', color: colors.textDim, marginTop: 6, marginBottom: 5 },
  card: {
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 6,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardTitle: { flex: 1, fontSize: 14, fontWeight: '600', color: colors.text, marginRight: 6 },
  badge: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 7, paddingVertical: 1 },
  badgeText: { fontSize: 10, fontWeight: '600' },
  cardSub: { fontSize: 12, color: colors.textDim, marginTop: 3, lineHeight: 17 },
  progressRow: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
  progressTrack: { flex: 1, height: 5, borderRadius: 3, backgroundColor: colors.panel2, overflow: 'hidden' },
  progressFill: { height: 5, borderRadius: 3 },
  progressText: { marginLeft: 8, fontSize: 10, color: colors.textDim, minWidth: 28, textAlign: 'right' },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 5 },
  metaTag: {
    fontSize: 10,
    color: colors.textDim,
    backgroundColor: colors.panel2,
    borderRadius: 5,
    paddingHorizontal: 5,
    paddingVertical: 1,
    marginRight: 5,
    marginBottom: 2,
    overflow: 'hidden',
  },
  metaTagActive: { color: colors.accent, backgroundColor: colors.accentSoft, fontWeight: '600' },
  timerCard: {
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    padding: 9,
    marginBottom: 10,
  },
  timerHead: { flexDirection: 'row', alignItems: 'center' },
  timerTitle: { fontSize: 13, fontWeight: '600', color: colors.text },
  timerTotal: { fontSize: 12, color: colors.accent, fontWeight: '600', marginTop: 3 },
  timerHint: { fontSize: 11, color: colors.textDim, lineHeight: 16, marginTop: 6 },
  notice: {
    backgroundColor: colors.accentSoft,
    borderRadius: radius.sm,
    paddingHorizontal: 9,
    paddingVertical: 6,
    marginBottom: spacing.sm,
  },
  noticeText: { fontSize: 12, color: colors.accent },
  fieldLabel: { fontSize: 12, color: colors.textDim, marginBottom: 4 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 4 },
  statusCard: {
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    padding: 9,
    marginBottom: spacing.sm,
  },
  statusHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  statusTitle: { fontSize: 13, fontWeight: '600', color: colors.text, flex: 1, marginRight: 6 },
  statusSub: { fontSize: 11, fontWeight: '400', color: colors.textDim },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  statusTrack: { flex: 0, alignSelf: 'stretch' },
  planRow: { flexDirection: 'row', marginTop: 8 },
  planCol: { flex: 1, minWidth: 0 },
  planLabel: { fontSize: 11, color: colors.textDim, marginBottom: 3 },
  planInput: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    backgroundColor: colors.panel,
    paddingHorizontal: 8,
    paddingVertical: 5,
    fontSize: 12,
    color: colors.text,
    minHeight: 32,
  },
  kpRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: 8,
    paddingVertical: 5,
    marginBottom: 6,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.panel,
    marginRight: 7,
    marginTop: 4,
  },
  checkboxOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  checkboxMark: { color: colors.white, fontSize: 12, fontWeight: '700', lineHeight: 14 },
  kpInput: { fontSize: 13, color: colors.text, paddingVertical: 2, minHeight: 26 },
  kwInput: { fontSize: 11, color: colors.textDim, paddingVertical: 1, minHeight: 20, marginTop: 1 },
  kpDel: { paddingHorizontal: 4, paddingVertical: 3, marginLeft: 4 },
  addRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  addInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    backgroundColor: colors.panel,
    paddingHorizontal: 8,
    paddingVertical: 6,
    fontSize: 13,
    color: colors.text,
    marginRight: 6,
  },
  hint: { fontSize: 11, color: colors.textDim, lineHeight: 16, marginBottom: 6 },
  chapterPicker: {
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    padding: 8,
    marginBottom: 6,
  },
  volumeCaption: { fontSize: 11, fontWeight: '700', color: colors.textDim, marginBottom: 2 },
  chapterRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 3 },
  chapterTitle: { flex: 1, fontSize: 12, color: colors.text },
  chapterWords: { fontSize: 10, color: colors.textDim, marginLeft: 6 },
  detectBox: {
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    padding: 8,
    marginTop: 8,
    marginBottom: 4,
  },
  detectRow: { flexDirection: 'row', alignItems: 'flex-start', marginTop: 4 },
  detectState: { fontSize: 11, fontWeight: '700', width: 32 },
  detectText: { fontSize: 12, color: colors.text },
  detectSub: { fontSize: 10, color: colors.textDim, marginTop: 1 },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: 8,
    paddingVertical: 5,
    marginBottom: 5,
  },
  linkTitle: { fontSize: 12, color: colors.text },
  linkNote: { fontSize: 10, color: colors.textDim, marginTop: 1 },
  linkForm: { flexDirection: 'row', marginBottom: 6 },
  footerActions: { flexDirection: 'row', marginTop: 6, marginBottom: 10 },
  aiBox: {
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    padding: 8,
    marginTop: 6,
    marginBottom: 8,
  },
  aiStatus: { fontSize: 12, fontWeight: '600', color: colors.text, marginBottom: 4 },
  aiHint: { fontSize: 11, color: colors.textDim, lineHeight: 16, marginBottom: 4 },
  aiActions: { flexDirection: 'row', alignItems: 'center', marginTop: 4, marginBottom: 2 },
  aiProgressRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  aiProgress: { flex: 1, fontSize: 12, color: colors.accent, fontWeight: '600', marginRight: 8 },
  aiResultBox: {
    marginTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingTop: 6,
  },
  aiEvidence: { fontSize: 11, color: colors.text, lineHeight: 16, marginTop: 2 },
})
