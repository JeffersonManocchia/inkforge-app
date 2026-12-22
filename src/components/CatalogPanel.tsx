/** 目录抽屉内容：手风琴式卷折叠（同时只展开一卷，默认当前章所在卷），章节行按需渐进渲染（先渲染首屏，滚动到底再加载更多），
 *  正文字数延后分片统计；章节可展开「整理」区做卷内排序（置顶/上移/下移/置底）与跨卷移动（移到其他卷末尾）。 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type TextInputInstance,
} from 'react-native'
import { countChineseWords, type Book, type Chapter, type ChapterNumberStyle, type Volume } from '../core'
import { useProject } from '../store'
import { colors, radius, spacing } from '../theme'
import { Btn, Segmented } from '../ui'
import { confirmAction, notice } from '../confirm'

function initialExpandedId(book: Book | null, currentChapterId: string): string | null {
  if (!book || !book.volumes.length) return null
  const curVol = book.volumes.find((v) => v.chapters.some((c) => c.id === currentChapterId))
  return (curVol ?? book.volumes[0]).id
}

type CountCache = Map<string, { content: string; count: number }>

// 全模块共享字数缓存：抽屉关闭会卸载 CatalogPanel，缓存放在组件外后重新打开同一卷无需重扫正文
const COUNT_CACHE: CountCache = new Map()

// 展开卷首屏渲染的章节行数 / 每次滚动加载更多追加的行数 / 距离底部多少像素提前加载
const INITIAL_ROWS = 18
const MORE_ROWS = 22
const LOAD_AHEAD_PX = 420
// 抽屉首次打开：等滑入动画（280ms，双 rAF 后起播）彻底结束后再开始字数统计，避免与动画抢 JS 线程
const FIRST_STATS_DELAY = 360

/** 读取某卷前 limit 章命中缓存的字数（用于挂载初始 state，避免打开后再触发一次全量重渲染）。 */
function cachedCounts(book: Book | null, volumeId: string | null, limit: number): Record<string, number> {
  const known: Record<string, number> = {}
  if (!book || !volumeId) return known
  const vol = book.volumes.find((v) => v.id === volumeId)
  if (!vol) return known
  const n = Math.min(limit, vol.chapters.length)
  for (let i = 0; i < n; i++) {
    const c = vol.chapters[i]
    const hit = COUNT_CACHE.get(c.id)
    if (hit && hit.content === (c.content ?? '')) known[c.id] = hit.count
  }
  return known
}

/** 卷标题：默认纯文本（避免为每一卷挂原生输入框），点击后才切换为输入框编辑。 */
function VolumeTitle({
  volumeId,
  title,
  editing,
  onStartRename,
  onCommitRename,
}: {
  volumeId: string
  title: string
  editing: boolean
  onStartRename: (id: string) => void
  onCommitRename: (id: string, title: string) => void
}) {
  const [draft, setDraft] = useState(title)
  const committedRef = useRef(false)
  const inputRef = useRef<TextInputInstance>(null)

  useEffect(() => {
    if (!editing) return
    setDraft(title)
    committedRef.current = false
    // 等点击事件序列结束后再聚焦，避免 Pressable 的抬起事件把刚挂载的输入框瞬间失焦
    const timer = setTimeout(() => inputRef.current?.focus(), 0)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing])

  if (!editing) {
    return (
      <Pressable
        style={styles.titlePress}
        onPress={() => onStartRename(volumeId)}
        accessibilityRole="button"
        accessibilityLabel={`重命名卷 ${title || '未命名卷'}`}
      >
        <Text style={[styles.volumeTitleText, !title.trim() && styles.titlePlaceholder]} numberOfLines={1}>
          {title || '未命名卷'}
        </Text>
      </Pressable>
    )
  }

  function commit() {
    if (committedRef.current) return
    committedRef.current = true
    onCommitRename(volumeId, draft)
  }

  return (
    <TextInput
      ref={inputRef}
      style={styles.volumeTitleInput}
      value={draft}
      onChangeText={setDraft}
      selectTextOnFocus
      onBlur={commit}
      onSubmitEditing={commit}
      placeholder="卷名"
      placeholderTextColor="#a69d8e"
      returnKeyType="done"
    />
  )
}

