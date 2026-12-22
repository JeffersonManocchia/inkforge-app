/** 灵感随笔页：按书隔离的碎片记录，支持标签筛选、置顶、编辑与删除；可勾选部分条目或整书调用 AI 归纳（BYOK）。 */
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import {
  AI_INSPIRATION_TAG,
  INSPIRATION_SCOPE_LABELS,
  type InspirationDigestScope,
  type InspirationNote,
  type ParsedInspirationDigest,
} from '../core'
import { isAiConfigured, useAi } from '../ai'
import {
  collectDigestInput,
  digestToNote,
  runAiInspiration,
  type DigestRunMeta,
} from '../aiInspiration'
import { isAbortError } from '../aiWriting'
import { useProject } from '../store'
import { colors, radius, spacing } from '../theme'
import { Btn, Chip, EmptyHint, Field } from '../ui'
import { Sheet } from '../components/Sheet'
import { confirmAction, notice } from '../confirm'

function fmtDate(ts: number) {
  const d = new Date(ts)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

function splitTags(raw: string): string[] {
  return raw
    .split(/[,，、;；\s#]+/)
    .map((t) => t.trim().replace(/^#+/, ''))
    .filter(Boolean)
}

const SCOPE_ORDER: InspirationDigestScope[] = ['selected', 'inspirations', 'book']

export function InspirationScreen() {
  const books = useProject((s) => s.books)
  const currentBookId = useProject((s) => s.currentBookId)
  const inspirations = useProject((s) => s.inspirations)
  const allOutlines = useProject((s) => s.outlines)
  const allCharacters = useProject((s) => s.characters)
  const allRelations = useProject((s) => s.relations)
  const allStoryNodes = useProject((s) => s.storyNodes)
  const addInspiration = useProject((s) => s.addInspiration)
  const updateInspiration = useProject((s) => s.updateInspiration)
  const removeInspiration = useProject((s) => s.removeInspiration)

  const [tagFilter, setTagFilter] = useState('')
  const [editorOpen, setEditorOpen] = useState(false)
  const [editingId, setEditingId] = useState('')
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [tagsText, setTagsText] = useState('')
  const [error, setError] = useState('')

  // 勾选：用于「选中的灵感随笔」归纳范围
  const [selectedIds, setSelectedIds] = useState<string[]>([])

  // AI 归纳与串联：结果先预览，确认后才保存为新副本
  const [digestOpen, setDigestOpen] = useState(false)
  const [scope, setScope] = useState<InspirationDigestScope>('inspirations')
  const [digestLoading, setDigestLoading] = useState(false)
  const [progress, setProgress] = useState('')
  const [aiError, setAiError] = useState('')
  const [digestResult, setDigestResult] = useState<ParsedInspirationDigest | null>(null)
  const [runMeta, setRunMeta] = useState<DigestRunMeta | null>(null)
  const digestSeqRef = useRef(0)
  const digestAbortRef = useRef<AbortController | null>(null)

  const book = books.find((b) => b.id === currentBookId) ?? null
  const mine = useMemo(
    () => inspirations.filter((n) => n.bookId === currentBookId),
    [inspirations, currentBookId]
  )
  const bookOutlines = useMemo(
    () => allOutlines.filter((n) => n.bookId === currentBookId),
    [allOutlines, currentBookId]
  )
  const bookCharacters = useMemo(
    () => allCharacters.filter((n) => n.bookId === currentBookId),
    [allCharacters, currentBookId]
  )
  const bookRelations = useMemo(
    () => allRelations.filter((n) => n.bookId === currentBookId),
    [allRelations, currentBookId]
  )
  const bookStoryNodes = useMemo(
    () => allStoryNodes.filter((n) => n.bookId === currentBookId),
    [allStoryNodes, currentBookId]
  )
  const chapterCount = useMemo(
    () => (book ? book.volumes.reduce((n, v) => n + v.chapters.length, 0) : 0),
    [book]
  )
  const allTags = useMemo(() => {
    const set = new Set<string>()
    for (const n of mine) for (const t of n.tags || []) set.add(t)
    return [...set]
  }, [mine])
  const visible = useMemo(() => {
    const list = tagFilter ? mine.filter((n) => (n.tags || []).includes(tagFilter)) : mine
    return [...list].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt)
  }, [mine, tagFilter])

  // 删除 / 切换书籍后清掉已不存在的勾选项
  useEffect(() => {
    const ids = new Set(mine.map((n) => n.id))
    setSelectedIds((prev) => {
      const next = prev.filter((id) => ids.has(id))
      return next.length === prev.length ? prev : next
    })
  }, [mine])

  // 切换书籍：关闭归纳弹层、中止请求、清空勾选与筛选
  useEffect(() => {
    digestSeqRef.current++
    digestAbortRef.current?.abort()
    digestAbortRef.current = null
    setDigestOpen(false)
    setDigestLoading(false)
    setProgress('')
    setAiError('')
    setDigestResult(null)
    setRunMeta(null)
    setTagFilter('')
    setSelectedIds([])
  }, [currentBookId])

  useEffect(
    () => () => {
      digestSeqRef.current++
      digestAbortRef.current?.abort()
      digestAbortRef.current = null
    },
    []
  )

  function toggleSelect(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  function cancelDigest() {
    digestSeqRef.current++
    digestAbortRef.current?.abort()
    digestAbortRef.current = null
    setDigestLoading(false)
    setProgress('')
  }

  function resetDigest() {
    cancelDigest()
    setProgress('')
    setAiError('')
    setDigestResult(null)
    setRunMeta(null)
  }

  function closeDigest() {
    resetDigest()
    setDigestOpen(false)
  }

  function openDigest() {
    if (!isAiConfigured(useAi.getState().config)) {
      notice('AI 尚未配置', '请先填写并保存 AI 配置（设置 → AI 配置），再使用 AI 归纳与串联。')
      useAi.getState().openSheet()
      return
    }
    setAiError('')
    setProgress('')
    setDigestResult(null)
    setRunMeta(null)
    setScope(selectedIds.length ? 'selected' : mine.length ? 'inspirations' : 'book')
    setDigestOpen(true)
  }

  async function runDigest() {
    if (digestLoading) return
    if (!book) {
      setAiError('当前没有打开的书，无法归纳。')
      return
    }
    const cfg = useAi.getState().config
    if (!isAiConfigured(cfg)) {
      setAiError('AI 尚未配置：请先在「设置」中填写并保存 AI 配置，再回来归纳。')
      return
    }
    const seq = ++digestSeqRef.current
    digestAbortRef.current?.abort()
    const ac = new AbortController()
    digestAbortRef.current = ac
    setDigestLoading(true)
    setAiError('')
    setProgress('正在整理素材…')
    setDigestResult(null)
    setRunMeta(null)
    try {
      const input = collectDigestInput({
        book,
        inspirations: mine,
        outlines: bookOutlines,
        characters: bookCharacters,
        relations: bookRelations,
        storyNodes: bookStoryNodes,
        scope,
        selectedIds,
      })
      const run = await runAiInspiration(input, {
        config: cfg,
        signal: ac.signal,
        bookId: book.id,
        onProgress: (text) => {
          if (digestSeqRef.current === seq) setProgress(text)
        },
      })
      if (digestSeqRef.current !== seq) return
      setDigestResult(run.result)
      setRunMeta(run.meta)
    } catch (e) {
      if (digestSeqRef.current !== seq || isAbortError(e)) return
      setAiError(e instanceof Error ? e.message : 'AI 归纳失败，请重试。')
    } finally {
      if (digestSeqRef.current === seq) {
        setDigestLoading(false)
        setProgress('')
        digestAbortRef.current = null
      }
    }
  }

  function saveDigest() {
    if (!digestResult || !runMeta) return
    if (currentBookId !== runMeta.bookId) {
      setAiError('书籍已切换，无法保存本次归纳结果，请关闭后重新归纳。')
      return
    }
    const note = digestToNote(digestResult, runMeta)
    const created = addInspiration(note.title, note.content, note.tags)
    if (!created) {
      setAiError('保存新灵感副本失败，请重试。')
      return
    }
    setTagFilter('')
    setSelectedIds((prev) => prev.filter((id) => id !== created.id))
    closeDigest()
    notice(
      '已保存为新灵感副本',
      `新副本带有「${AI_INSPIRATION_TAG}」标签；原始灵感与设定未改动，可在列表中随时删除此副本。`
    )
  }

  function openNew() {
    setEditingId('')
    setTitle('')
    setContent('')
    setTagsText('')
    setError('')
    setEditorOpen(true)
  }

  function openEdit(n: InspirationNote) {
    setEditingId(n.id)
    setTitle(n.title)
    setContent(n.content)
    setTagsText((n.tags || []).join(' '))
    setError('')
    setEditorOpen(true)
  }

  function save() {
    const t = title.trim()
    const c = content.trim()
    if (!t && !c) {
      setError('请至少填写标题或内容')
      return
    }
    const tags = splitTags(tagsText)
    if (editingId) {
      updateInspiration(editingId, { title: t, content: c, tags })
    } else {
      addInspiration(t, c, tags)
    }
    setEditorOpen(false)
  }

  function askDelete() {
    if (!editingId) return
    confirmAction(
      '删除灵感',
      '删除后不可恢复，确定删除这条灵感？',
      () => {
        removeInspiration(editingId)
        setEditorOpen(false)
      },
      { confirmLabel: '删除' }
    )
  }

  function togglePin(n: InspirationNote) {
    updateInspiration(n.id, { pinned: !n.pinned })
  }

  const materialSummary = `灵感 ${mine.length} · 大纲 ${bookOutlines.length} · 人物 ${bookCharacters.length} · 关系 ${bookRelations.length} · 节点 ${bookStoryNodes.length} · 章节 ${chapterCount}`
  const scopeHint =
    scope === 'selected'
      ? `将归纳选中的 ${selectedIds.length} 条灵感随笔（仅发送这些灵感的标题、标签与内容）。`
      : scope === 'inspirations'
        ? `将归纳全书 ${mine.length} 条灵感随笔（不读取正文）。`
        : `当前书素材：${materialSummary}（只读标题与设定，不读取正文全文）。`

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.headTitle}>灵感随笔</Text>
          <Text style={styles.headMeta} numberOfLines={1}>
            《{book?.title ?? '未命名作品'}》 · {mine.length} 条
          </Text>
        </View>
        <Btn label="AI 归纳" small onPress={openDigest} accessibilityLabel="AI 归纳" style={{ marginRight: 6 }} />
        <Btn label="+ 新建" small kind="primary" onPress={openNew} accessibilityLabel="新建灵感" />
      </View>

      {allTags.length ? (
        <View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ flexGrow: 0 }}
            contentContainerStyle={styles.tagsBar}
          >
            <Chip label="全部" active={!tagFilter} onPress={() => setTagFilter('')} />
            {allTags.map((t) => (
              <Chip key={t} label={`#${t}`} active={tagFilter === t} onPress={() => setTagFilter(t)} />
            ))}
          </ScrollView>
        </View>
      ) : null}

      {mine.length ? (
        <View style={styles.selBar}>
          <Text style={styles.selText}>
            {selectedIds.length
              ? `已选 ${selectedIds.length} 条 · 可只归纳选中条目`
              : '勾选卡片左侧圆点，可只归纳选中的灵感'}
          </Text>
          <Pressable
            onPress={() =>
              selectedIds.length ? setSelectedIds([]) : setSelectedIds(visible.map((n) => n.id))
            }
            hitSlop={8}
            accessibilityLabel={selectedIds.length ? '清空选择' : '全选当前列表'}
          >
            <Text style={styles.selLink}>{selectedIds.length ? '清空选择' : '全选当前'}</Text>
          </Pressable>
        </View>
      ) : null}

      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
        {visible.map((n) => {
          const selected = selectedIds.includes(n.id)
          return (
            <Pressable
              key={n.id}
              style={[styles.card, n.pinned && styles.cardPinned, selected && styles.cardSelected]}
              onPress={() => openEdit(n)}
            >
              <View style={styles.cardHead}>
                <Pressable
                  onPress={(e) => {
                    e.stopPropagation?.()
                    toggleSelect(n.id)
                  }}
                  hitSlop={8}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: selected }}
                  aria-checked={selected}
                  accessibilityLabel={`选择灵感 ${n.title || '未命名灵感'}`}
                  style={[styles.check, selected && styles.checkOn]}
                >
                  <Text style={[styles.checkMark, selected && { color: colors.white }]}>{selected ? '✓' : ''}</Text>
                </Pressable>
                <Text style={styles.cardTitle} numberOfLines={1}>
                  {n.title || '未命名灵感'}
                </Text>
                <Pressable onPress={() => togglePin(n)} hitSlop={10} style={styles.starBtn}>
                  <Text style={{ color: n.pinned ? '#d99a2b' : colors.textDim, fontSize: 18 }}>
                    {n.pinned ? '★' : '☆'}
                  </Text>
                </Pressable>
              </View>
              {n.content ? (
                <Text style={styles.cardBody} numberOfLines={4}>
                  {n.content}
                </Text>
              ) : null}
              <View style={styles.cardFoot}>
                <View style={styles.cardTags}>
                  {(n.tags || []).map((t) => (
                    <Text key={t} style={styles.tagText}>
                      #{t}
                    </Text>
                  ))}
                </View>
                <Text style={styles.time}>{fmtDate(n.updatedAt)}</Text>
              </View>
            </Pressable>
          )
        })}
        {!visible.length ? (
          <EmptyHint>
            {tagFilter
              ? `没有带 #${tagFilter} 标签的灵感。`
              : '还没有灵感记录。随手记下想到的设定、桥段或句子，按书独立保存。'}
          </EmptyHint>
        ) : null}
      </ScrollView>

      <Sheet
        visible={editorOpen}
        title={editingId ? '编辑灵感' : '新建灵感'}
        onClose={() => setEditorOpen(false)}
      >
        <Field label="标题（可选）" value={title} onChangeText={setTitle} placeholder="一句话标题" />
        <Field
          label="内容"
          value={content}
          onChangeText={setContent}
          placeholder="随手记下灵感、桥段、对白或设定……"
          multiline
          inputStyle={{ minHeight: 140 }}
        />
        <Field
          label="标签（用空格或逗号分隔）"
          value={tagsText}
          onChangeText={setTagsText}
          placeholder="例如：伏笔 人物 桥段"
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <View style={styles.actions}>
          <Btn label="取消" onPress={() => setEditorOpen(false)} style={{ marginRight: 8 }} />
          <Btn label={editingId ? '保存修改' : '保存灵感'} kind="primary" onPress={save} />
        </View>
        {editingId ? (
          <Btn label="删除这条灵感" kind="danger" onPress={askDelete} style={{ marginTop: 12 }} />
        ) : null}
        <Text style={styles.note}>灵感按书隔离，切换书籍后只显示当前书的灵感；置顶的会排在最前面。</Text>
      </Sheet>

      <Sheet visible={digestOpen} title="AI 归纳与串联" onClose={closeDigest} maxHeight="90%">
        <Text style={styles.digestIntro}>
          只读当前书素材（不读取正文全文），手动触发；结果先在这里预览，确认后只新增一份带来源引用的灵感副本，不改动原始灵感、人物、大纲或节点。
        </Text>

        <Text style={styles.fieldLabel}>归纳范围</Text>
        <View style={styles.scopeRow}>
          {SCOPE_ORDER.map((s) => {
            const label =
              s === 'selected'
                ? `${INSPIRATION_SCOPE_LABELS[s]}（${selectedIds.length}）`
                : INSPIRATION_SCOPE_LABELS[s]
            const disabled = digestLoading || (s === 'selected' && selectedIds.length === 0)
            const active = scope === s
            return (
              <Pressable
                key={s}
                disabled={disabled}
                onPress={() => setScope(s)}
                accessibilityRole="radio"
                accessibilityState={{ selected: active, disabled }}
                aria-checked={active}
                accessibilityLabel={`归纳范围 ${INSPIRATION_SCOPE_LABELS[s]}`}
                style={[styles.scopeChip, active && styles.scopeChipOn, disabled && { opacity: 0.45 }]}
              >
                <Text style={[styles.scopeText, active && { color: colors.white, fontWeight: '700' }]}>{label}</Text>
              </Pressable>
            )
          })}
        </View>
        <Text style={styles.scopeHint}>{scopeHint}</Text>

        {aiError ? (
          <View style={styles.errorBox} accessibilityLabel="AI 归纳错误">
            <Text style={styles.errorBoxText}>{aiError}</Text>
            <View style={styles.errorActions}>
              <Btn
                label="重试"
                small
                onPress={runDigest}
                disabled={digestLoading}
                style={{ marginRight: 6 }}
                accessibilityLabel="重试 AI 归纳"
              />
              <Btn
                label="AI 设置"
                small
                onPress={() => useAi.getState().openSheet()}
                accessibilityLabel="打开 AI 设置"
              />
            </View>
          </View>
        ) : null}

        {digestLoading ? (
          <View style={styles.loadingBox} accessibilityLabel="AI 归纳进行中">
            <Text style={styles.loadingTitle}>正在归纳…</Text>
            <Text style={styles.loadingText}>{progress || '正在整理素材…'}</Text>
          </View>
        ) : null}

        {digestResult && runMeta ? (
          <View style={styles.digestResult} accessibilityLabel="AI 归纳结果">
            <Text style={styles.digestMeta}>
              {runMeta.scopeLabel} · 素材 {runMeta.sourceCount} 条 ·{' '}
              {runMeta.mode === 'chunked' ? `分块 ${runMeta.chunkCount} 块提取后汇总` : '单次归纳'} · 引用来源{' '}
              {runMeta.citedSourceCount} 个
            </Text>
            {runMeta.unresolvedSourceCount || runMeta.truncated ? (
              <Text style={styles.digestWarn}>
                {runMeta.unresolvedSourceCount ? `已忽略无效来源 ${runMeta.unresolvedSourceCount} 个` : ''}
                {runMeta.unresolvedSourceCount && runMeta.truncated ? ' · ' : ''}
                {runMeta.truncated ? '部分超长内容已截断 / 省略' : ''}
              </Text>
            ) : null}
            {runMeta.providerName || runMeta.model || runMeta.totalTokens ? (
              <Text style={styles.digestMeta}>
                {[runMeta.providerName, runMeta.model].filter(Boolean).join(' · ')}
                {runMeta.totalTokens ? ` · tokens ${runMeta.totalTokens}` : ''}
              </Text>
            ) : null}

            {digestResult.overview ? (
              <View style={styles.digestSection} accessibilityLabel="总体归纳">
                <Text style={styles.digestSecTitle}>总体归纳</Text>
                <Text style={styles.digestText}>{digestResult.overview}</Text>
              </View>
            ) : null}

            <View style={styles.digestSection}>
              <Text style={styles.digestSecTitle}>归纳与串联（{digestResult.insights.length} 条）</Text>
              {digestResult.insights.map((ins, i) => (
                <View key={i} style={styles.insight} accessibilityLabel={`归纳要点 ${i + 1} ${ins.title}`}>
                  <Text style={styles.insightTitle}>
                    {i + 1}. {ins.title}
                  </Text>
                  <Text style={styles.insightText}>{ins.summary}</Text>
                  {ins.tags.length ? (
                    <Text style={styles.insightTags}>标签：{ins.tags.join('、')}</Text>
                  ) : null}
                  {ins.sources.length ? (
                    <Text style={styles.sourceText}>
                      来源：{ins.sources.map((s) => s.label).join('；')}
                      {ins.unresolvedSourceCount ? `（另有 ${ins.unresolvedSourceCount} 个来源无效已忽略）` : ''}
                    </Text>
                  ) : (
                    <Text style={styles.sourceWarn}>来源：（未标注来源，请人工核对）</Text>
                  )}
                </View>
              ))}
              {!digestResult.insights.length ? <Text style={styles.dim}>（无分条要点）</Text> : null}
            </View>

            {digestResult.gaps.length ? (
              <View style={styles.digestSection} accessibilityLabel="可补充方向">
                <Text style={styles.digestSecTitle}>可补充 / 待完善</Text>
                {digestResult.gaps.map((g, i) => (
                  <Text key={i} style={styles.digestText}>
                    · {g}
                  </Text>
                ))}
              </View>
            ) : null}
          </View>
        ) : null}

        {!digestLoading && !digestResult && !aiError ? (
          <Text style={styles.digestEmpty}>
            选择归纳范围后点击下方「开始归纳」。结果会先在这里预览，确认后才会保存为新的灵感副本。
          </Text>
        ) : null}

        <View style={styles.digestFoot}>
          <View style={styles.digestFootRow}>
            <Btn
              label={digestLoading ? '正在归纳…' : digestResult ? '重新归纳' : '开始归纳'}
              kind="primary"
              onPress={runDigest}
              disabled={digestLoading}
              style={{ marginRight: 8 }}
              accessibilityLabel={digestResult ? '重新归纳' : '开始归纳'}
            />
            {digestLoading ? (
              <Btn
                label="取消归纳"
                onPress={cancelDigest}
                style={{ marginRight: 8 }}
                accessibilityLabel="取消 AI 归纳"
              />
            ) : null}
            <Btn
              label="保存为新灵感副本"
              onPress={saveDigest}
              disabled={digestLoading || !digestResult || !runMeta}
              accessibilityLabel="保存为新灵感副本"
            />
          </View>
          <Text style={styles.note}>
            新副本会带上「{AI_INSPIRATION_TAG}」「AI 归纳」标签，可随时在列表中删除；原始灵感与设定不会被修改。
          </Text>
        </View>
      </Sheet>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, width: '100%', minWidth: 0, backgroundColor: colors.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
  },
  headTitle: { fontSize: 18, fontWeight: '700', color: colors.text },
  headMeta: { fontSize: 11.5, color: colors.textDim, marginTop: 2 },
  tagsBar: { paddingHorizontal: spacing.lg, paddingVertical: 4, alignItems: 'center' },
  selBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingBottom: 4,
  },
  selText: { flex: 1, fontSize: 11, color: colors.textDim, lineHeight: 16 },
  selLink: { fontSize: 11.5, color: colors.accent, fontWeight: '600', paddingLeft: 8, paddingVertical: 2 },
  list: { padding: spacing.md, paddingTop: 6, paddingBottom: 40 },
  card: {
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 12,
    marginBottom: 10,
  },
  cardPinned: { borderColor: '#d9b25f', backgroundColor: '#fffaf0' },
  cardSelected: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  check: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
    backgroundColor: colors.panel,
  },
  checkOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  checkMark: { fontSize: 11, color: colors.textDim, lineHeight: 14 },
  cardTitle: { fontSize: 14.5, fontWeight: '700', color: colors.text, flex: 1, marginRight: 8 },
  starBtn: { paddingHorizontal: 4, paddingVertical: 2 },
  cardBody: { fontSize: 13.5, color: colors.text, lineHeight: 21, marginTop: 6 },
  cardFoot: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: 8 },
  cardTags: { flexDirection: 'row', flexWrap: 'wrap', flex: 1, marginRight: 8 },
  tagText: { fontSize: 11, color: colors.accent, marginRight: 8, marginTop: 2 },
  time: { fontSize: 10.5, color: colors.textDim },
  error: { fontSize: 12, color: colors.danger, marginBottom: 6 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 6 },
  note: { fontSize: 11.5, color: colors.textDim, lineHeight: 18, marginTop: 14 },
  dim: { fontSize: 11.5, color: colors.textDim, lineHeight: 17 },
  // AI 归纳弹层
  digestIntro: { fontSize: 12, color: colors.textDim, lineHeight: 18, marginBottom: 8 },
  fieldLabel: { fontSize: 12, color: colors.textDim, marginBottom: 4, marginTop: 6 },
  scopeRow: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 4 },
  scopeChip: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.panel,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
    marginRight: 6,
    marginBottom: 6,
  },
  scopeChipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  scopeText: { fontSize: 12, color: colors.text },
  scopeHint: { fontSize: 11.5, color: colors.textDim, lineHeight: 17, marginBottom: 6 },
  errorBox: {
    backgroundColor: '#fdf1e3',
    borderWidth: 1,
    borderColor: '#ebc9a2',
    borderRadius: radius.sm,
    padding: 10,
    marginTop: 4,
    marginBottom: 6,
  },
  errorBoxText: { fontSize: 12.5, color: '#8a5a1f', lineHeight: 19 },
  errorActions: { flexDirection: 'row', marginTop: 8 },
  loadingBox: {
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    padding: 10,
    marginTop: 4,
    marginBottom: 6,
  },
  loadingTitle: { fontSize: 13, fontWeight: '700', color: colors.accent },
  loadingText: { fontSize: 12, color: colors.textDim, marginTop: 4, lineHeight: 18 },
  digestResult: { marginTop: 4 },
  digestMeta: { fontSize: 11.5, color: colors.textDim, lineHeight: 17 },
  digestWarn: { fontSize: 11.5, color: '#8a5a1f', lineHeight: 17 },
  digestSection: {
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    padding: 10,
    marginTop: 8,
  },
  digestSecTitle: { fontSize: 13, fontWeight: '700', color: colors.text, marginBottom: 4 },
  digestText: { fontSize: 13, color: colors.text, lineHeight: 21 },
  insight: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingTop: 8,
    marginTop: 8,
  },
  insightTitle: { fontSize: 13.5, fontWeight: '700', color: colors.accent },
  insightText: { fontSize: 13, color: colors.text, lineHeight: 21, marginTop: 3 },
  insightTags: { fontSize: 11.5, color: colors.textDim, marginTop: 4, lineHeight: 17 },
  sourceText: { fontSize: 11.5, color: colors.textDim, marginTop: 4, lineHeight: 17 },
  sourceWarn: { fontSize: 11.5, color: '#8a5a1f', marginTop: 4, lineHeight: 17 },
  digestEmpty: { fontSize: 12, color: colors.textDim, lineHeight: 18, marginTop: 8 },
  digestFoot: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    marginTop: 12,
    paddingTop: 10,
  },
  digestFootRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
})
