/** 目录抽屉内容：卷可折叠（默认只展开当前章所在卷），仅展开的卷渲染章节，避免大量卷 / 章一次性挂载卡顿。 */
import React, { useMemo, useState } from 'react'
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { countChineseWords, type Book, type ChapterNumberStyle, type Volume } from '../core'
import { useProject } from '../store'
import { colors, radius, spacing } from '../theme'
import { Btn, Segmented } from '../ui'
import { confirmAction, notice } from '../confirm'

function initialExpanded(book: Book | null, currentChapterId: string): Record<string, boolean> {
  const map: Record<string, boolean> = {}
  if (!book || !book.volumes.length) return map
  const curVol = book.volumes.find((v) => v.chapters.some((c) => c.id === currentChapterId))
  const target = curVol ?? book.volumes[0]
  if (target) map[target.id] = true
  return map
}

export function CatalogPanel({
  book,
  currentChapterId,
  onPickChapter,
}: {
  book: Book | null
  currentChapterId: string
  onPickChapter: (chapterId: string) => void
}) {
  const addVolume = useProject((s) => s.addVolume)
  const renameVolume = useProject((s) => s.renameVolume)
  const deleteVolume = useProject((s) => s.deleteVolume)
  const chapterNumberStyle = useProject((s) => s.chapterNumberStyle)
  const setChapterNumberStyle = useProject((s) => s.setChapterNumberStyle)
  const addChapter = useProject((s) => s.addChapter)
  const deleteChapter = useProject((s) => s.deleteChapter)

  const [expanded, setExpanded] = useState<Record<string, boolean>>(() => initialExpanded(book, currentChapterId))

  // 只统计已展开卷的字数，折叠卷不扫描正文；展开某个卷时按需计算一次
  const wordCounts = useMemo(() => {
    const map: Record<string, number> = {}
    if (!book) return map
    for (const v of book.volumes) {
      if (!expanded[v.id]) continue
      for (const c of v.chapters) map[c.id] = countChineseWords(c.content ?? '')
    }
    return map
  }, [book, expanded])

  function toggleVolume(id: string) {
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  function onAddVolume() {
    addVolume()
    const st = useProject.getState()
    const b = st.books.find((x) => x.id === st.currentBookId)
    const last = b?.volumes[b.volumes.length - 1]
    if (last) setExpanded((prev) => ({ ...prev, [last.id]: true }))
  }

  function onAddChapter(volumeId: string) {
    addChapter(volumeId)
    setExpanded((prev) => (prev[volumeId] ? prev : { ...prev, [volumeId]: true }))
  }

  function onDeleteVolume(v: Volume) {
    const n = v.chapters.length
    const name = v.title.trim() || '未命名卷'
    const msg =
      n > 0
        ? `删除卷「${name}」会同时删除其中 ${n} 章（含正文），此操作不可撤销。`
        : `确定删除卷「${name}」吗？`
    confirmAction('删除卷', msg, () => {
      const ok = deleteVolume(v.id)
      if (!ok) {
        notice('无法删除', '至少需要保留一卷。')
        return
      }
      setExpanded((prev) => {
        if (!(v.id in prev)) return prev
        const next = { ...prev }
        delete next[v.id]
        return next
      })
    })
  }

  function onDeleteChapter(id: string, title: string) {
    confirmAction('删除章节', `确定删除「${title}」？该操作会同时从本地草稿中移除本章。`, () => deleteChapter(id), {
      confirmLabel: '删除',
    })
  }

  const volumeCount = book?.volumes.length ?? 0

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
            onChange={(v) => setChapterNumberStyle(v)}
          />
        </View>
      </View>
      <Text style={styles.styleHint}>只影响之后新建的卷与章节，不改已有章节标题。</Text>

      {book?.volumes.map((v) => {
        const open = !!expanded[v.id]
        const hasCurrent = v.chapters.some((c) => c.id === currentChapterId)
        return (
          <View key={v.id} style={styles.volumeBlock}>
            <View style={styles.volumeHead}>
              <Pressable
                onPress={() => toggleVolume(v.id)}
                hitSlop={8}
                style={styles.volumeToggle}
                accessibilityRole="button"
                accessibilityLabel={`${open ? '收起' : '展开'}卷 ${v.title || '未命名卷'}`}
              >
                <Text style={styles.volumeToggleText}>{open ? '▾' : '▸'}</Text>
              </Pressable>
              <TextInput
                style={styles.volumeTitleInput}
                value={v.title}
                onChangeText={(t) => renameVolume(v.id, t)}
                placeholder="卷名"
                placeholderTextColor="#a69d8e"
              />
              <Btn label="+ 章" small onPress={() => onAddChapter(v.id)} />
              {volumeCount > 1 ? (
                <Pressable
                  onPress={() => onDeleteVolume(v)}
                  hitSlop={8}
                  style={styles.volumeDeleteBtn}
                  accessibilityLabel={`删除卷 ${v.title}`}
                >
                  <Text style={{ color: colors.danger, fontSize: 16, fontWeight: '600' }}>×</Text>
                </Pressable>
              ) : null}
            </View>

            {open ? (
              <>
                {v.chapters.map((c) => {
                  const active = c.id === currentChapterId
                  return (
                    <View key={c.id} style={[styles.chapterRow, active && styles.chapterRowActive]}>
                      <Pressable
                        style={{ flex: 1 }}
                        accessibilityLabel={`章节 ${c.title}`}
                        onPress={() => onPickChapter(c.id)}
                      >
                        <Text style={[styles.chapterRowTitle, active && { color: colors.accent, fontWeight: '700' }]}>
                          {c.title}
                        </Text>
                        <Text style={styles.dim}>{wordCounts[c.id] ?? 0} 字</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => onDeleteChapter(c.id, c.title)}
                        hitSlop={8}
                        style={styles.deleteBtn}
                        accessibilityLabel={`删除章节 ${c.title}`}
                      >
                        <Text style={{ color: colors.danger, fontSize: 16 }}>×</Text>
                      </Pressable>
                    </View>
                  )
                })}
                {v.chapters.length === 0 ? <Text style={styles.dim}>本卷暂无章节，点击「+ 章」新建。</Text> : null}
              </>
            ) : (
              <Pressable onPress={() => toggleVolume(v.id)} style={styles.collapsedMeta} accessibilityLabel={`展开卷内容 ${v.title}`}>
                <Text style={styles.dim}>
                  共 {v.chapters.length} 章{hasCurrent ? ' · 含当前章' : ''}
                </Text>
              </Pressable>
            )}
          </View>
        )
      })}
      {!volumeCount ? <Text style={styles.dim}>还没有卷，点击「+ 新建卷」开始。</Text> : null}
    </View>
  )
}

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
  volumeTitleInput: { flex: 1, minWidth: 0, fontSize: 14, fontWeight: '700', color: colors.text, paddingVertical: 2 },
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
})