export type ChapterMoveKind = -1 | 1 | 'top' | 'bottom'

const EMPTY_VOLUMES: Volume[] = []

const ChapterRow = React.memo(function ChapterRow({
  chapter,
  index,
  total,
  active,
  count,
  opsOpen,
  otherVolumes,
  onPickChapter,
  onToggleOps,
  onMoveBy,
  onMoveToVolume,
  onDeleteChapter,
}: {
  chapter: Chapter
  index: number
  total: number
  active: boolean
  count: number | undefined
  opsOpen: boolean
  otherVolumes: Volume[]
  onPickChapter: (id: string) => void
  onToggleOps: (id: string) => void
  onMoveBy: (id: string, where: ChapterMoveKind) => void
  onMoveToVolume: (id: string, volumeId: string) => void
  onDeleteChapter: (id: string, title: string) => void
}) {
  return (
    <>
      <View style={[styles.chapterRow, active && styles.chapterRowActive]}>
        <Pressable style={{ flex: 1 }} accessibilityLabel={`章节 ${chapter.title}`} onPress={() => onPickChapter(chapter.id)}>
          <Text style={[styles.chapterRowTitle, active && { color: colors.accent, fontWeight: '700' }]}>{chapter.title}</Text>
          <Text style={styles.dim}>{count === undefined ? '…' : `${count} 字`}</Text>
        </Pressable>
        <Pressable
          onPress={() => onToggleOps(chapter.id)}
          hitSlop={6}
          style={styles.deleteBtn}
          accessibilityRole="button"
          accessibilityLabel={`整理章节 ${chapter.title}`}
        >
          <Text style={[styles.opsToggleText, opsOpen && { color: colors.accent }]}>⋯</Text>
        </Pressable>
        <Pressable
          onPress={() => onDeleteChapter(chapter.id, chapter.title)}
          hitSlop={8}
          style={styles.deleteBtn}
          accessibilityLabel={`删除章节 ${chapter.title}`}
        >
          <Text style={{ color: colors.danger, fontSize: 16 }}>×</Text>
        </Pressable>
      </View>
      {opsOpen ? (
        <View style={styles.opsPanel}>
          <View style={styles.opsRow}>
            <Btn
              label="置顶"
              small
              disabled={index === 0}
              onPress={() => onMoveBy(chapter.id, 'top')}
              style={styles.opsBtn}
              accessibilityLabel={`置顶章节 ${chapter.title}`}
            />
            <Btn
              label="上移"
              small
              disabled={index === 0}
              onPress={() => onMoveBy(chapter.id, -1)}
              style={styles.opsBtn}
              accessibilityLabel={`上移章节 ${chapter.title}`}
            />
            <Btn
              label="下移"
              small
              disabled={index === total - 1}
              onPress={() => onMoveBy(chapter.id, 1)}
              style={styles.opsBtn}
              accessibilityLabel={`下移章节 ${chapter.title}`}
            />
            <Btn
              label="置底"
              small
              disabled={index === total - 1}
              onPress={() => onMoveBy(chapter.id, 'bottom')}
              style={styles.opsBtn}
              accessibilityLabel={`置底章节 ${chapter.title}`}
            />
          </View>
          <Text style={styles.opsLabel}>移到其他卷末尾</Text>
          {otherVolumes.length ? (
            <View style={styles.opsRow}>
              {otherVolumes.map((v) => (
                <Btn
                  key={v.id}
                  label={v.title.trim() || '未命名卷'}
                  small
                  onPress={() => onMoveToVolume(chapter.id, v.id)}
                  style={styles.opsBtn}
                  accessibilityLabel={`移到卷 ${v.title}`}
                />
              ))}
            </View>
          ) : (
            <Text style={styles.dim}>暂无其他卷，先新建卷后再移动。</Text>
          )}
        </View>
      ) : null}
    </>
  )
})

