/** 码字页：目录、编辑、排版预设、一键排版、查找替换、字数与自动保存状态。 */
import React, { useEffect, useMemo, useState } from 'react'
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { countChineseWords, type ChapterVersion, type Volume } from '../core'
import { selectCurrentBook, selectCurrentChapter, useProject } from '../store'
import { colors, radius, spacing } from '../theme'
import { Btn, Chip, EmptyHint, Field, SectionTitle } from '../ui'
import { Sheet } from '../components/Sheet'
import { BookShelfSheet } from '../components/BookShelfSheet'
import { confirmAction, notice } from '../confirm'

function fmtTime(ts: number) {
  return new Date(ts).toLocaleTimeString('zh-CN', { hour12: false })
}

function fmtDateTime(ts: number) {
  const d = new Date(ts)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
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
  const selectChapter = useProject((s) => s.selectChapter)
  const history = useProject((s) => s.history)
  const pushVersion = useProject((s) => s.pushVersion)
  const restoreVersion = useProject((s) => s.restoreVersion)
  const deleteVersion = useProject((s) => s.deleteVersion)

  const book = useMemo(() => selectCurrentBook({ books, currentBookId }), [books, currentBookId])
  const chapter = useMemo(
    () => selectCurrentChapter({ books, currentBookId, currentChapterId }),
    [books, currentBookId, currentChapterId]
  )
  const preset = presets.find((p) => p.id === presetId) ?? presets[0]

  const [catalogOpen, setCatalogOpen] = useState(false)
  const [shelfOpen, setShelfOpen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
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

  const versions = useMemo(
    () =>
      history
        .filter((h) => h.chapterId === chapter?.id)
        .slice()
        .reverse(),
    [history, chapter?.id]
  )

  function doReplaceAll() {
    if (!chapter || !findText) return
    if (matchCount === 0) {
      notice('未找到匹配内容', `本章没有找到「${findText}」。`)
      return
    }
    pushVersion(chapter.id, '替换前快照')
    updateContent(chapter.content.split(findText).join(replaceText))
    setFindOpen(false)
  }

  function saveSnapshot() {
    if (!chapter) return
    const v = pushVersion(chapter.id, '手动快照')
    if (v) notice('已保存快照', `已保存当前版本（${v.words} 字）。`)
    else notice('未保存', '当前正文为空，或与最近一个历史版本内容相同。')
  }

  function askRestore(v: ChapterVersion) {
    confirmAction(
      '恢复历史版本',
      `将把当前正文替换为 ${fmtDateTime(v.createdAt)} 的「${v.label}」（${v.words} 字）。当前正文会先自动保存为「恢复前快照」。`,
      () => {
        if (restoreVersion(v.id)) setHistoryOpen(false)
      },
      { confirmLabel: '恢复', destructive: false }
    )
  }

  function askDeleteVersion(v: ChapterVersion) {
    confirmAction(
      '删除历史版本',
      `确定删除 ${fmtDateTime(v.createdAt)} 的「${v.label}」？删除后不可恢复。`,
      () => deleteVersion(v.id),
      { confirmLabel: '删除' }
    )
  }

  function onDeleteChapter(id: string, title: string) {
    confirmAction('删除章节', `确定删除「${title}」？该操作会同时从本地草稿中移除本章。`, () => deleteChapter(id), {
      confirmLabel: '删除',
    })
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
        <Pressable style={{ flex: 1, marginRight: 6 }} onPress={() => setShelfOpen(true)} accessibilityLabel="切换书籍">
          <Text style={styles.bookTitle} numberOfLines={1}>
            {book?.title ?? '未命名作品'} <Text style={styles.bookCaret}>▾</Text>
          </Text>
          <Text style={styles.bookMeta} numberOfLines={1}>
            {book?.volumes.length ?? 0} 卷 · {totalWords} 字
            {book?.targetWords && book.targetWords > 0
              ? ` · 目标 ${book.targetWords} 字（${Math.min(100, Math.round((totalWords / book.targetWords) * 100))}%）`
              : ''}
          </Text>
        </Pressable>
        <Btn label="目录" small onPress={() => setCatalogOpen(true)} style={{ marginRight: 6 }} />
        <Btn label="查找" small onPress={() => setFindOpen(true)} />
      </View>

      <View style={styles.chapterBar}>
        <TextInput
          style={styles.chapterTitleInput}
          value={chapter?.title ?? ''}
          onChangeText={(t) => chapter && renameChapter(chapter.id, t)}
          placeholder="章节标题"
          placeholderTextColor="#a69d8e"
        />
        <Pressable onPress={() => setHistoryOpen(true)} hitSlop={8} style={styles.historyBtn}>
          <Text style={styles.historyBtnText}>历史{versions.length ? ` ${versions.length}` : ''}</Text>
        </Pressable>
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
                      selectChapter(c.id)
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

      <BookShelfSheet visible={shelfOpen} onClose={() => setShelfOpen(false)} />

      {/* 时光机（本章历史版本） */}
      <Sheet visible={historyOpen} title="时光机（本章）" onClose={() => setHistoryOpen(false)}>
        <View style={styles.rowBetween}>
          <Text style={styles.dim}>共 {versions.length} 个历史版本</Text>
          <Btn label="+ 保存当前版本" small kind="primary" onPress={saveSnapshot} />
        </View>
        <Text style={styles.historyHint}>
          一键排版、全部替换与恢复历史版本前都会自动保存快照；每章最多保留 50 个版本。
        </Text>
        {versions.map((v) => (
          <View key={v.id} style={styles.versionCard}>
            <View style={styles.versionHead}>
              <Text style={styles.versionLabel}>{v.label}</Text>
              <Text style={styles.dim}>{fmtDateTime(v.createdAt)}</Text>
            </View>
            <Text style={styles.versionPreview} numberOfLines={2}>
              {v.content.replace(/\s+/g, ' ').slice(0, 90) || '（空）'}
            </Text>
            <View style={styles.versionFoot}>
              <Text style={styles.dim}>{v.words} 字</Text>
              <View style={{ flexDirection: 'row' }}>
                <Btn label="删除" small onPress={() => askDeleteVersion(v)} style={{ marginRight: 6 }} />
                <Btn label="恢复此版本" small kind="primary" onPress={() => askRestore(v)} />
              </View>
            </View>
          </View>
        ))}
        {!versions.length ? (
          <EmptyHint>本章还没有历史版本。可以点「保存当前版本」，或先做一次排版 / 替换。</EmptyHint>
        ) : null}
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
  bookCaret: { fontSize: 12, color: colors.textDim, fontWeight: '400' },
  bookMeta: { fontSize: 11, color: colors.textDim, marginTop: 2 },
  historyBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    backgroundColor: colors.panel,
    marginRight: 8,
  },
  historyBtnText: { fontSize: 11.5, color: colors.accent, fontWeight: '600' },
  historyHint: { fontSize: 11.5, color: colors.textDim, lineHeight: 18, marginBottom: 10 },
  versionCard: {
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 10,
    marginBottom: 10,
  },
  versionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  versionLabel: { fontSize: 13, fontWeight: '700', color: colors.text },
  versionPreview: { fontSize: 12.5, color: colors.text, lineHeight: 19, marginTop: 6 },
  versionFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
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
