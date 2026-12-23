/** 人物页：人物卡片（含角色重要性）+ 关系图（连线模式、节点拖拽、空白拖动平移、按钮 / 双指捏合缩放、自动排布）与关系管理。 */
import React, { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react'
import {
  Alert,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native'
import Svg, { Circle, G, Line, Text as SvgText } from 'react-native-svg'
import {
  CHARACTER_IMPORTANCES,
  importanceLevel,
  layoutGraph,
  sortCharactersByImportance,
  type Character,
  type CharacterImportance,
  type CharacterRelation,
} from '../core'
import { useProject } from '../store'
import { colors, radius, spacing } from '../theme'
import { Btn, Chip, EmptyHint, Field, SectionTitle, Segmented } from '../ui'
import { Sheet } from '../components/Sheet'

const RELATION_KINDS: CharacterRelation['kind'][] = ['亲属', '师徒', '盟友', '敌对', '爱慕', '君臣', '其他']
const GENDERS: Array<NonNullable<Character['gender']>> = ['男', '女', '未知']

interface GraphGeom {
  baseScale: number
  offX: number
  offY: number
}

/** 舞台像素坐标 → 世界坐标（1000×680 viewBox 经 meet 适配 + 缩放 / 平移逆变换）。 */
function toWorld(sx: number, sy: number, geom: GraphGeom, view: { k: number; tx: number; ty: number }) {
  const ix = (sx - geom.offX) / (geom.baseScale || 1)
  const iy = (sy - geom.offY) / (geom.baseScale || 1)
  return {
    x: 500 + (ix - 500 - view.tx) / view.k,
    y: 340 + (iy - 340 - view.ty) / view.k,
  }
}

export function CharacterScreen() {
  const currentBookId = useProject((s) => s.currentBookId)
  const allCharacters = useProject((s) => s.characters)
  const allRelations = useProject((s) => s.relations)
  const characters = useMemo(
    () => allCharacters.filter((c) => c.bookId === currentBookId),
    [allCharacters, currentBookId]
  )
  const relations = useMemo(
    () => allRelations.filter((r) => r.bookId === currentBookId),
    [allRelations, currentBookId]
  )
  const addCharacter = useProject((s) => s.addCharacter)
  const updateCharacter = useProject((s) => s.updateCharacter)
  const removeCharacter = useProject((s) => s.removeCharacter)
  const addRelation = useProject((s) => s.addRelation)
  const removeRelation = useProject((s) => s.removeRelation)

  const [mode, setMode] = useState<'cards' | 'graph'>('cards')
  const [newName, setNewName] = useState('')
  const [expandedId, setExpandedId] = useState('')
  const [selectedChar, setSelectedChar] = useState('')
  const [relOpen, setRelOpen] = useState(false)
  const [relFrom, setRelFrom] = useState('')
  const [relTo, setRelTo] = useState('')
  const [relKind, setRelKind] = useState<CharacterRelation['kind']>('盟友')
  const [relLabel, setRelLabel] = useState('')
  // 关系图视图：k 缩放、tx/ty 平移（世界坐标单位，与 viewBox 无关）
  const [view, setView] = useState({ k: 1, tx: 0, ty: 0 })
  // 拖拽中的节点临时位置（松手时再写回 store，避免每帧落盘）
  const [dragPos, setDragPos] = useState<{ id: string; x: number; y: number } | null>(null)
  // 关系图交互模式：移动节点 / 连线模式（从一个节点拖到另一个节点创建关系）
  const [interact, setInteract] = useState<'move' | 'connect'>('move')
  // 连线中的临时线：起点人物 + 当前指针世界坐标
  const [link, setLink] = useState<{ from: string; x: number; y: number } | null>(null)

  const { width } = useWindowDimensions()
  const graphW = Math.max(280, width - spacing.md * 2)
  const graphH = 400

  useEffect(() => {
    setExpandedId('')
    setSelectedChar('')
    setRelOpen(false)
    setDragPos(null)
    dragPosRef.current = null
    dragRef.current = null
    panRef.current = null
    pinchRef.current = null
    linkRef.current = null
    setLink(null)
    setInteract('move')
    setView({ k: 1, tx: 0, ty: 0 })
  }, [currentBookId])

  const sorted = useMemo(() => sortCharactersByImportance(characters), [characters])
  const layout = useMemo(
    () => layoutGraph(characters, relations, { cx: 500, cy: 340, radius: 220, iterations: 60 }),
    [characters, relations]
  )

  // 首次进入 / 新增人物时，把自动布局坐标写回人物，后续拖动只改单个节点、其余节点保持不动
  useEffect(() => {
    if (!currentBookId) return
    const missing = characters.filter((c) => typeof c.x !== 'number' || typeof c.y !== 'number')
    if (!missing.length) return
    const l = layoutGraph(characters, relations, { cx: 500, cy: 340, radius: 220, iterations: 60 })
    for (const c of missing) {
      const node = l.nodes.find((n) => n.id === c.id)
      if (node) updateCharacter(c.id, { x: Math.round(node.x * 10) / 10, y: Math.round(node.y * 10) / 10 })
    }
  }, [currentBookId, characters, relations, updateCharacter])

  // 舞台几何：viewBox 1000×680 以 xMidYMid meet 适配到 graphW×graphH
  const baseScale = Math.min(graphW / 1000, graphH / 680)
  const geom: GraphGeom = {
    baseScale,
    offX: (graphW - 1000 * baseScale) / 2,
    offY: (graphH - 680 * baseScale) / 2,
  }

  const layoutRef = useRef(layout)
  layoutRef.current = layout
  const viewRef = useRef(view)
  viewRef.current = view
  const geomRef = useRef(geom)
  geomRef.current = geom
  const dragPosRef = useRef<{ id: string; x: number; y: number } | null>(null)
  const dragRef = useRef<{
    id: string
    offX: number
    offY: number
    startX: number
    startY: number
    moved: boolean
  } | null>(null)
  const panRef = useRef<{ startX: number; startY: number; startTx: number; startTy: number; moved: boolean } | null>(
    null
  )
  const updateCharRef = useRef(updateCharacter)
  updateCharRef.current = updateCharacter
  const addRelationRef = useRef(addRelation)
  addRelationRef.current = addRelation
  const interactRef = useRef(interact)
  interactRef.current = interact
  const relKindRef = useRef(relKind)
  relKindRef.current = relKind
  const relLabelRef = useRef(relLabel)
  relLabelRef.current = relLabel
  const linkRef = useRef<{ from: string; x: number; y: number } | null>(null)
  /** 双指捏合起始状态：起始两指距离、起始缩放与锚点世界坐标。 */
  const pinchRef = useRef<{ d0: number; k0: number; anchorX: number; anchorY: number } | null>(null)
  /** 舞台左上角的页面坐标：用 touch 的 pageX/pageY 换算舞台内坐标。 */
  const stageOriginRef = useRef({ x: 0, y: 0 })
  const stageRef = useRef<ComponentRef<typeof View>>(null)

  // Web 端：舞台内手势（拖节点 / 平移 / 捏合）必须阻止浏览器默认的页面滚动与页面级捏合缩放，
  // 否则浏览器会同时缩放 visual viewport，导致后续点击命中错位。原生端无此问题。
  useEffect(() => {
    if (Platform.OS !== 'web') return
    const el = stageRef.current as unknown as HTMLElement | null
    if (!el || typeof el.addEventListener !== 'function') return
    const blockDefault = (e: Event) => {
      if (e.cancelable) e.preventDefault()
    }
    el.addEventListener('touchmove', blockDefault, { passive: false })
    return () => el.removeEventListener('touchmove', blockDefault)
  }, [mode])

  interface TouchLike {
    pageX?: number
    pageY?: number
    locationX?: number
    locationY?: number
  }
  interface NativeTouchEventLike extends TouchLike {
    touches?: unknown
  }

  function stageTouches(evt: { nativeEvent?: unknown }): TouchLike[] {
    const ne = evt.nativeEvent as NativeTouchEventLike | undefined
    const ts = ne?.touches
    if (!ts) return []
    if (Array.isArray(ts)) return ts as TouchLike[]
    if (typeof (ts as ArrayLike<TouchLike>).length === 'number') return Array.from(ts as ArrayLike<TouchLike>)
    return []
  }

  function recordOrigin(ne: TouchLike): void {
    if (
      typeof ne.pageX === 'number' &&
      typeof ne.pageY === 'number' &&
      typeof ne.locationX === 'number' &&
      typeof ne.locationY === 'number'
    ) {
      stageOriginRef.current = { x: ne.pageX - ne.locationX, y: ne.pageY - ne.locationY }
    }
  }

  function stagePointOf(ne: TouchLike): { x: number; y: number } {
    if (typeof ne.pageX === 'number' && typeof ne.pageY === 'number') {
      return { x: ne.pageX - stageOriginRef.current.x, y: ne.pageY - stageOriginRef.current.y }
    }
    return { x: ne.locationX ?? 0, y: ne.locationY ?? 0 }
  }

  function beginPinch(a: { x: number; y: number }, b: { x: number; y: number }): void {
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    const d0 = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y))
    const anchor = toWorld(mid.x, mid.y, geomRef.current, viewRef.current)
    pinchRef.current = { d0, k0: viewRef.current.k, anchorX: anchor.x, anchorY: anchor.y }
    dragRef.current = null
    panRef.current = null
    dragPosRef.current = null
    setDragPos(null)
    linkRef.current = null
    setLink(null)
  }

  function applyPinch(a: { x: number; y: number }, b: { x: number; y: number }): void {
    const p = pinchRef.current
    if (!p) return
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    const dist = Math.hypot(b.x - a.x, b.y - a.y)
    const g = geomRef.current
    const bs = g.baseScale || 1
    const nk = Math.min(2.4, Math.max(0.4, +(p.k0 * (dist / p.d0)).toFixed(3)))
    const rootX = (mid.x - g.offX) / bs
    const rootY = (mid.y - g.offY) / bs
    // 变换为 translate(500+tx, 340+ty) scale(k) translate(-500,-340)：root = 500+tx + k*(world-500)
    const next = {
      k: nk,
      tx: rootX - 500 - nk * (p.anchorX - 500),
      ty: rootY - 340 - nk * (p.anchorY - 340),
    }
    viewRef.current = next
    setView(next)
  }

  function finishGesture(evt?: { nativeEvent?: unknown }) {
    if (pinchRef.current) {
      const remaining = evt ? stageTouches(evt) : []
      if (remaining.length >= 2) return
      pinchRef.current = null
    }
    const lk = linkRef.current
    if (lk) {
      const ne = evt?.nativeEvent as TouchLike | undefined
      const p =
        ne && (typeof ne.pageX === 'number' || typeof ne.locationX === 'number')
          ? stagePointOf(ne)
          : { x: lk.x, y: lk.y }
      const w = toWorld(p.x, p.y, geomRef.current, viewRef.current)
      const nodes = layoutRef.current.nodes
      let target: (typeof nodes)[number] | null = null
      for (let i = nodes.length - 1; i >= 0; i--) {
        const n = nodes[i]
        if (n.id === lk.from) continue
        const pos = dragPosRef.current && dragPosRef.current.id === n.id ? dragPosRef.current : n
        if (Math.hypot(pos.x - w.x, pos.y - w.y) <= n.radius + 10) {
          target = n
          break
        }
      }
      if (target) {
        addRelationRef.current(lk.from, target.id, relKindRef.current, relLabelRef.current.trim())
      }
      linkRef.current = null
      setLink(null)
    }
    const d = dragRef.current
    dragRef.current = null
    panRef.current = null
    if (d && d.moved) {
      const cur = dragPosRef.current
      if (cur && cur.id === d.id) {
        updateCharRef.current(d.id, {
          x: Math.round(cur.x * 10) / 10,
          y: Math.round(cur.y * 10) / 10,
        })
      }
      dragPosRef.current = null
      setDragPos(null)
    }
  }

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (evt) => {
          const ne = evt.nativeEvent as unknown as NativeTouchEventLike
          recordOrigin(ne)
          const touches = stageTouches(evt)
          if (touches.length >= 2) {
            beginPinch(stagePointOf(touches[0]), stagePointOf(touches[1]))
            return
          }
          const p = stagePointOf(ne)
          const w = toWorld(p.x, p.y, geomRef.current, viewRef.current)
          const nodes = layoutRef.current.nodes
          let hit: (typeof nodes)[number] | null = null
          for (let i = nodes.length - 1; i >= 0; i--) {
            const n = nodes[i]
            const np = dragPosRef.current && dragPosRef.current.id === n.id ? dragPosRef.current : n
            if (Math.hypot(np.x - w.x, np.y - w.y) <= n.radius + 10) {
              hit = n
              break
            }
          }
          if (hit) {
            setSelectedChar(hit.id)
            if (interactRef.current === 'connect') {
              const lp = { from: hit.id, x: w.x, y: w.y }
              linkRef.current = lp
              setLink(lp)
              dragRef.current = null
              panRef.current = null
            } else {
              dragRef.current = {
                id: hit.id,
                offX: hit.x - w.x,
                offY: hit.y - w.y,
                startX: p.x,
                startY: p.y,
                moved: false,
              }
              panRef.current = null
            }
          } else {
            dragRef.current = null
            panRef.current = {
              startX: p.x,
              startY: p.y,
              startTx: viewRef.current.tx,
              startTy: viewRef.current.ty,
              moved: false,
            }
          }
        },
        // 第二根手指落下时 onResponderGrant 不会再次触发（只有 onResponderStart），
        // 在此立即进入捏合，避免等到下一次 move 才建立起始距离。
        onPanResponderStart: (evt) => {
          const touches = stageTouches(evt)
          if (touches.length >= 2 && !pinchRef.current) {
            recordOrigin(evt.nativeEvent as unknown as TouchLike)
            beginPinch(stagePointOf(touches[0]), stagePointOf(touches[1]))
          }
        },
        onPanResponderMove: (evt) => {
          const touches = stageTouches(evt)
          if (touches.length >= 2) {
            const a = stagePointOf(touches[0])
            const b = stagePointOf(touches[1])
            if (!pinchRef.current) beginPinch(a, b)
            applyPinch(a, b)
            return
          }
          if (pinchRef.current) return
          const ne = evt.nativeEvent as unknown as NativeTouchEventLike
          const p = stagePointOf(ne)
          const lk = linkRef.current
          if (lk) {
            const w = toWorld(p.x, p.y, geomRef.current, viewRef.current)
            const next = { from: lk.from, x: w.x, y: w.y }
            linkRef.current = next
            setLink(next)
            return
          }
          const d = dragRef.current
          if (d) {
            if (!d.moved && Math.hypot(p.x - d.startX, p.y - d.startY) < 5) return
            d.moved = true
            const w = toWorld(p.x, p.y, geomRef.current, viewRef.current)
            const pos = { id: d.id, x: w.x + d.offX, y: w.y + d.offY }
            dragPosRef.current = pos
            setDragPos(pos)
            return
          }
          const pn = panRef.current
          if (pn) {
            const dx = p.x - pn.startX
            const dy = p.y - pn.startY
            if (!pn.moved && Math.hypot(dx, dy) < 5) return
            pn.moved = true
            const bs = geomRef.current.baseScale || 1
            setView((v) => ({ ...v, tx: pn.startTx + dx / bs, ty: pn.startTy + dy / bs }))
          }
        },
        onPanResponderRelease: (evt) => finishGesture(evt),
        onPanResponderTerminate: (evt) => finishGesture(evt),
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  )

  function zoomByDelta(delta: number) {
    setView((v) => {
      const nk = Math.min(2.4, Math.max(0.5, +(v.k + delta).toFixed(2)))
      if (nk === v.k) return v
      const ratio = nk / v.k
      return { k: nk, tx: v.tx * ratio, ty: v.ty * ratio }
    })
  }

  function resetView() {
    setView({ k: 1, tx: 0, ty: 0 })
  }

  /** 自动排布：按人物顺序重新摆成环形并写回坐标（覆盖手动拖动结果）。 */
  function reflow() {
    const n = characters.length
    characters.forEach((c, i) => {
      const angle = (i / Math.max(1, n)) * Math.PI * 2 - Math.PI / 2
      updateCharacter(c.id, {
        x: Math.round(500 + Math.cos(angle) * 220),
        y: Math.round(340 + Math.sin(angle) * 220),
      })
    })
  }

  function onAdd() {
    const c = addCharacter(newName)
    if (c) {
      setNewName('')
      setExpandedId(c.id)
      setSelectedChar(c.id)
    }
  }

  function nameOf(id: string) {
    return characters.find((c) => c.id === id)?.name ?? '未知'
  }

  function onAddRelation() {
    if (!relFrom || !relTo || relFrom === relTo) {
      Alert.alert('无法添加关系', '请选择两个不同的人物作为起点和终点。')
      return
    }
    addRelation(relFrom, relTo, relKind, relLabel)
    setRelOpen(false)
    setRelLabel('')
    setRelFrom('')
    setRelTo('')
  }

  function onRemoveCharacter(c: Character) {
    Alert.alert('删除人物', `确定删除「${c.name}」及其相关关系？`, [
      { text: '取消', style: 'cancel' },
      {
        text: '删除',
        style: 'destructive',
        onPress: () => {
          removeCharacter(c.id)
          if (selectedChar === c.id) setSelectedChar('')
        },
      },
    ])
  }

  const posOf = (n: { id: string; x: number; y: number }) =>
    dragPos && dragPos.id === n.id ? { x: dragPos.x, y: dragPos.y } : { x: n.x, y: n.y }
  const linkFromNode = link ? layout.nodes.find((n) => n.id === link.from) : null
  const linkFromPos = linkFromNode ? posOf(linkFromNode) : null
  function switchInteract(next: 'move' | 'connect') {
    setInteract(next)
    if (next === 'move') {
      linkRef.current = null
      setLink(null)
    }
  }

  return (
    <View style={styles.root}>
      <View style={styles.top}>
        <Segmented
          options={[
            { value: 'cards', label: `人物卡片（${characters.length}）` },
            { value: 'graph', label: `人物关系图（${relations.length}）` },
          ]}
          value={mode}
          onChange={setMode}
        />
      </View>

      {mode === 'cards' ? (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.addRow}>
            <TextInput
              style={[styles.input, { flex: 1, marginRight: 8 }]}
              value={newName}
              onChangeText={setNewName}
              placeholder="输入人物名后添加"
              placeholderTextColor="#a69d8e"
              onSubmitEditing={onAdd}
              returnKeyType="done"
            />
            <Btn label="+ 人物" kind="primary" onPress={onAdd} />
          </View>
          <Text style={styles.dim}>人物按角色重要性自动排序，重要性同时影响关系图节点大小。</Text>

          {sorted.map((c) => {
            const open = expandedId === c.id
            const level = importanceLevel(c.importance)
            return (
              <View key={c.id} style={[styles.card, open && { borderColor: colors.accent }]}>
                <Pressable style={styles.cardHead} onPress={() => setExpandedId(open ? '' : c.id)}>
                  <View style={[styles.dot, { backgroundColor: c.color }]} />
                  <Text style={styles.charName}>{c.name}</Text>
                  {c.importance ? (
                    <View style={[styles.impChip, level === 'lead' && styles.impChipLead]}>
                      <Text style={[styles.impText, level === 'lead' && { color: colors.accent }]}>
                        {c.importance}
                      </Text>
                    </View>
                  ) : null}
                  {c.role ? <Text style={styles.cardRole}>{c.role}</Text> : null}
                  {c.faction ? <Text style={styles.cardRole}>{c.faction}</Text> : null}
                  <View style={{ flex: 1 }} />
                  <Text style={styles.dim}>{open ? '收起' : '编辑'}</Text>
                </Pressable>

                {open ? (
                  <View style={{ marginTop: 10 }}>
                    <Field label="姓名" value={c.name} onChangeText={(t) => updateCharacter(c.id, { name: t })} />
                    <Text style={styles.fieldLabel}>性别</Text>
                    <View style={styles.chipsWrap}>
                      {GENDERS.map((g) => (
                        <Chip
                          key={g}
                          label={g}
                          active={c.gender === g}
                          onPress={() => updateCharacter(c.id, { gender: c.gender === g ? undefined : g })}
                        />
                      ))}
                    </View>
                    <Text style={styles.fieldLabel}>角色重要性</Text>
                    <View style={styles.chipsWrap}>
                      {CHARACTER_IMPORTANCES.map((imp) => (
                        <Chip
                          key={imp}
                          label={imp}
                          active={c.importance === imp}
                          onPress={() =>
                            updateCharacter(c.id, {
                              importance: c.importance === imp ? undefined : (imp as CharacterImportance),
                            })
                          }
                        />
                      ))}
                    </View>
                    <Field
                      label="年龄"
                      value={c.age != null ? String(c.age) : ''}
                      keyboardType="number-pad"
                      onChangeText={(t) =>
                        updateCharacter(c.id, { age: t.trim() ? Number(t.replace(/[^0-9]/g, '')) || undefined : undefined })
                      }
                    />
                    <Field label="身份 / 角色" value={c.role ?? ''} onChangeText={(t) => updateCharacter(c.id, { role: t })} />
                    <Field
                      label="阵营 / 势力"
                      value={c.faction ?? ''}
                      onChangeText={(t) => updateCharacter(c.id, { faction: t })}
                    />
                    <Field
                      label="外貌"
                      value={c.appearance ?? ''}
                      onChangeText={(t) => updateCharacter(c.id, { appearance: t })}
                    />
                    <Field
                      label="性格"
                      value={c.personality ?? ''}
                      onChangeText={(t) => updateCharacter(c.id, { personality: t })}
                    />
                    <Field
                      label="背景"
                      value={c.background ?? ''}
                      onChangeText={(t) => updateCharacter(c.id, { background: t })}
                      multiline
                    />
                    <Field
                      label="简介"
                      value={c.description ?? ''}
                      onChangeText={(t) => updateCharacter(c.id, { description: t })}
                      multiline
                    />
                    <Field
                      label="别名（逗号分隔）"
                      value={c.aliases.join(',')}
                      onChangeText={(t) =>
                        updateCharacter(c.id, {
                          aliases: t
                            .split(/[,，]/)
                            .map((x) => x.trim())
                            .filter(Boolean),
                        })
                      }
                    />
                    <View style={styles.rowBetween}>
                      <Btn label="删除人物" small kind="danger" onPress={() => onRemoveCharacter(c)} />
                      <Btn label="收起" small onPress={() => setExpandedId('')} />
                    </View>
                  </View>
                ) : null}
              </View>
            )
          })}
          {!sorted.length ? <EmptyHint>还没有人物，输入姓名添加第一个人物卡片。</EmptyHint> : null}
        </ScrollView>
      ) : (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.graphToolbar}>
            <Btn
              label="移动节点"
              small
              kind={interact === 'move' ? 'primary' : 'default'}
              onPress={() => switchInteract('move')}
              style={{ marginRight: 6 }}
              accessibilityLabel="移动节点"
            />
            <Btn
              label="连线模式"
              small
              kind={interact === 'connect' ? 'primary' : 'default'}
              onPress={() => switchInteract('connect')}
              style={{ marginRight: 6 }}
              accessibilityLabel="连线模式"
            />
            <Btn
              label="－"
              small
              onPress={() => zoomByDelta(-0.2)}
              style={{ marginRight: 6 }}
              accessibilityLabel="缩小关系图"
            />
            <Btn
              label="＋"
              small
              onPress={() => zoomByDelta(0.2)}
              style={{ marginRight: 6 }}
              accessibilityLabel="放大关系图"
            />
            <Btn label="重置视图" small onPress={resetView} style={{ marginRight: 6 }} accessibilityLabel="重置视图" />
            <Btn label="自动排布" small onPress={reflow} style={{ marginRight: 8 }} accessibilityLabel="自动排布" />
            <Text style={styles.dim}>
              {interact === 'connect' ? '从一个节点拖到另一个节点即可连线' : '拖动节点移动 · 空白处拖动平移'} · 双指捏合缩放 · 缩放{' '}
              {Math.round(view.k * 100)}%
            </Text>
          </View>
          {interact === 'connect' ? (
            <View style={styles.linkPanel}>
              <Text style={styles.dim}>连线模式：按下方关系类型与说明，从一个节点拖到另一个节点松手即可创建关系。</Text>
              <View style={styles.chipsWrap}>
                {RELATION_KINDS.map((k) => (
                  <Chip key={k} label={k} active={relKind === k} onPress={() => setRelKind(k)} />
                ))}
              </View>
              <Field
                label="关系说明（可选）"
                value={relLabel}
                onChangeText={setRelLabel}
                placeholder="例如：青梅竹马 / 宿敌"
              />
            </View>
          ) : null}
          <View
            ref={stageRef}
            style={[styles.graphStage, { width: graphW, height: graphH }]}
            accessibilityLabel="关系图舞台"
            {...panResponder.panHandlers}
          >
            {layout.nodes.length ? (
              <>
                <View pointerEvents="none" style={styles.graphCanvas}>
                  <Svg
                    width={graphW}
                    height={graphH}
                    viewBox="0 0 1000 680"
                    preserveAspectRatio="xMidYMid meet"
                  >
                    <G
                      transform={`translate(${500 + view.tx} ${340 + view.ty}) scale(${view.k}) translate(-500 -340)`}
                    >
                      {link && linkFromPos ? (
                        <Line
                          x1={linkFromPos.x}
                          y1={linkFromPos.y}
                          x2={link.x}
                          y2={link.y}
                          stroke={colors.accent}
                          strokeWidth={2}
                          strokeDasharray="6 5"
                        />
                      ) : null}
                      {layout.edges.map((e) => {
                        const a0 = layout.nodes.find((n) => n.id === e.from)
                        const b0 = layout.nodes.find((n) => n.id === e.to)
                        if (!a0 || !b0) return null
                        const a = posOf(a0)
                        const b = posOf(b0)
                        return (
                          <Line
                            key={e.id}
                            x1={a.x}
                            y1={a.y}
                            x2={b.x}
                            y2={b.y}
                            stroke={colors.border}
                            strokeWidth={2}
                          />
                        )
                      })}
                      {layout.edges.map((e) => {
                        const a0 = layout.nodes.find((n) => n.id === e.from)
                        const b0 = layout.nodes.find((n) => n.id === e.to)
                        if (!a0 || !b0) return null
                        const a = posOf(a0)
                        const b = posOf(b0)
                        return (
                          <SvgText
                            key={e.id + 'l'}
                            x={(a.x + b.x) / 2}
                            y={(a.y + b.y) / 2 - 6}
                            textAnchor="middle"
                            fontSize={11}
                            fill={colors.textDim}
                          >
                            {e.label || e.kind}
                          </SvgText>
                        )
                      })}
                      {layout.nodes.map((n) => {
                        const p = posOf(n)
                        const selected = selectedChar === n.id
                        const dragging = dragPos?.id === n.id
                        return (
                          <G key={n.id}>
                            <Circle
                              cx={p.x}
                              cy={p.y}
                              r={n.radius}
                              fill={n.color}
                              stroke={selected ? colors.accent : colors.panel}
                              strokeWidth={selected ? 4 : 2}
                              opacity={dragging ? 0.85 : 1}
                            />
                            <SvgText
                              x={p.x}
                              y={p.y + 4}
                              textAnchor="middle"
                              fontSize={n.radius >= 27 ? 12 : 10}
                              fill={colors.white}
                              pointerEvents="none"
                            >
                              {n.name.slice(0, n.importance === '龙套' ? 1 : 2)}
                            </SvgText>
                            <SvgText
                              x={p.x}
                              y={p.y + n.radius + 16}
                              textAnchor="middle"
                              fontSize={11}
                              fill={colors.text}
                              pointerEvents="none"
                            >
                              {n.name}
                            </SvgText>
                            {n.importance ? (
                              <SvgText
                                x={p.x}
                                y={p.y + n.radius + 29}
                                textAnchor="middle"
                                fontSize={10}
                                fill={colors.textDim}
                                pointerEvents="none"
                              >
                                {n.importance}
                              </SvgText>
                            ) : null}
                          </G>
                        )
                      })}
                    </G>
                  </Svg>
                </View>
                <View pointerEvents="none" style={styles.graphLegend}>
                  <Text style={styles.dim}>
                    {layout.nodes.length} 人 · {relations.length} 条关系
                    {selectedChar ? ` · 已选 ${nameOf(selectedChar)}` : ''}
                  </Text>
                </View>
              </>
            ) : (
              <EmptyHint>还没有人物。先在「人物卡片」添加人物，再回来查看关系图。</EmptyHint>
            )}
          </View>

          <View style={styles.rowBetween}>
            <Text style={styles.sectionTitle}>关系列表（{relations.length}）</Text>
            <Btn label="+ 添加关系" small kind="primary" onPress={() => setRelOpen(true)} />
          </View>
          {relations.map((r) => (
            <View key={r.id} style={styles.relRow}>
              <Text style={{ flex: 1, fontSize: 13, color: colors.text }}>
                {nameOf(r.from)} <Text style={{ color: colors.accent, fontWeight: '700' }}>{r.kind}</Text> {nameOf(r.to)}
                {r.label && r.label !== r.kind ? `（${r.label}）` : ''}
              </Text>
              <Pressable onPress={() => removeRelation(r.id)} hitSlop={8} style={{ paddingHorizontal: 6 }}>
                <Text style={{ color: colors.danger }}>删除</Text>
              </Pressable>
            </View>
          ))}
          {!relations.length ? <EmptyHint>暂无关系，点击「+ 添加关系」建立人物关系。</EmptyHint> : null}
        </ScrollView>
      )}

      <Sheet visible={relOpen} title="添加人物关系" onClose={() => setRelOpen(false)}>
        <Text style={styles.fieldLabel}>关系类型</Text>
        <View style={styles.chipsWrap}>
          {RELATION_KINDS.map((k) => (
            <Chip key={k} label={k} active={relKind === k} onPress={() => setRelKind(k)} />
          ))}
        </View>
        <Text style={styles.fieldLabel}>起点人物</Text>
        <View style={styles.chipsWrap}>
          {characters.map((c) => (
            <Chip key={c.id} label={c.name} active={relFrom === c.id} onPress={() => setRelFrom(c.id)} />
          ))}
        </View>
        <Text style={styles.fieldLabel}>终点人物</Text>
        <View style={styles.chipsWrap}>
          {characters.map((c) => (
            <Chip key={c.id} label={c.name} active={relTo === c.id} onPress={() => setRelTo(c.id)} />
          ))}
        </View>
        <Field label="关系说明（可选）" value={relLabel} onChangeText={setRelLabel} placeholder="例如：青梅竹马 / 宿敌" />
        <View style={styles.rowEnd}>
          <Btn label="取消" onPress={() => setRelOpen(false)} style={{ marginRight: 8 }} />
          <Btn label="保存关系" kind="primary" onPress={onAddRelation} />
        </View>
      </Sheet>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, width: '100%', minWidth: 0, backgroundColor: colors.bg },
  top: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: 6 },
  content: { padding: spacing.md, paddingTop: 4 },
  addRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    backgroundColor: colors.panel,
    color: colors.text,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
  },
  dim: { fontSize: 11, color: colors.textDim, lineHeight: 17 },
  card: {
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 12,
    marginTop: 8,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  dot: { width: 10, height: 10, borderRadius: 5, marginRight: 8 },
  charName: { fontSize: 15, fontWeight: '700', color: colors.text, marginRight: 8 },
  cardRole: { fontSize: 11, color: colors.textDim, marginRight: 6 },
  impChip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
    marginRight: 6,
  },
  impChipLead: { backgroundColor: colors.accentSoft, borderColor: colors.accent },
  impText: { fontSize: 11, color: colors.text },
  fieldLabel: { fontSize: 12, color: colors.textDim, marginBottom: 4, marginTop: 6 },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 4 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 },
  rowEnd: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 10 },
  sectionTitle: { fontSize: 14, fontWeight: '700', color: colors.text },
  graphToolbar: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', marginBottom: 6 },
  linkPanel: {
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: 8,
    paddingTop: 6,
    paddingBottom: 2,
    marginBottom: 8,
  },
  graphStage: {
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  graphCanvas: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 },
  graphLegend: { position: 'absolute', left: 8, bottom: 6 },
  relRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginTop: 6,
  },
})