const VolumeItem = React.memo(function VolumeItem({
  volume,
  open,
  activeChapterId,
  showDelete,
  editing,
  wordCounts,
  allVolumes,
  opsChapterId,
  chapterLimit,
  onToggle,
  onStartRename,
  onCommitRename,
  onAddChapter,
  onDeleteVolume,
  onPickChapter,
  onToggleOps,
  onMoveBy,
  onMoveToVolume,
  onDeleteChapter,
  onLoadMore,
}: {
  volume: Volume
  open: boolean
  activeChapterId: string
  showDelete: boolean
  editing: boolean
  wordCounts: Record<string, number>
  allVolumes: Volume[]
  opsChapterId: string | null
  /** 展开卷当前渲染的章节行数（渐进加载，首屏不再挂载整卷） */
  chapterLimit: number
  onToggle: (id: string) => void
  onStartRename: (id: string) => void
  onCommitRename: (id: string, title: string) => void
  onAddChapter: (id: string) => void
  onDeleteVolume: (v: Volume) => void
  onPickChapter: (id: string) => void
  onToggleOps: (id: string) => void
  onMoveBy: (id: string, where: ChapterMoveKind) => void
  onMoveToVolume: (id: string, volumeId: string) => void
  onDeleteChapter: (id: string, title: string) => void
  onLoadMore: () => void
}) {
  const hasCurrent = volume.chapters.some((c) => c.id === activeChapterId)
  const opsHere = open && opsChapterId != null && volume.chapters.some((c) => c.id === opsChapterId)
  const otherVolumes = useMemo(
    () => (opsHere ? allVolumes.filter((v) => v.id !== volume.id) : EMPTY_VOLUMES),
    [opsHere, allVolumes, volume.id]
  )
  const limit = Math.min(Math.max(0, chapterLimit), volume.chapters.length)
  const remaining = volume.chapters.length - limit
  return (
    <View style={styles.volumeBlock}>
      <View style={styles.volumeHead}>
        <Pressable
          onPress={() => onToggle(volume.id)}
          hitSlop={8}
          style={styles.volumeToggle}
          accessibilityRole="button"
          accessibilityLabel={`${open ? '收起' : '展开'}卷 ${volume.title || '未命名卷'}`}
        >
          <Text style={styles.volumeToggleText}>{open ? '▾' : '▸'}</Text>
        </Pressable>
        <VolumeTitle
          volumeId={volume.id}
          title={volume.title}
          editing={editing}
          onStartRename={onStartRename}
          onCommitRename={onCommitRename}
        />
        <Btn label="+ 章" small onPress={() => onAddChapter(volume.id)} />
        {showDelete ? (
          <Pressable
            onPress={() => onDeleteVolume(volume)}
            hitSlop={8}
            style={styles.volumeDeleteBtn}
            accessibilityLabel={`删除卷 ${volume.title}`}
          >
            <Text style={{ color: colors.danger, fontSize: 16, fontWeight: '600' }}>×</Text>
          </Pressable>
        ) : null}
      </View>

      {open ? (
        <>
          {volume.chapters.slice(0, limit).map((c, idx) => (
            <ChapterRow
              key={c.id}
              chapter={c}
              index={idx}
              total={volume.chapters.length}
              active={c.id === activeChapterId}
              count={wordCounts[c.id]}
              opsOpen={opsHere && c.id === opsChapterId}
              otherVolumes={otherVolumes}
              onPickChapter={onPickChapter}
              onToggleOps={onToggleOps}
              onMoveBy={onMoveBy}
              onMoveToVolume={onMoveToVolume}
              onDeleteChapter={onDeleteChapter}
            />
          ))}
          {volume.chapters.length === 0 ? <Text style={styles.dim}>本卷暂无章节，点击「+ 章」新建。</Text> : null}
          {remaining > 0 ? (
            <Pressable
              onPress={onLoadMore}
              style={styles.loadMoreBtn}
              accessibilityRole="button"
              accessibilityLabel={`加载更多章节 ${volume.title || '未命名卷'}`}
            >
              <Text style={styles.loadMoreText}>继续加载余下 {remaining} 章</Text>
            </Pressable>
          ) : null}
        </>
      ) : (
        <Pressable
          onPress={() => onToggle(volume.id)}
          style={styles.collapsedMeta}
          accessibilityLabel={`展开卷内容 ${volume.title}`}
        >
          <Text style={styles.dim}>
            共 {volume.chapters.length} 章{hasCurrent ? ' · 含当前章' : ''}
          </Text>
        </Pressable>
      )}
    </View>
  )
})

