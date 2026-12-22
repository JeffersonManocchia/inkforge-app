/** 码字页：目录、编辑、排版预设、一键排版、查找替换、字数与自动保存状态。 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AppState,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type LayoutChangeEvent,
  type ScrollViewInstance,
  type TextInputInstance,
} from 'react-native'
import {
  BUILTIN_SENSITIVE_WORDS,
  StatsTracker,
  countChineseWords,
  scanSensitive,
  type ChapterVersion,
} from '../core'
import { selectCurrentBook, selectCurrentChapter, useProject } from '../store'
import { colors, radius, spacing } from '../theme'
import { Btn, Chip, EmptyHint, Field, SectionTitle } from '../ui'
import { Sheet } from '../components/Sheet'
import { SideDrawer } from '../components/SideDrawer'
import { CatalogPanel } from '../components/CatalogPanel'
import { BookShelfSheet } from '../components/BookShelfSheet'
import { ChecksSheet } from '../components/ChecksSheet'
import { FeeSheet } from '../components/FeeSheet'
import { StatsSheet } from '../components/StatsSheet'
import { LockBar, LockSheet } from '../components/LockSheet'
import { PolishSheet } from '../components/PolishSheet'
import { ContinueSheet } from '../components/ContinueSheet'
import { useLock } from '../lock'
import { isAiConfigured, useAi } from '../ai'
import type { AiContinueTarget, AiPolishTarget } from '../aiWriting'
import { buildProofItems, collectCharacterNames } from '../review'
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
  const addSession = useProject((s) => s.addSession)
  const renameChapter = useProject((s) => s.renameChapter)
  const deleteChapter = useProject((s) => s.deleteChapter)
  const selectChapter = useProject((s) => s.selectChapter)
  const history = useProject((s) => s.history)
  const pushVersion = useProject((s) => s.pushVersion)
  const restoreVersion = useProject((s) => s.restoreVersion)
  const deleteVersion = useProject((s) => s.deleteVersion)
  const allCharacters = useProject((s) => s.characters)
  const sensitiveWords = useProject((s) => s.sensitiveWords)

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
  const [checksOpen, setChecksOpen] = useState(false)
  const [feeOpen, setFeeOpen] = useState(false)
  const [statsOpen, setStatsOpen] = useState(false)
  const [lockOpen, setLockOpen] = useState(false)
  const [polishOpen, setPolishOpen] = useState(false)
  const [polishTarget, setPolishTarget] = useState<AiPolishTarget | null>(null)
  const [continueOpen, setContinueOpen] = useState(false)
  const [continueTarget, setContinueTarget] = useState<AiContinueTarget | null>(null)
  const lockActive = useLock((s) => s.active)
  const handlePickFromCatalog = useCallback(
    (id: string) => {
      selectChapter(id)
      setCatalogOpen(false)
    },
    [selectChapter]
  )
  const [findText, setFindText] = useState('')
  const [replaceText, setReplaceText] = useState('')
  const [chapterBase, setChapterBase] = useState(0)

  // 编辑态：false 时输入框只读，滑动交给外层 ScrollView（不拦手势、不误触聚焦）；点击正文才进入编辑并拉起键盘
  const [editing, setEditing] = useState(false)
  const editingRef = useRef(false)
  const editorInputRef = useRef<TextInputInstance>(null)
  const editorScrollRef = useRef<ScrollViewInstance>(null)
  const focusTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const caretTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [editorViewport, setEditorViewport] = useState({ w: 0, h: 0 })
  const [editorContentH, setEditorContentH] = useState(0)
  const [kbHeight, setKbHeight] = useState(0)
  const kbHeightRef = useRef(0)
  kbHeightRef.current = kbHeight
  // 键盘收起时正文可视区高度基准：用于区分系统已压缩窗口（adjustResize）与键盘覆盖窗口（覆盖式），只计算真正被键盘遮住的高度
  const baseBoxHRef = useRef(0)
  const scrollYRef = useRef(0)
  const selectionRef = useRef({ start: 0, end: 0 })
  // 最近一次非折叠选区的时间：点击工具栏会让输入框失焦（Web 端会先于按钮触发 onBlur），短时间内的选区仍视为有效
  const selectionAtRef = useRef(0)
  const pressStartRef = useRef({ x: 0, y: 0 })
  const pressOriginRef = useRef<{ x: number; y: number } | null>(null)
  const tapPendingRef = useRef<{ x: number; y: number } | null>(null)
  const overlayRef = useRef<React.ComponentRef<typeof Pressable>>(null)
  // 进入编辑时用受控 selection 把光标放到点击位置附近（Fabric 下比 setNativeProps 可靠），生效后立即交还原生控制
  const [selOverride, setSelOverrideState] = useState<{ start: number; end: number } | null>(null)
  const selOverrideRef = useRef<{ start: number; end: number } | null>(null)
  const selTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // 原生端点击进入编辑时希望落下的光标位置：聚焦后再用 TextInput 实例的 setSelection 写一次，避免系统沿用上次光标（底部）
  const targetSelRef = useRef<{ index: number; at: number } | null>(null)
  const selApplyTimers = useRef<Array<ReturnType<typeof setTimeout>>>([])

  function clearTargetSel() {
    targetSelRef.current = null
    selApplyTimers.current.forEach((t) => clearTimeout(t))
    selApplyTimers.current = []
  }

  // 码字统计：每次连续编辑（从首次输入到退出编辑 / 失焦 / 切章 / 切后台）记一条 WritingSession；
  // 有效时长按相邻输入间隔 ≤3 秒累计（复用核心 StatsTracker），停顿不计入。
  const sessionRef = useRef<{ bookId: string; chapterId: string; tracker: StatsTracker } | null>(null)
  function flushSession() {
    const cur = sessionRef.current
    if (!cur) return
    sessionRef.current = null
    const sess = cur.tracker.toSession(cur.bookId, cur.chapterId, Date.now())
    if (sess.charsAdded > 0 || sess.charsDeleted > 0 || sess.activeMs > 0) addSession(sess)
  }
  const flushSessionRef = useRef(flushSession)
  flushSessionRef.current = flushSession

  function applyNativeSelection() {
    const target = targetSelRef.current
    if (!target || !editingRef.current || Platform.OS === 'web') return
    const len = chapter?.content?.length ?? 0
    const pos = Math.max(0, Math.min(len, target.index))
    try {
      editorInputRef.current?.setSelection(pos, pos)
    } catch {
      // 少数环境实例不支持时退回受控 selection
    }
  }

  // 聚焦后立即写入光标位置，并在键盘/焦点稳定前补写两次（聚焦/弹出键盘可能重置选区）
  function applyNativeSelectionWithRetry() {
    applyNativeSelection()
    selApplyTimers.current.forEach((t) => clearTimeout(t))
    selApplyTimers.current = [
      setTimeout(() => {
        if (Date.now() - (targetSelRef.current?.at ?? 0) < 1600) applyNativeSelection()
      }, 90),
      setTimeout(() => {
        if (Date.now() - (targetSelRef.current?.at ?? 0) < 1600) applyNativeSelection()
      }, 240),
    ]
  }

  function setSelOverride(v: { start: number; end: number } | null) {
    selOverrideRef.current = v
    setSelOverrideState(v)
  }

  function clearSelOverride() {
    if (selTimer.current) {
      clearTimeout(selTimer.current)
      selTimer.current = null
    }
    if (selOverrideRef.current) setSelOverride(null)
  }

  const chapterWords = countChineseWords(chapter?.content ?? '')
  const totalWords = useMemo(() => {
    if (!book) return 0
    return book.volumes.reduce(
      (sum, v) => sum + v.chapters.reduce((n, c) => n + countChineseWords(c.content), 0),
      0
    )
  }, [book])

  // 检查入口计数：仅在非编辑态扫描（打字过程中不重算，退出编辑 / 改字 / 切章后再更新），避免长章节击键卡顿
  const [scanText, setScanText] = useState('')
  useEffect(() => {
    if (editing) return
    setScanText(chapter?.content ?? '')
  }, [chapter?.content, editing])
  const characterNames = useMemo(() => collectCharacterNames(allCharacters, currentBookId), [allCharacters, currentBookId])
  const proofCount = useMemo(
    () => buildProofItems(scanText, characterNames).length,
    [scanText, characterNames]
  )
  const sensitiveHitCount = useMemo(() => {
    const words = Array.from(new Set([...BUILTIN_SENSITIVE_WORDS, ...sensitiveWords]))
    return scanSensitive(scanText, words).total
  }, [scanText, sensitiveWords])
  const checkCount = proofCount + sensitiveHitCount

  useEffect(() => {
    flushSessionRef.current()
    setChapterBase(countChineseWords(chapter?.content ?? ''))
    // 切换章节：退出编辑态、收起键盘、回到正文顶部
    if (editingRef.current) {
      editingRef.current = false
      setEditing(false)
    }
    if (focusTimer.current) {
      clearTimeout(focusTimer.current)
      focusTimer.current = null
    }
    if (caretTimer.current) {
      clearTimeout(caretTimer.current)
      caretTimer.current = null
    }
    clearTargetSel()
    clearSelOverride()
    clearSelScroll()
    setEditorContentH(0)
    scrollYRef.current = 0
    selectionRef.current = { start: 0, end: 0 }
    editorInputRef.current?.blur()
    editorScrollRef.current?.scrollTo({ y: 0, animated: false })
    // 仅切换章节时重置本次字数基线
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentChapterId])

  // 记录键盘高度，并在键盘弹出 / 收起时更新
  useEffect(() => {
    const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow'
    const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide'
    const s1 = Keyboard.addListener(showEvt, (e) => {
      const h = Math.round(e?.endCoordinates?.height ?? 0)
      kbHeightRef.current = h
      setKbHeight(h)
      if (editingRef.current) scheduleEnsureCaret(true, 320)
    })
    const s2 = Keyboard.addListener(hideEvt, () => {
      kbHeightRef.current = 0
      setKbHeight(0)
    })
    return () => {
      s1.remove()
      s2.remove()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 键盘弹出或正文可视区被键盘压缩后，把光标所在行滚到键盘上方
  useEffect(() => {
    if (!editing || kbHeight <= 0) return
    const t1 = setTimeout(() => ensureCaretRef.current?.(true), 80)
    const t2 = setTimeout(() => ensureCaretRef.current?.(true), 380)
    return () => {
      clearTimeout(t1)
      clearTimeout(t2)
    }
  }, [editing, kbHeight, editorViewport.h])

  // 键盘收起（返回键 / 拖动收起 / 其他输入框切换）时退出编辑态，避免半编辑态下拖动又移动光标
  useEffect(() => {
    const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide'
    const sub = Keyboard.addListener(hideEvt, () => {
      if (!editingRef.current) return
      editingRef.current = false
      setEditing(false)
      flushSessionRef.current()
      if (focusTimer.current) {
        clearTimeout(focusTimer.current)
        focusTimer.current = null
      }
      clearSelOverride()
      editorInputRef.current?.blur()
    })
    return () => sub.remove()
  }, [])

  // 切到后台 / 切走应用时把当前写作会话落盘并立即保存，避免有效时长与新增字数丢失
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'background' || st === 'inactive') {
        flushSessionRef.current()
        void useProject.getState().flush()
      }
    })
    return () => sub.remove()
  }, [])

  useEffect(
    () => () => {
      flushSessionRef.current()
      if (focusTimer.current) clearTimeout(focusTimer.current)
      if (caretTimer.current) clearTimeout(caretTimer.current)
      if (selTimer.current) clearTimeout(selTimer.current)
      clearSelScroll()
      selApplyTimers.current.forEach((t) => clearTimeout(t))
    },
    []
  )

  const matchCount = findText && chapter ? chapter.content.split(findText).length - 1 : 0

  const versions = useMemo(
    () =>
      history
        .filter((h) => h.chapterId === chapter?.id)
        .slice()
        .reverse(),
    [history, chapter?.id]
  )

  const onEditorContentSize = useCallback<NonNullable<React.ComponentProps<typeof TextInput>['onContentSizeChange']>>((e) => {
    const h = Math.ceil(e.nativeEvent.contentSize?.height ?? 0)
    if (h > 0) setEditorContentH((v) => (v === h ? v : h))
  }, [])

  function onEditorLayout(e: LayoutChangeEvent) {
    const w = Math.round(e.nativeEvent.layout.width)
    const h = Math.round(e.nativeEvent.layout.height)
    if (kbHeightRef.current === 0 && h > 0) baseBoxHRef.current = h
    setEditorViewport((v) => (v.w === w && v.h === h ? v : { w, h }))
  }

  function enterEdit(index?: number | null) {
    if (!chapter) return
    if (focusTimer.current) clearTimeout(focusTimer.current)
    editingRef.current = true
    setEditing(true)
    if (index != null) {
      selectionRef.current = { start: index, end: index }
      if (Platform.OS === 'web') {
        // Web 端用受控 selection 落光标，首次 selectionChange 或 600ms 后交回控制
        targetSelRef.current = null
        setSelOverride({ start: index, end: index })
        if (selTimer.current) clearTimeout(selTimer.current)
        selTimer.current = setTimeout(() => {
          selTimer.current = null
          if (selOverrideRef.current) {
            selOverrideRef.current = null
            setSelOverrideState(null)
          }
        }, 600)
      } else {
        // 原生端记录目标位置，聚焦后由 TextInput.setSelection 写入（不锁受控 selection，避免影响后续输入与手动移动光标）
        targetSelRef.current = { index, at: Date.now() }
        clearSelOverride()
      }
    } else {
      clearTargetSel()
    }
    // 先切到可编辑状态再聚焦（Android 需要等 editable 生效后才会弹出键盘）
    focusTimer.current = setTimeout(
      () => {
        if (!editingRef.current) return
        editorInputRef.current?.focus()
        if (Platform.OS === 'web') return
        if (index != null) applyNativeSelectionWithRetry()
        // 首次 focus 偶发未生效时补一次（已聚焦时 focus 为空操作，不会改动光标）
        focusTimer.current = setTimeout(() => {
          if (!editingRef.current) return
          editorInputRef.current?.focus()
          if (index != null) applyNativeSelection()
        }, 180)
      },
      Platform.OS === 'web' ? 0 : 60
    )
  }

  function finishEdit() {
    flushSessionRef.current()
    if (focusTimer.current) {
      clearTimeout(focusTimer.current)
      focusTimer.current = null
    }
    clearTargetSel()
    clearSelOverride()
    clearSelScroll()
    editingRef.current = false
    setEditing(false)
    editorInputRef.current?.blur()
    Keyboard.dismiss()
  }

  function openStats() {
    if (editingRef.current) finishEdit()
    setStatsOpen(true)
  }

  /** AI 功能入口前置检查：未配置时弹出统一 AI 配置弹层（全局唯一实例）。 */
  function ensureAiReady(): boolean {
    if (isAiConfigured(useAi.getState().config)) return true
    notice('AI 尚未配置', '请先填写并保存 AI 配置（Base URL / 模型 / API Key）后再使用 AI 功能；也可从底部「设置」进入。')
    useAi.getState().openSheet()
    return false
  }

  /** 续写参考信息：本章关联小说节点的细纲 / 重要内容摘要 + 人物名单（仅作方向与称呼参考）。 */
  function buildContinueHints(chapterId: string): { nodeHint: string; characterHint: string } {
    const st = useProject.getState()
    const nodes = st.storyNodes.filter((n) => (n.chapterIds ?? []).includes(chapterId)).slice(0, 3)
    const nodeLines = nodes.map((n) => {
      const parts = [`节点「${n.title}」`]
      const summary = (n.summary ?? '').trim()
      if (summary) parts.push(`细纲：${summary.slice(0, 260)}`)
      const kps = (n.keyPoints ?? []).map((k) => k.text.trim()).filter(Boolean).slice(0, 8)
      if (kps.length) parts.push(`重要内容：${kps.join('、')}`)
      return parts.join('；')
    })
    const nodeHint = nodeLines.join('\n').slice(0, 800)
    const characterHint = st.characters
      .filter((c) => c.bookId === st.currentBookId)
      .slice(0, 12)
      .map((c) => `${c.name}${c.role ? `（${c.role}）` : ''}`)
      .join('、')
      .slice(0, 400)
    return { nodeHint, characterHint }
  }

  function openPolish() {
    const c = chapter
    if (!c) return
    const content = c.content ?? ''
    if (!content.trim()) {
      notice('无法润色', '当前章节还没有正文。')
      return
    }
    if (!ensureAiReady()) return
    // 仅编辑态下存在可见选区（若刚因点击工具栏失焦，短时间内仍按选区润色，弹层内可切换为整章）
    const sel = selectionRef.current
    const canSel =
      sel.end > sel.start && sel.end <= content.length && (editingRef.current || Date.now() - selectionAtRef.current < 3000)
    const selection = canSel ? { start: sel.start, end: sel.end, text: content.slice(sel.start, sel.end) } : null
    if (editingRef.current) finishEdit()
    setPolishTarget({
      chapterId: c.id,
      chapterTitle: c.title,
      content,
      mode: selection ? 'selection' : 'chapter',
      selection,
    })
    setPolishOpen(true)
  }

  function openContinue() {
    const c = chapter
    if (!c) return
    const content = c.content ?? ''
    if (!content.trim()) {
      notice('无法续写', '当前章节还没有正文。请先写一小段，再让 AI 接着续写。')
      return
    }
    if (!ensureAiReady()) return
    const st = useProject.getState()
    const b = st.books.find((x) => x.id === st.currentBookId)
    const vol = b?.volumes.find((v) => v.chapters.some((x) => x.id === c.id))
    const { nodeHint, characterHint } = buildContinueHints(c.id)
    if (editingRef.current) finishEdit()
    setContinueTarget({
      chapterId: c.id,
      chapterTitle: c.title,
      bookTitle: b?.title ?? '',
      volumeTitle: vol?.title ?? '',
      original: content,
      nodeHint,
      characterHint,
    })
    setContinueOpen(true)
  }

  // 按点击位置推算字符下标：逐字模拟换行与折行（真实处理短段落换行，避免按「每行固定字数 × 行号」估算时段落越多偏差越大、落到文末）
  function indexAtTap(content: string, locX: number, locY: number) {
    if (content.length === 0 || editorViewport.w <= 0) return null
    const usableW = Math.max(80, editorViewport.w - 2 - spacing.md * 2)
    const asciiW = Math.max(6, fontSize * 0.56)
    const cjkW = Math.max(12, fontSize)
    const cw = (ch: string) => (ch.charCodeAt(0) > 0x2e7f ? cjkW : asciiW)
    const targetLine = Math.max(0, Math.floor((locY - spacing.md) / Math.max(14, lineHeight)))
    const relX = Math.max(0, locX - spacing.md)
    let line = 0
    let x = 0
    for (let i = 0; i <= content.length; i++) {
      if (line === targetLine) {
        // 走到点击所在行：在该行字符边界里挑离手指最近的位置
        let j = i
        let cx = x
        let best = i
        let bestD = Math.abs(cx - relX)
        while (j < content.length) {
          const ch = content[j]
          if (ch === '\n') {
            return Math.abs(cx - relX) < bestD ? j : best
          }
          const nx = cx + cw(ch)
          if (nx > usableW) {
            // 该字折到下一行，当前行到此为止
            return best
          }
          cx = nx
          j++
          const d = Math.abs(cx - relX)
          if (d < bestD) {
            bestD = d
            best = j
          }
        }
        return best
      }
      if (i >= content.length) break
      const ch = content[i]
      if (ch === '\n') {
        line++
        x = 0
      } else {
        const w = cw(ch)
        if (x + w > usableW) {
          line++
          x = 0
        }
        x += w
      }
    }
    return content.length
  }

  function onEditorTapAt(locX: number, locY: number) {
    if (!chapter) return
    enterEdit(indexAtTap(chapter.content ?? '', locX, locY))
  }

  function finishOverlayTap(pageX: number, pageY: number, locationX?: number, locationY?: number) {
    // 原生 PressEvent 直接带相对覆盖层的 locationX/Y；Web 端用覆盖层的窗口坐标换算
    if (typeof locationX === 'number' && typeof locationY === 'number') {
      onEditorTapAt(locationX, locationY)
      return
    }
    const o = pressOriginRef.current
    if (o) onEditorTapAt(pageX - o.x, pageY - o.y)
    else tapPendingRef.current = { x: pageX, y: pageY }
  }

  // 键盘被覆盖式弹出（全面屏 / 未压缩窗口）时，正文区尺寸不变、底部被键盘盖住；计算被遮住的高度让正文内容自己滚到键盘上方
  const kbOverlap =
    kbHeight > 0
      ? Math.max(0, kbHeight - Math.max(0, baseBoxHRef.current - editorViewport.h))
      : 0

  // 估算光标所在位置距正文内容顶部的高度（按中英文宽度与换行逐字累加，用于自动滚动）
  function estimateCaretTop(content: string, index: number) {
    const usableW = Math.max(80, editorViewport.w - 2 - spacing.md * 2)
    const asciiW = Math.max(6, fontSize * 0.56)
    const cjkW = Math.max(12, fontSize)
    let y = 0
    let x = 0
    const end = Math.max(0, Math.min(content.length, index))
    for (let i = 0; i < end; i++) {
      const ch = content[i]
      if (ch === '\n') {
        y += lineHeight
        x = 0
        continue
      }
      const w = ch.charCodeAt(0) > 0x2e7f ? cjkW : asciiW
      if (x + w > usableW) {
        y += lineHeight
        x = 0
      }
      x += w
    }
    return spacing.md + y
  }

  // 让光标 / 选区端点所在行保持可见：靠下时滚到距视口底部约两行处，靠上时滚到顶部留一点边距
  function ensureCaretVisible(animated = true, index?: number) {
    if (!editingRef.current) return
    // 只用键盘上方真正可见的高度：覆盖式键盘遮住的底部不算可视区，避免刚滚完就又被键盘挡住
    const viewH = editorViewport.h - kbOverlap
    if (viewH <= 0) return
    const content = chapter?.content ?? ''
    const sel = selectionRef.current
    // 未指定时：有选区取选区末端，无选区取光标位置
    const pos = index ?? (sel.end > sel.start ? sel.end : sel.start)
    const caretY = estimateCaretTop(content, pos)
    const lineH = Math.max(14, lineHeight)
    const topPad = lineH
    const bottomPad = lineH * 2.2
    const y = scrollYRef.current
    let target: number | null = null
    if (caretY + lineH > y + viewH - bottomPad) {
      target = caretY + lineH - viewH + bottomPad
    } else if (caretY < y + topPad) {
      target = caretY - topPad
    }
    if (target != null) {
      editorScrollRef.current?.scrollTo({ y: Math.max(0, Math.round(target)), animated })
    }
  }
  const ensureCaretRef = useRef(ensureCaretVisible)
  ensureCaretRef.current = ensureCaretVisible

  function scheduleEnsureCaret(animated = true, delay = 40) {
    if (caretTimer.current) clearTimeout(caretTimer.current)
    caretTimer.current = setTimeout(() => {
      caretTimer.current = null
      ensureCaretRef.current(animated)
    }, delay)
  }

  // 选区拖动时的滚动节流：拖动手柄会连续触发选区变化，不能每次重置防抖（否则拖动过程中一直不滚），
  // 改为最多每 48ms 滚一次，始终使用最新的端点位置，不让文字被键盘边缘挡住
  const selScrollRef = useRef<{ timer: ReturnType<typeof setTimeout> | null; index: number; at: number }>({
    timer: null,
    index: 0,
    at: 0,
  })
  function clearSelScroll() {
    if (selScrollRef.current.timer) {
      clearTimeout(selScrollRef.current.timer)
      selScrollRef.current.timer = null
    }
  }
  function scheduleSelectionScroll(index: number) {
    const st = selScrollRef.current
    st.index = index
    if (st.timer) return
    const wait = Math.max(0, 48 - (Date.now() - st.at))
    st.timer = setTimeout(() => {
      st.timer = null
      st.at = Date.now()
      ensureCaretRef.current(false, st.index)
    }, wait)
  }

  /** 选区变化时判断用户正在拖动哪一端：拖动末端手柄取 end，拖动起点手柄取 start；无选区取光标。 */
  function pickMovedEndpoint(sel: { start: number; end: number }, prev: { start: number; end: number }): number {
    if (sel.start === sel.end) return sel.start
    const startMoved = sel.start !== prev.start
    const endMoved = sel.end !== prev.end
    if (endMoved && !startMoved) return sel.end
    if (startMoved && !endMoved) return sel.start
    // 两端同时变化（新建选区 / 全选等）：优先保证后端点（通常为选区终点）可见
    return sel.end
  }

  function onEditorFocus() {
    if (Platform.OS === 'web') return
    // 原生聚焦可能把光标恢复为上次位置：聚焦后再写一次点到位置
    const target = targetSelRef.current
    if (target && Date.now() - target.at < 1600) applyNativeSelectionWithRetry()
  }

  function onEditorBlur() {
    flushSessionRef.current()
    if (!editingRef.current) return
    clearTargetSel()
    clearSelOverride()
    editingRef.current = false
    setEditing(false)
  }

  function onEditorScrollBeginDrag() {
    if (!editingRef.current) return
    // 拖动正文 = 滚动阅读：收起键盘并退出编辑态，避免拖动中光标跟着手指跳（Web 无键盘，聚焦引起的滚动不退出编辑）
    if (Platform.OS === 'web') return
    Keyboard.dismiss()
  }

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
  const minEditorH = Math.max(140, editorViewport.h - 2)
  // 编辑态在正文底部预留空白：键盘遮住的高度 + 约三行余量，最后几行也能滚到键盘上方舒适位置（文本框本身位置尺寸不变）
  const editBottomPad = editing ? Math.round(kbOverlap + lineHeight * 3.2 + spacing.md) : spacing.md
  // Android 端输入框在 ScrollView 内自然撑高；iOS / Web 用内容高度撑开（不额外加偏置，避免 Web 上 scrollHeight 反馈循环）
  const editorHeightStyle = Platform.OS === 'android' ? null : { height: Math.max(minEditorH, editorContentH) }

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Pressable
          style={{ flex: 1, marginRight: 6 }}
          onPress={() => {
            if (lockActive) {
              notice('强制锁定中', '完成本次强制锁定或放弃后才能切换书籍。')
              return
            }
            setShelfOpen(true)
          }}
          accessibilityLabel="切换书籍"
        >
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
        <Pressable
          onPress={() => setLockOpen(true)}
          style={[styles.lockBtn, lockActive && styles.lockBtnActive]}
          accessibilityRole="button"
          accessibilityLabel={lockActive ? '强制锁定中' : '强制锁定'}
        >
          <Text style={{ fontSize: 14 }}>{lockActive ? '🔒' : '🔓'}</Text>
        </Pressable>
        <Btn label="统计" small onPress={openStats} style={{ marginRight: 4 }} />
        <Btn label="稿费" small onPress={() => setFeeOpen(true)} style={{ marginRight: 4 }} />
        <Btn label="目录" small onPress={() => setCatalogOpen(true)} style={{ marginRight: 4 }} />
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
        <Pressable
          onPress={() => setChecksOpen(true)}
          hitSlop={8}
          style={styles.historyBtn}
          accessibilityLabel="正文检查"
        >
          <Text style={[styles.historyBtnText, checkCount > 0 && { color: colors.danger }]}>
            检查{checkCount > 0 ? ` ${checkCount}` : ''}
          </Text>
        </Pressable>
        <Text style={styles.chapterWords}>{chapterWords} 字</Text>
      </View>

      {/* 工具区固定两行：第一行 AI 润色 / AI 续写（放在最上方，远离正文选区与系统选择菜单，避免被复制 / 粘贴浮条遮挡）；
          第二行排版预设与一键排版 */}
      <View style={styles.toolbar}>
        <View style={styles.toolbarRow}>
          <Btn label="AI 润色" small onPress={openPolish} style={styles.toolbarBtn} accessibilityLabel="AI 润色" />
          <Btn label="AI 续写" small onPress={openContinue} style={styles.toolbarBtn} accessibilityLabel="AI 续写" />
          <Text style={styles.toolbarHint}>支持整章 / 选区润色与末尾续写</Text>
        </View>
        <View style={styles.toolbarRow}>
          {presets.map((p) => (
            <Chip key={p.id} label={p.name} active={p.id === presetId} onPress={() => setPresetId(p.id)} />
          ))}
          <Btn label="一键排版" small kind="primary" onPress={() => formatCurrent()} style={styles.toolbarBtn} />
        </View>
      </View>

      <LockBar chapterWords={chapterWords} onOpen={() => setLockOpen(true)} />

      <View style={styles.editorBox} onLayout={onEditorLayout}>
        <ScrollView
          ref={editorScrollRef}
          style={styles.editorScroll}
          contentContainerStyle={styles.editorScrollContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'web' ? 'none' : 'on-drag'}
          onScrollBeginDrag={onEditorScrollBeginDrag}
          onScroll={(e) => {
            scrollYRef.current = e.nativeEvent.contentOffset.y
          }}
          scrollEventThrottle={32}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.editorWrap}>
            <TextInput
              ref={editorInputRef}
              style={[
                styles.editorInput,
                { fontSize, lineHeight, minHeight: minEditorH, paddingBottom: editBottomPad },
                editorHeightStyle,
              ]}
              multiline
              editable={editing}
              scrollEnabled={false}
              value={chapter?.content ?? ''}
              selection={selOverride ?? undefined}
              onChangeText={(t) => {
                clearTargetSel()
                if (selOverrideRef.current) clearSelOverride()
                // 写作会话统计：首次输入时以改动前正文建立跟踪器，每次输入更新净增字数与有效时长
                if (chapter && currentBookId) {
                  const prev = chapter.content ?? ''
                  const now = Date.now()
                  let cur = sessionRef.current
                  if (!cur || cur.chapterId !== chapter.id || cur.bookId !== currentBookId) {
                    flushSessionRef.current()
                    cur = { bookId: currentBookId, chapterId: chapter.id, tracker: new StatsTracker(prev, now) }
                    sessionRef.current = cur
                  }
                  cur.tracker.update(t, now)
                }
                updateContent(t)
              }}
              onContentSizeChange={onEditorContentSize}
              onSelectionChange={(e) => {
                const sel = e.nativeEvent.selection
                const cur = selOverrideRef.current
                // 受控 selection 生效前的旧事件忽略，避免覆盖刚估算的落点
                if (cur && (sel.start !== cur.start || sel.end !== cur.end)) return
                const prev = selectionRef.current
                selectionRef.current = sel
                if (sel.start !== sel.end) selectionAtRef.current = Date.now()
                if (cur) clearSelOverride()
                // 光标移动 / 选区手柄拖动：把变化的那一端滚到键盘上方，长段落末尾被键盘遮住时文字会随拖动上移
                if (editingRef.current) {
                  scheduleSelectionScroll(pickMovedEndpoint(sel, prev))
                }
              }}
              onBlur={onEditorBlur}
              onFocus={onEditorFocus}
              placeholder="在这里开始码字……"
              placeholderTextColor="#b3aa9b"
              textAlignVertical="top"
              textAlign={preset?.alignment === 'center' ? 'center' : 'left'}
              autoCorrect={false}
              autoCapitalize="none"
              underlineColorAndroid="transparent"
            />
            {!editing ? (
              // 浏览态：普通 Pressable 覆盖层不拦截 ScrollView 手势，滑动只滚动、不聚焦；轻点才进入编辑
              <Pressable
                ref={overlayRef}
                style={StyleSheet.absoluteFill}
                onPressIn={(e) => {
                  const { pageX, pageY } = e.nativeEvent
                  pressStartRef.current = { x: pageX, y: pageY }
                  pressOriginRef.current = null
                  tapPendingRef.current = null
                  // Web 端 PressEvent 可能不带 locationX/Y，记录覆盖层的窗口坐标用于换算点击落点
                  const node = overlayRef.current as unknown as {
                    measureInWindow?: (cb: (x: number, y: number, w: number, h: number) => void) => void
                  } | null
                  node?.measureInWindow?.((x, y) => {
                    pressOriginRef.current = { x, y }
                    const pendingTap = tapPendingRef.current
                    if (pendingTap) {
                      tapPendingRef.current = null
                      onEditorTapAt(pendingTap.x - x, pendingTap.y - y)
                    }
                  })
                }}
                onPress={(e) => {
                  const { pageX, pageY, locationX, locationY } = e.nativeEvent
                  const moved = Math.abs(pageX - pressStartRef.current.x) + Math.abs(pageY - pressStartRef.current.y)
                  if (moved > 10) return
                  finishOverlayTap(pageX, pageY, locationX, locationY)
                }}
                accessibilityLabel="正文区，点击开始编辑"
              />
            ) : null}
          </View>
        </ScrollView>
      </View>

      <View style={styles.footer}>
        <Text style={styles.footerText}>
          本章 {chapterWords} · 本次 {Math.max(0, chapterWords - chapterBase)} · 全书 {totalWords} 字
        </Text>
        {editing ? (
          <Pressable onPress={finishEdit} hitSlop={10} accessibilityLabel="完成编辑">
            <Text style={styles.footerDone}>完成编辑</Text>
          </Pressable>
        ) : (
          <Text style={[styles.footerText, saveState === 'error' && { color: colors.danger }]}>{saveText}</Text>
        )}
      </View>

      {/* 目录：右侧滑出抽屉（卷可折叠，默认只展开当前章所在卷） */}
      <SideDrawer visible={catalogOpen} title="目录" onClose={() => setCatalogOpen(false)}>
        <CatalogPanel
          book={book}
          currentChapterId={currentChapterId}
          locked={lockActive}
          onPickChapter={handlePickFromCatalog}
        />
      </SideDrawer>

      <BookShelfSheet visible={shelfOpen} onClose={() => setShelfOpen(false)} />

      <ChecksSheet visible={checksOpen} onClose={() => setChecksOpen(false)} />

      <FeeSheet visible={feeOpen} onClose={() => setFeeOpen(false)} />

      <StatsSheet visible={statsOpen} onClose={() => setStatsOpen(false)} />

      <LockSheet visible={lockOpen} onClose={() => setLockOpen(false)} />

      <PolishSheet visible={polishOpen} target={polishTarget} onClose={() => setPolishOpen(false)} />

      <ContinueSheet visible={continueOpen} target={continueTarget} onClose={() => setContinueOpen(false)} />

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
  lockBtn: {
    width: 32,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 7,
    backgroundColor: colors.panel,
    marginRight: 4,
  },
  lockBtnActive: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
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
  toolbar: { paddingHorizontal: spacing.lg, paddingTop: 2, paddingBottom: 2 },
  toolbarRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  toolbarBtn: { marginLeft: 2, marginRight: 2, marginBottom: 6 },
  toolbarHint: { flex: 1, fontSize: 10.5, color: colors.textDim, marginBottom: 6 },
  editorBox: { flex: 1, minHeight: 0, marginHorizontal: spacing.md, marginTop: 6 },
  editorScroll: {
    flex: 1,
    backgroundColor: colors.panel,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  editorScrollContent: { flexGrow: 1 },
  editorWrap: { position: 'relative', flexGrow: 1 },
  editorInput: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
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
  footerDone: { fontSize: 12, color: colors.accent, fontWeight: '600' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  rowEnd: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 10 },
  dim: { fontSize: 12, color: colors.textDim },
  sectionTitle: { fontSize: 14, fontWeight: '700', color: colors.text },
})
