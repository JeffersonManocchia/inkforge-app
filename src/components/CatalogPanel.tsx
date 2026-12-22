/** 目录抽屉内容：手风琴式卷折叠（同时只展开一卷，默认当前章所在卷），仅渲染展开卷的章节，正文字数延后分片统计；
 *  章节可展开「整理」区做卷内排序（置顶/上移/下移/置底）与跨卷移动（移到其他卷末尾）。 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputInstance } from 'react-native'
import { countChineseWords, type Book, type Chapter, type ChapterNumberStyle, type Volume } from '../core'
import { useProject } from '../store'
import { colors, radius } from '../theme'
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
    <View>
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
    </View>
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
}: {
  volume: Volume
  open: boolean
  activeChapterId: string
  showDelete: boolean
  editing: boolean
  wordCounts: Record<string, number>
  allVolumes: Volume[]
  opsChapterId: string | null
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
}) {
  const hasCurrent = volume.chapters.some((c) => c.id === activeChapterId)
  const opsHere = open && opsChapterId != null && volume.chapters.some((c) => c.id === opsChapterId)
  const otherVolumes = useMemo(
    () => (opsHere ? allVolumes.filter((v) => v.id !== volume.id) : EMPTY_VOLUMES),
    [opsHere, allVolumes, volume.id]
  )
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
          {volume.chapters.map((c, idx) => (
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

  // 章节字数：缓存按章 id + 正文内容校验；展开某卷时先渲染行与已知字数，未命中的等抽屉滑入 / 点击反馈结束后
  // 再分片统计（每片只占主线程 5ms，期间不触发 React 重渲染），全部算完一次性上屏，避免展开 / 收起掉帧
  const [counts, setCounts] = useState<Record<string, number>>({})

  useEffect(() => {
    if (!expandedId || !book) {
      setCounts((prev) => (Object.keys(prev).length ? {} : prev))
      return
    }
    const vol = book.volumes.find((v) => v.id === expandedId)
    if (!vol) {
      setCounts((prev) => (Object.keys(prev).length ? {} : prev))
      return
    }
    const cache = COUNT_CACHE
    // 清理已删除章节的缓存，避免长期持有旧正文引用
    const valid = new Set<string>()
    for (const v of book.volumes) for (const c of v.chapters) valid.add(c.id)
    for (const key of cache.keys()) if (!valid.has(key)) cache.delete(key)

    let cancelled = false
    const known: Record<string, number> = {}
    const missing: Chapter[] = []
    for (const c of vol.chapters) {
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
    if (!missing.length) return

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
      if (cancelled) return
      setCounts((prev) => ({ ...prev, ...pending }))
    }
    // 延后到抽屉滑入动画（220ms）与点击反馈结束后再开始统计，避免与动画抢 JS 线程；
    // 已缓存的字数已同步上屏，未命中的行先显示「…」再一次性补齐
    timer = setTimeout(() => {
      timer = null
      if (!cancelled) step()
    }, 240)
    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
    }
  }, [book, expandedId])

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
          />
        )
      })}
      {!volumeCount ? <Text style={styles.dim}>还没有卷，点击「+ 新建卷」开始。</Text> : null}
    </View>
  )
})

const styles = StyleSheet.create({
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
