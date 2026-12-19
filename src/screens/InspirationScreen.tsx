/** 灵感随笔页：按书隔离的碎片记录，支持标签筛选、置顶、编辑与删除。 */
import React, { useEffect, useMemo, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import type { InspirationNote } from '../core'
import { useProject } from '../store'
import { colors, radius, spacing } from '../theme'
import { Btn, Chip, EmptyHint, Field } from '../ui'
import { Sheet } from '../components/Sheet'
import { confirmAction } from '../confirm'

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

export function InspirationScreen() {
  const books = useProject((s) => s.books)
  const currentBookId = useProject((s) => s.currentBookId)
  const inspirations = useProject((s) => s.inspirations)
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

  const book = books.find((b) => b.id === currentBookId) ?? null
  const mine = useMemo(
    () => inspirations.filter((n) => n.bookId === currentBookId),
    [inspirations, currentBookId]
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

  useEffect(() => {
    setTagFilter('')
  }, [currentBookId])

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

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.headTitle}>灵感随笔</Text>
          <Text style={styles.headMeta} numberOfLines={1}>
            《{book?.title ?? '未命名作品'}》 · {mine.length} 条
          </Text>
        </View>
        <Btn label="+ 新建" small kind="primary" onPress={openNew} />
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

      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
        {visible.map((n) => (
          <Pressable
            key={n.id}
            style={[styles.card, n.pinned && styles.cardPinned]}
            onPress={() => openEdit(n)}
          >
            <View style={styles.cardHead}>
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
        ))}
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
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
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
})