export const CatalogPanel = React.memo(function CatalogPanel({
  book,
  currentChapterId,
  onPickChapter,
  locked = false,
}: {
  book: Book | null
  currentChapterId: string
  onPickChapter: (chapterId: string) => void
  /** 强制锁定中：禁止切章（当前章除外）、新增 / 删除 / 排序 / 跨卷移动 */
  locked?: boolean
}) {
  const chapterNumberStyle = useProject((s) => s.chapterNumberStyle)

  // 手风琴：同时只展开一卷（null 表示全部折叠）
  const [expandedId, setExpandedId] = useState<string | null>(() => initialExpandedId(book, currentChapterId))
  const [editingVolumeId, setEditingVolumeId] = useState<string | null>(null)
  // 当前展开「整理」操作区的章节（同时只开一个）
  const [opsChapterId, setOpsChapterId] = useState<string | null>(null)

  // 展开卷当前渲染窗口大小（按卷记录；换卷自动回到首屏行数）
  const [visibleFor, setVisibleFor] = useState<{ volumeId: string | null; count: number }>({
    volumeId: null,
    count: INITIAL_ROWS,
  })

  // 章节字数：缓存按章 id + 正文内容校验；展开某卷时先渲染首屏行与已知字数，未命中的等抽屉滑入动画结束后
  // 再分片统计（每片只占主线程 5ms，期间不触发 React 重渲染），全部算完一次性上屏，避免展开 / 收起掉帧
  const [counts, setCounts] = useState<Record<string, number>>(() =>
    cachedCounts(book, initialExpandedId(book, currentChapterId), INITIAL_ROWS)
  )

  const expandedVol = expandedId && book ? (book.volumes.find((v) => v.id === expandedId) ?? null) : null
  const chapterTotal = expandedVol?.chapters.length ?? 0
  const visibleCount = Math.min(chapterTotal, visibleFor.volumeId === expandedId ? visibleFor.count : INITIAL_ROWS)
  const chapterTotalRef = useRef(0)
  chapterTotalRef.current = chapterTotal
  const visibleCountRef = useRef(0)
  visibleCountRef.current = visibleCount
  // 是否处于「抽屉打开后的第一批」：只有首批需要等滑入动画结束再统计，抽屉内换卷 / 滚动加载直接统计
  const openingRef = useRef(true)

  useEffect(() => {
    if (!expandedId || !expandedVol || !book) {
      openingRef.current = false
      setCounts((prev) => (Object.keys(prev).length ? {} : prev))
      return
    }
    const cache = COUNT_CACHE
    // 清理已删除章节的缓存，避免长期持有旧正文引用
    const valid = new Set<string>()
    for (const v of book.volumes) for (const c of v.chapters) valid.add(c.id)
    for (const key of cache.keys()) if (!valid.has(key)) cache.delete(key)

    const limit = Math.min(visibleCount, expandedVol.chapters.length)
    const known: Record<string, number> = {}
    const missing: Chapter[] = []
    for (let i = 0; i < limit; i++) {
      const c = expandedVol.chapters[i]
      const content = c.content ?? ''
      const hit = cache.get(c.id)
      if (hit && hit.content === content) known[c.id] = hit.count
      else missing.push(c)
    }
    setCounts((prev) => {
      const pk = Object.keys(prev)
      const nk = Object.keys(known)
      if (pk.length === nk.length && nk.every((k) => prev[k] === known[k])) return prev
      return known
    })
    const delay = openingRef.current ? FIRST_STATS_DELAY : 0
    openingRef.current = false
    if (!missing.length) return

    let cancelled = false
    let i = 0
    let timer: ReturnType<typeof setTimeout> | null = null
    const pending: Record<string, number> = {}

    const step = () => {
      if (cancelled) return
      const start = Date.now()
      while (i < missing.length && Date.now() - start < 5) {
        const c = missing[i++]
        const content = c.content ?? ''
        const count = countChineseWords(content)
        cache.set(c.id, { content, count })
        pending[c.id] = count
      }
      if (i < missing.length) {
        timer = setTimeout(step, 0)
        return
      }
      if (!cancelled && Object.keys(pending).length) setCounts((prev) => ({ ...prev, ...pending }))
    }
    timer = setTimeout(
      () => {
        timer = null
        if (!cancelled) step()
      },
      delay
    )
    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
    }
  }, [book, expandedId, expandedVol, visibleCount])

  // 滚动加载更多章节（追加一批行，不一次挂载整卷）
  const loadMore = useCallback(() => {
    if (!expandedId) return
    const total = chapterTotalRef.current
    if (visibleCountRef.current >= total) return
    setVisibleFor((prev) => {
      const cur = Math.min(total, prev.volumeId === expandedId ? prev.count : INITIAL_ROWS)
      return { volumeId: expandedId, count: Math.min(total, cur + MORE_ROWS) }
    })
  }, [expandedId])

  // 滚动容器指标：接近底部时提前追加下一批；内容不足以滚动时自动补齐，避免剩余章节不可达
  const viewportHRef = useRef(0)
  const contentHRef = useRef(0)
  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent
      if (contentSize.height - (contentOffset.y + layoutMeasurement.height) < LOAD_AHEAD_PX) loadMore()
    },
    [loadMore]
  )
  const fillIfNeeded = useCallback(() => {
    if (contentHRef.current > 0 && viewportHRef.current > 0 && contentHRef.current - viewportHRef.current <= 40) loadMore()
  }, [loadMore])
  const handleLayout = useCallback(
    (e: LayoutChangeEvent) => {
      viewportHRef.current = e.nativeEvent.layout.height
      fillIfNeeded()
    },
    [fillIfNeeded]
  )
  const handleContentSizeChange = useCallback(
    (_w: number, h: number) => {
      contentHRef.current = h
      fillIfNeeded()
    },
    [fillIfNeeded]
  )

  const blockLocked = useCallback((): boolean => {
    if (!locked) return false
    notice('强制锁定中', '完成本次强制锁定或放弃后才能调整目录。')
    return true
  }, [locked])

  const toggleVolume = useCallback((id: string) => {
    setEditingVolumeId(null)
    setOpsChapterId(null)
    setExpandedId((prev) => (prev === id ? null : id))
  }, [])

  const toggleOps = useCallback((chapterId: string) => {
    setEditingVolumeId(null)
    setOpsChapterId((prev) => (prev === chapterId ? null : chapterId))
  }, [])

  const moveBy = useCallback(
    (chapterId: string, where: ChapterMoveKind) => {
      if (blockLocked()) return
      const st = useProject.getState()
      const b = st.books.find((x) => x.id === st.currentBookId)
      const vol = b?.volumes.find((v) => v.chapters.some((c) => c.id === chapterId))
      if (!vol) return
      const idx = vol.chapters.findIndex((c) => c.id === chapterId)
      const total = vol.chapters.length
      const target = where === 'top' ? 0 : where === 'bottom' ? total - 1 : idx + where
      if (target === idx || target < 0 || target > total - 1) return
      st.moveChapter(chapterId, vol.id, target)
    },
    [blockLocked]
  )

  const moveToVolume = useCallback(
    (chapterId: string, volumeId: string) => {
      if (blockLocked()) return
      const st = useProject.getState()
      const b = st.books.find((x) => x.id === st.currentBookId)
      const targetVol = b?.volumes.find((v) => v.id === volumeId)
      if (!targetVol) return
      const ok = st.moveChapter(chapterId, volumeId, targetVol.chapters.length)
      if (!ok) return
      // 移动到目标卷后展开目标卷，方便看到移入的章节
      setEditingVolumeId(null)
      setOpsChapterId(null)
      setExpandedId(volumeId)
    },
    [blockLocked]
  )

  const handlePickChapter = useCallback(
    (chapterId: string) => {
      if (locked && chapterId !== currentChapterId) {
        notice('强制锁定中', '完成本次强制锁定或放弃后才能切换章节。')
        return
      }
      onPickChapter(chapterId)
    },
    [locked, currentChapterId, onPickChapter]
  )

  const startRename = useCallback((id: string) => setEditingVolumeId(id), [])

  const commitRename = useCallback((id: string, title: string) => {
    const st = useProject.getState()
    const cur = st.books.find((b) => b.id === st.currentBookId)
    const vol = cur?.volumes.find((v) => v.id === id)
    if (vol && vol.title !== title) st.renameVolume(id, title)
    setEditingVolumeId((prev) => (prev === id ? null : prev))
  }, [])

  const onAddVolume = useCallback(() => {
    if (blockLocked()) return
    const st = useProject.getState()
    st.addVolume()
    const next = useProject.getState()
    const b = next.books.find((x) => x.id === next.currentBookId)
    const last = b?.volumes[b.volumes.length - 1]
    setEditingVolumeId(null)
    setOpsChapterId(null)
    if (last) setExpandedId(last.id)
  }, [blockLocked])

  const onAddChapter = useCallback(
    (volumeId: string) => {
      if (blockLocked()) return
      useProject.getState().addChapter(volumeId)
      setEditingVolumeId(null)
      setOpsChapterId(null)
      setExpandedId(volumeId)
      // 新增的章节位于卷末：展开窗口到本卷全部章节，确保刚建的章节立刻可见可点
      const next = useProject.getState()
      const b = next.books.find((x) => x.id === next.currentBookId)
      const vol = b?.volumes.find((v) => v.id === volumeId)
      if (vol) setVisibleFor({ volumeId, count: vol.chapters.length })
    },
    [blockLocked]
  )

  const onDeleteVolume = useCallback(
    (v: Volume) => {
      if (blockLocked()) return
      const n = v.chapters.length
      const name = v.title.trim() || '未命名卷'
      const msg =
        n > 0
          ? `删除卷「${name}」会同时删除其中 ${n} 章（含正文），此操作不可撤销。`
          : `确定删除卷「${name}」吗？`
      confirmAction('删除卷', msg, () => {
        const st = useProject.getState()
        const ok = st.deleteVolume(v.id)
        if (!ok) {
          notice('无法删除', '至少需要保留一卷。')
          return
        }
        setEditingVolumeId((prev) => (prev === v.id ? null : prev))
        setOpsChapterId(null)
        setExpandedId((prev) => {
          if (prev !== v.id) return prev
          const next = useProject.getState()
          const b = next.books.find((x) => x.id === next.currentBookId)
          if (!b || !b.volumes.length) return null
          const cur = b.volumes.find((vol) => vol.chapters.some((c) => c.id === next.currentChapterId))
          return (cur ?? b.volumes[0]).id
        })
      })
    },
    [blockLocked]
  )

  const onDeleteChapter = useCallback(
    (id: string, title: string) => {
      if (blockLocked()) return
      confirmAction(
        '删除章节',
        `确定删除「${title}」？该操作会同时从本地草稿中移除本章。`,
        () => {
          useProject.getState().deleteChapter(id)
          setOpsChapterId((prev) => (prev === id ? null : prev))
        },
        { confirmLabel: '删除' }
      )
    },
    [blockLocked]
  )

  const volumes = book?.volumes ?? []
  const volumeCount = volumes.length
  const emptyCounts = useMemo<Record<string, number>>(() => ({}), [])

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.scrollContent}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={Platform.OS === 'web' ? 'none' : 'on-drag'}
      onScroll={handleScroll}
      scrollEventThrottle={16}
      onLayout={handleLayout}
      onContentSizeChange={handleContentSizeChange}
    >
      <View>
        <View style={styles.rowBetween}>
          <Text style={styles.dim}>共 {volumeCount} 卷</Text>
          <Btn label="+ 新建卷" small kind="primary" onPress={onAddVolume} />
        </View>
        <View style={styles.styleRow}>
          <Text style={styles.dim}>新章编号</Text>
          <View style={{ flex: 1, marginLeft: 8 }}>
            <Segmented<ChapterNumberStyle>
              options={[
                { value: 'cn', label: '中文 第一章' },
                { value: 'arabic', label: '阿拉伯 第1章' },
              ]}
              value={chapterNumberStyle}
              onChange={(v) => useProject.getState().setChapterNumberStyle(v)}
            />
          </View>
        </View>
        <Text style={styles.styleHint}>只影响之后新建的卷与章节，不改已有章节标题。每次只展开一卷。</Text>
        {locked ? (
          <View style={styles.lockedHint} accessibilityLabel="目录已锁定">
            <Text style={styles.lockedHintText}>强制锁定中：完成后才能切换章节、增删或整理目录。</Text>
          </View>
        ) : null}

        {volumes.map((v) => {
          const open = v.id === expandedId
          return (
            <VolumeItem
              key={v.id}
              volume={v}
              open={open}
              activeChapterId={currentChapterId}
              showDelete={volumeCount > 1}
              editing={editingVolumeId === v.id}
              wordCounts={open ? counts : emptyCounts}
              allVolumes={volumes}
              opsChapterId={open ? opsChapterId : null}
              chapterLimit={open ? visibleCount : 0}
              onToggle={toggleVolume}
              onStartRename={startRename}
              onCommitRename={commitRename}
              onAddChapter={onAddChapter}
              onDeleteVolume={onDeleteVolume}
              onPickChapter={handlePickChapter}
              onToggleOps={toggleOps}
              onMoveBy={moveBy}
              onMoveToVolume={moveToVolume}
              onDeleteChapter={onDeleteChapter}
              onLoadMore={loadMore}
            />
          )
        })}
        {!volumeCount ? <Text style={styles.dim}>还没有卷，点击「+ 新建卷」开始。</Text> : null}
      </View>
    </ScrollView>
  )
})

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  scrollContent: { padding: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.lg, userSelect: 'none' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  dim: { fontSize: 12, color: colors.textDim },
  styleRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  styleHint: { fontSize: 11, color: colors.textDim, lineHeight: 16, marginBottom: 10 },
  volumeBlock: {
    backgroundColor: colors.panel,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 10,
    marginBottom: 10,
  },
  volumeHead: { flexDirection: 'row', alignItems: 'center' },
  volumeToggle: {
    width: 26,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 2,
  },
  volumeToggleText: { fontSize: 13, color: colors.textDim, fontWeight: '700' },
  titlePress: { flex: 1, minWidth: 0, paddingVertical: 2 },
  volumeTitleText: { fontSize: 14, fontWeight: '700', color: colors.text },
  titlePlaceholder: { color: '#a69d8e', fontWeight: '400' },
  volumeTitleInput: {
    flex: 1,
    minWidth: 0,
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
    paddingVertical: 0,
    paddingHorizontal: 4,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    backgroundColor: colors.bg,
    minHeight: 30,
  },
  volumeDeleteBtn: { paddingHorizontal: 8, paddingVertical: 2 },
  collapsedMeta: { paddingTop: 6, paddingLeft: 28 },
  chapterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 7,
    paddingHorizontal: 8,
    borderRadius: radius.sm,
    marginTop: 6,
    backgroundColor: colors.bg,
  },
  chapterRowActive: { backgroundColor: colors.accentSoft },
  chapterRowTitle: { fontSize: 13, color: colors.text },
  deleteBtn: { paddingHorizontal: 8, paddingVertical: 2 },
  opsToggleText: { fontSize: 15, color: colors.textDim, fontWeight: '700' },
  opsPanel: {
    marginTop: 4,
    padding: 8,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderStyle: 'dashed',
    backgroundColor: colors.panel,
  },
  opsRow: { flexDirection: 'row', flexWrap: 'wrap' },
  opsBtn: { marginRight: 6, marginBottom: 6 },
  opsLabel: { fontSize: 11, color: colors.textDim, marginTop: 2, marginBottom: 6 },
  loadMoreBtn: {
    marginTop: 8,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderStyle: 'dashed',
  },
  loadMoreText: { fontSize: 12, color: colors.accent, fontWeight: '600' },
  lockedHint: {
    backgroundColor: '#fdf1e3',
    borderWidth: 1,
    borderColor: '#efcf9f',
    borderRadius: radius.sm,
    paddingHorizontal: 8,
    paddingVertical: 6,
    marginBottom: 10,
  },
  lockedHintText: { fontSize: 11.5, color: '#8a5a1f', lineHeight: 17 },
})
