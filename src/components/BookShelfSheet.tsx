/** 书架弹层：切换书籍、新建 / 编辑 / 删除书籍与目标字数。 */
import React, { useEffect, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { countChineseWords, type Book } from '../core'
import { useProject } from '../store'
import { colors, radius, spacing } from '../theme'
import { Btn, EmptyHint, Field } from '../ui'
import { Sheet } from './Sheet'
import { confirmAction, notice } from '../confirm'

function bookWords(book: Book): number {
  return book.volumes.reduce(
    (sum, v) => sum + v.chapters.reduce((n, c) => n + countChineseWords(c.content || ''), 0),
    0
  )
}

function bookChapters(book: Book): number {
  return book.volumes.reduce((n, v) => n + v.chapters.length, 0)
}

export function BookShelfSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const books = useProject((s) => s.books)
  const currentBookId = useProject((s) => s.currentBookId)
  const selectBook = useProject((s) => s.selectBook)
  const addBook = useProject((s) => s.addBook)
  const updateBook = useProject((s) => s.updateBook)
  const deleteBook = useProject((s) => s.deleteBook)

  const [mode, setMode] = useState<'list' | 'create' | 'edit'>('list')
  const [editId, setEditId] = useState('')
  const [title, setTitle] = useState('')
  const [author, setAuthor] = useState('')
  const [target, setTarget] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (visible) {
      setMode('list')
      setEditId('')
      setError('')
    }
  }, [visible])

  function startCreate() {
    setMode('create')
    setEditId('')
    setTitle('')
    setAuthor('')
    setTarget('')
    setError('')
  }

  function startEdit(book: Book) {
    setMode('edit')
    setEditId(book.id)
    setTitle(book.title)
    setAuthor(book.author || '')
    setTarget(book.targetWords ? String(book.targetWords) : '')
    setError('')
  }

  function parseTarget(): number | null | 'invalid' {
    const raw = target.trim()
    if (!raw) return null
    const n = Number(raw)
    if (!Number.isFinite(n) || n <= 0) return 'invalid'
    return Math.floor(n)
  }

  function submit() {
    const t = title.trim()
    if (!t) {
      setError('请填写书名')
      return
    }
    const targetWords = parseTarget()
    if (targetWords === 'invalid') {
      setError('目标字数需为正整数，或留空表示不设目标')
      return
    }
    if (mode === 'create') {
      const book = addBook(t, author, targetWords ?? undefined)
      if (!book) {
        setError('创建失败，请重试')
        return
      }
      onClose()
      return
    }
    updateBook(editId, {
      title: t,
      author,
      targetWords: targetWords ?? 0,
    })
    setMode('list')
    setError('')
  }

  function askDelete(book: Book) {
    if (books.length <= 1) {
      notice('无法删除', '至少需要保留一本书。')
      return
    }
    confirmAction(
      '删除书籍',
      `确定删除《${book.title}》？该书的人物、大纲、时光机与灵感会一并从本机移除，且不可恢复。`,
      () => {
        const ok = deleteBook(book.id)
        if (ok) {
          setMode('list')
          if (book.id !== currentBookId) onClose()
        }
      },
      { confirmLabel: '删除' }
    )
  }

  const editing = books.find((b) => b.id === editId) ?? null

  return (
    <Sheet
      visible={visible}
      title={mode === 'list' ? '书架' : mode === 'create' ? '新建书籍' : '编辑书籍'}
      onClose={onClose}
    >
      {mode === 'list' ? (
        <View>
          <View style={styles.topRow}>
            <Text style={styles.dim}>共 {books.length} 本书 · 点击即可切换</Text>
            <Btn label="+ 新建书籍" small kind="primary" onPress={startCreate} />
          </View>
          {books.map((b) => {
            const words = bookWords(b)
            const target = b.targetWords && b.targetWords > 0 ? b.targetWords : 0
            const pct = target ? Math.min(100, Math.round((words / target) * 100)) : 0
            const active = b.id === currentBookId
            return (
              <View key={b.id} style={[styles.card, active && styles.cardActive]}>
                <Pressable
                  style={{ flex: 1 }}
                  onPress={() => {
                    selectBook(b.id)
                    onClose()
                  }}
                >
                  <View style={styles.titleRow}>
                    <Text style={[styles.bookTitle, active && { color: colors.accent }]} numberOfLines={1}>
                      {b.title || '未命名作品'}
                    </Text>
                    {active ? <Text style={styles.currentBadge}>当前</Text> : null}
                  </View>
                  <Text style={styles.meta}>
                    {b.author || '未署名'} · {b.volumes.length} 卷 · {bookChapters(b)} 章 · {words} 字
                  </Text>
                  {target ? (
                    <>
                      <View style={styles.track}>
                        <View style={[styles.fill, { width: `${pct}%` as `${number}%` }]} />
                      </View>
                      <Text style={styles.meta}>
                        目标 {target} 字 · 已写 {pct}%
                      </Text>
                    </>
                  ) : null}
                </Pressable>
                <Btn label="编辑" small onPress={() => startEdit(b)} style={{ marginLeft: 8 }} />
              </View>
            )
          })}
          {!books.length ? <EmptyHint>书架空空如也，点击右上角新建一本书。</EmptyHint> : null}
        </View>
      ) : (
        <View>
          <Field label="书名" value={title} onChangeText={setTitle} placeholder="例如：我的新书" />
          <Field label="作者" value={author} onChangeText={setAuthor} placeholder="笔名（可选）" />
          <Field
            label="目标字数（可选）"
            value={target}
            onChangeText={setTarget}
            placeholder="例如：1000000"
            keyboardType="number-pad"
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <View style={styles.actions}>
            <Btn label={mode === 'edit' ? '返回' : '取消'} onPress={() => setMode('list')} style={{ marginRight: 8 }} />
            <Btn label={mode === 'create' ? '创建并开始写作' : '保存修改'} kind="primary" onPress={submit} />
          </View>
          {mode === 'edit' && editing ? (
            <Btn
              label="删除这本书"
              kind="danger"
              onPress={() => askDelete(editing)}
              style={{ marginTop: 12 }}
            />
          ) : null}
          <Text style={styles.note}>
            {mode === 'create'
              ? '新书会创建第一卷与第一章，并自动切换过去；人物、大纲、灵感与时光机按书隔离。'
              : '删除书籍会同时移除该书在本机的人物、大纲、灵感与时光机。'}
          </Text>
        </View>
      )}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  dim: { fontSize: 12, color: colors.textDim },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 12,
    marginBottom: 10,
  },
  cardActive: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  titleRow: { flexDirection: 'row', alignItems: 'center' },
  bookTitle: { fontSize: 15, fontWeight: '700', color: colors.text, maxWidth: '78%' },
  currentBadge: {
    fontSize: 10,
    color: colors.accent,
    borderWidth: 1,
    borderColor: colors.accent,
    borderRadius: radius.pill,
    paddingHorizontal: 6,
    paddingVertical: 1,
    marginLeft: 6,
    overflow: 'hidden',
  },
  meta: { fontSize: 11.5, color: colors.textDim, marginTop: 3 },
  track: {
    height: 5,
    backgroundColor: colors.panel2,
    borderRadius: radius.pill,
    overflow: 'hidden',
    marginTop: 7,
  },
  fill: { height: 5, backgroundColor: colors.accent, borderRadius: radius.pill },
  error: { fontSize: 12, color: colors.danger, marginBottom: 6 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 6 },
  note: { fontSize: 11.5, color: colors.textDim, lineHeight: 18, marginTop: 14 },
})
