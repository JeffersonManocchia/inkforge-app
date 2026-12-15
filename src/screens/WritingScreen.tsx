/** 码字页：目录、编辑、排版预设、一键排版、查找替换、字数与自动保存状态。 */
import React, { useEffect, useMemo, useState } from 'react'
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { countChineseWords, type Volume } from '../core'
import { selectCurrentBook, selectCurrentChapter, useProject } from '../store'
import { colors, radius, spacing } from '../theme'
import { Btn, Chip, Field, SectionTitle } from '../ui'
import { Sheet } from '../components/Sheet'

function fmtTime(ts: number) {
  return new Date(ts).toLocaleTimeString('zh-CN', { hour12: false })
}

export function WritingScreen() {
  const books = useProject((s) => s.books)
  const currentBookId = useProject((s) => s.currentBookId)
  const currentChapterId = useProject((s) => s.currentChapterId)
  const presetId = useProject((s) => s.presetId)
  const presets = useProject((s) => s.presets)
  const saveState = useProject((s) => s.saveState)
  const savedAt = useProject((s) => s.savedAt)
  const updateContent = useProject((s) => s.updateContent)
  const setPresetId = useProject((s) => s.setPresetId)
  const formatCurrent = useProject((s) => s.formatCurrent)
  const addVolume = useProject((s) => s.addVolume)
  const renameVolume = useProject((s) => s.renameVolume)
  const addChapter = useProject((s) => s.addChapter)
  const renameChapter = useProject((s) => s.renameChapter)
  const deleteChapter = useProject((s) => s.deleteChapter)

  const book = useMemo(() => selectCurrentBook({ books, currentBookId }), [books, currentBookId])
  const chapter = useMemo(
    () => selectCurrentChapter({ books, currentBookId, currentChapterId }),
    [books, currentBookId, currentChapterId]
  )
  const preset = presets.find((p) => p.id === presetId) ?? presets[0]

  const [catalogOpen, setCatalogOpen] = useState(false)
  const [findOpen, setFindOpen] = useState(false)
  const [findText, setFindText] = useState('')
  const [replaceText, setReplaceText] = useState('')
  const [chapterBase, setChapterBase] = useState(0)

  const chapterWords = countChineseWords(chapter?.content ?? '')
  const totalWords = useMemo(() => {
    if (!book) return 0
    return book.volumes.reduce(
      (sum, v) => sum + v.chapters.reduce((n, c) => n + countChineseWords(c.content), 0),
      0
    )
  }, [book])

  useEffect(() => {
    setChapterBase(countChineseWords(chapter?.content ?? ''))
    // 仅切换章节时重置本次字数基线
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentChapterId])

  const matchCount = findText && chapter ? chapter.content.split(findText).length - 1 : 0

  function doReplaceAll() {
    if (!chapter || !findText) return
    updateContent(chapter.content.split(findText).join(replaceText))
    setFindOpen(false)
  }

  function onDeleteChapter(id: string, title: string) {
    Alert.alert('删除章节', `确定删除「${title}」？该操作会同时从本地草稿中移除本章。`, [
      { text: '取消', style: 'cancel' },
      { text: '删除', style: 'destructive', onPress: () => deleteChapter(id) },
    ])
  }

  const saveText =
    saveState === 'saving'
      ? '自动保存中…'
      : saveState === 'error'
        ? '自动保存失败'
        : saveState === 'saved' && savedAt > 0
          ? `已保存 ${fmtTime(savedAt)}`
          : saveState === 'saved'
            ? '草稿已载入'
            : '自动保存就绪'

  const fontSize = Math.max(15, Math.round((preset?.fontSize ?? 24) * 0.72))
  const lineHeight = Math.round(fontSize * (preset?.lineSpacing ?? 1.5))

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.bookTitle} numberOfLines={1}>
            {book?.title ?? '未命名作品'}
          </Text>
          <Text style={styles.bookMeta}>
            {book?.volumes.length ?? 0} 卷 · {totalWords} 字
          </Text>
        </View>
        <Btn label="目录" small onPress={() => setCatalogOpen(true)} style={{ marginRight: 6 }} />
        <Btn label="查找替换" small onPress={() => setFindOpen(true)} />
      </View>

      <View style={styles.chapterBar}>
        <TextInput
          style={styles.chapterTitleInput}
          value={chapter?.title ?? ''}
          onChangeText={(t) => chapter && renameChapter(chapter.id, t)}
          placeholder="章节标题"
          placeholderTextColor="#a69d8e"
        />
        <Text style={styles.chapterWords}>{chapterWords} 字</Text>
      </View>

      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={styles.toolbar}>
          {presets.map((p) => (
            <Chip key={p.id} label={p.name} active={p.id === presetId} onPress={() => setPresetId(p.id)} />
          ))}
          <Btn label="一键排版" small kind="primary" onPress={() => formatCurrent()} style={{ marginLeft: 2 }} />
        </ScrollView>
      </View>

      <TextInput
        style={[
          styles.editor,
          {
            fontSize,
            lineHeight,
            fontWeight: preset?.alignment === 'center' ? '400' : '400',
          },
        ]}
        multiline
        value={chapter?.content ?? ''}
        onChangeText={updateContent}
        placeholder="在这里开始码字……"
        placeholderTextColor="#b3aa9b"
        textAlignVertical="top"
        textAlign={preset?.alignment === 'center' ? 'center' : 'left'}
        scrollEnabled
        autoCorrect={false}
        autoCapitalize="none"
      />

      <View style={styles.footer}>
        <Text style={styles.footerText}>
          本章 {chapterWords} · 本次 {Math.max(0, chapterWords - chapterBase)} · 全书 {totalWords} 字
        </Text>
        <Text style={[styles.footerText, saveState === 'error' && { color: colors.danger }]}>{saveText}</Text>
      </View>

      {/* 目录抽屉 */}
      <Sheet visible={catalogOpen} title="目录" onClose={() => setCatalogOpen(false)}>
        <View style={styles.rowBetween}>
          <Text style={styles.dim}>共 {book?.volumes.length ?? 0} 卷</Text>
          <Btn label="+ 新建卷" small kind="primary" onPress={() => addVolume()} />
        </View>
        {book?.volumes.map((v: Volume) => (
          <View key={v.id} style={styles.volumeBlock}>
            <View style={styles.volumeHead}>
              <TextInput
                style={styles.volumeTitleInput}
                value={v.title}
                onChangeText={(t) => renameVolume(v.id, t)}
                placeholder="卷名"
                placeholderTextColor="#a69d8e"
              />
              <Btn
                label="+ 章"
                small
                onPress={() => {
                  addChapter(v.id)
                }}
              />
            </View>
            {v.chapters.map((c) => {
              const active = c.id === currentChapterId
              return (
                <View key={c.id} style={[styles.chapterRow, active && styles.chapterRowActive]}>
                  <Pressable
                    style={{ flex: 1 }}
                    onPress={() => {
                      useProject.setState({ currentChapterId: c.id })
                      useProject.getState().persist()
                      setCatalogOpen(false)
                    }}
                  >
                    <Text style={[styles.chapterRowTitle, active && { color: colors.accent, fontWeight: '700' }]}>
                      {c.title}
                    </Text>
                    <Text style={styles.dim}>{countChineseWords(c.content)} 字</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => onDeleteChapter(c.id, c.title)}
                    hitSlop={8}
                    style={styles.deleteBtn}
                  >
                    <Text style={{ color: colors.danger, fontSize: 16 }}>×</Text>
                  </Pressable>
                </View>
              )
            })}
            {v.chapters.length === 0 ? <Text style={styles.dim}>本卷暂无章节，点击「+ 章」新建。</Text> : null}
          </View>
        ))}
        {!book?.volumes.length ? <Text style={styles.dim}>还没有卷，点击「+ 新建卷」开始。</Text> : null}
      </Sheet>

      {/* 查找替换抽屉 */}
      <Sheet visible={findOpen} title="查找替换（本章）" onClose={() => setFindOpen(false)}>
        <Field label="查找" value={findText} onChangeText={setFindText} placeholder="要查找的文字" />
        <Field label="替换为" value={replaceText} onChangeText={setReplaceText} placeholder="替换后的文字" />
        <Text style={styles.dim}>{findText ? `匹配 ${matchCount} 处` : '输入查找内容后显示匹配数'}</Text>
        <View style={styles.rowEnd}>
          <Btn label="取消" onPress={() => setFindOpen(false)} style={{ marginRight: 8 }} />
          <Btn label="全部替换" kind="primary" onPress={doReplaceAll} disabled={!findText} />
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
  bookTitle: { fontSize: 18, fontWeight: '700', color: colors.text },
  bookMeta: { fontSize: 11, color: colors.textDim, marginTop: 2 },
  chapterBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: 6,
  },
  chapterTitleInput: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
    paddingVertical: 4,
    paddingHorizontal: 0,
  },
  chapterWords: { fontSize: 12, color: colors.textDim },
  toolbar: { paddingHorizontal: spacing.lg, paddingVertical: 4, alignItems: 'center' },
  editor: {
    flex: 1,
    marginHorizontal: spacing.md,
    marginTop: 6,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
    backgroundColor: colors.panel,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.text,
    fontFamily: Platform.select({ ios: 'Songti SC', android: 'serif', default: undefined }),
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: 7,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.panel,
  },
  footerText: { fontSize: 11, color: colors.textDim },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  rowEnd: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 10 },
  dim: { fontSize: 12, color: colors.textDim },
  volumeBlock: {
    backgroundColor: colors.panel,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 10,
    marginBottom: 10,
  },
  volumeHead: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  volumeTitleInput: { flex: 1, fontSize: 14, fontWeight: '700', color: colors.text, paddingVertical: 2 },
  chapterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 7,
    paddingHorizontal: 8,
    borderRadius: radius.sm,
    marginTop: 4,
    backgroundColor: colors.bg,
  },
  chapterRowActive: { backgroundColor: colors.accentSoft },
  chapterRowTitle: { fontSize: 13, color: colors.text },
  deleteBtn: { paddingHorizontal: 8, paddingVertical: 2 },
  sectionTitle: { fontSize: 14, fontWeight: '700', color: colors.text },
})
