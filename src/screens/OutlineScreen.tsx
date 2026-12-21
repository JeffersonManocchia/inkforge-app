/** 大纲/思维导图页：同一棵树双视图互切；节点支持折叠展开、双击改名、详情编辑。 */
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import Svg, { G, Path, Rect, Text as SvgText } from 'react-native-svg'
import { buildTree, layoutMindmap, type MindmapNode, type OutlineNode } from '../core'
import { useProject } from '../store'
import { colors, radius, spacing } from '../theme'
import { Btn, EmptyHint, Field, SectionTitle, Segmented } from '../ui'
import { Sheet } from '../components/Sheet'
import { StoryNodesPanel } from '../components/StoryNodesPanel'
import { notice } from '../confirm'

const BRANCH_COLORS = ['#4f7cff', '#e05a5a', '#3aa675', '#b06ad4', '#d99a2b', '#2c9bb5']

function branchColor(i: number) {
  return BRANCH_COLORS[i % BRANCH_COLORS.length]
}
function nodeW(title: string) {
  return Math.max(96, Math.min(200, title.length * 14 + 28))
}
function trimTitle(title: string) {
  return title.length > 12 ? title.slice(0, 12) + '…' : title || '未命名节点'
}

interface FlatRow {
  node: OutlineNode
  depth: number
  hasChildren: boolean
}

export function OutlineScreen() {
  const currentBookId = useProject((s) => s.currentBookId)
  const allOutlines = useProject((s) => s.outlines)
  const outlines = useMemo(
    () => allOutlines.filter((n) => n.bookId === currentBookId),
    [allOutlines, currentBookId]
  )
  const addOutline = useProject((s) => s.addOutline)
  const updateOutline = useProject((s) => s.updateOutline)
  const removeOutline = useProject((s) => s.removeOutline)
  const toggleOutline = useProject((s) => s.toggleOutline)
  const setAllCollapsed = useProject((s) => s.setAllOutlineCollapsed)
  const convertOutlineToStoryNode = useProject((s) => s.convertOutlineToStoryNode)

  const [mode, setMode] = useState<'outline' | 'mindmap' | 'nodes'>('outline')
  const [openNodeId, setOpenNodeId] = useState('')
  const [detailId, setDetailId] = useState('')
  const [detailOpen, setDetailOpen] = useState(false)
  const [renameId, setRenameId] = useState('')
  const [renameText, setRenameText] = useState('')
  const seededFor = useRef('')
  const singleTap = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastTap = useRef<{ id: string; t: number } | null>(null)

  useEffect(() => {
    if (!currentBookId) return
    if (seededFor.current === currentBookId) return
    seededFor.current = currentBookId
    setDetailId('')
    setDetailOpen(false)
    if (outlines.length === 0) addOutline(null, '主线剧情')
  }, [currentBookId, outlines.length, addOutline])

  useEffect(
    () => () => {
      if (singleTap.current) clearTimeout(singleTap.current)
    },
    []
  )

  const flatRows = useMemo<FlatRow[]>(() => {
    const out: FlatRow[] = []
    const walk = (nodes: OutlineNode[], depth: number) => {
      for (const n of [...nodes].sort((a, b) => a.order - b.order)) {
        const children = n.children ?? []
        out.push({ node: n, depth, hasChildren: children.length > 0 })
        if (!n.collapsed && children.length) walk(children, depth + 1)
      }
    }
    walk(buildTree(outlines), 0)
    return out
  }, [outlines])

  const layout = useMemo(
    () => layoutMindmap(outlines, { colWidth: 200, rowHeight: 56, originX: 28, originY: 38 }),
    [outlines]
  )
  const svgW = Math.max(layout.width, 320)
  const svgH = Math.max(layout.height, 300)

  const detailNode = outlines.find((n) => n.id === detailId) ?? null

  function openDetail(id: string) {
    setDetailId(id)
    setDetailOpen(true)
  }
  function addRoot() {
    const n = addOutline(null, '新节点')
    if (n) openDetail(n.id)
  }
  function addChild(parentId: string) {
    const parent = outlines.find((x) => x.id === parentId)
    if (parent?.collapsed) updateOutline(parentId, { collapsed: false })
    const n = addOutline(parentId, '子节点')
    if (n) openDetail(n.id)
  }
  function onDelete(id: string, title: string) {
    Alert.alert('删除节点', `确定删除「${title || '未命名'}」及其全部子节点？`, [
      { text: '取消', style: 'cancel' },
      {
        text: '删除',
        style: 'destructive',
        onPress: () => {
          removeOutline(id)
          setDetailOpen(false)
        },
      },
    ])
  }

  const posOf = (id: string) => layout.nodes.find((n) => n.id === id)

  function edgePath(from: string, to: string) {
    const a = posOf(from)
    const b = posOf(to)
    if (!a || !b) return ''
    const x1 = a.x + nodeW(a.title)
    const y1 = a.y
    const x2 = b.x
    const y2 = b.y
    const c = Math.max(30, (x2 - x1) / 2)
    return `M ${x1} ${y1} C ${x1 + c} ${y1}, ${x2 - c} ${y2}, ${x2} ${y2}`
  }

  function onNodePress(n: MindmapNode) {
    const now = Date.now()
    if (lastTap.current && lastTap.current.id === n.id && now - lastTap.current.t < 300) {
      // 双击：直接改名
      if (singleTap.current) clearTimeout(singleTap.current)
      lastTap.current = null
      setDetailId(n.id)
      setDetailOpen(false)
      setRenameId(n.id)
      setRenameText(n.title)
      return
    }
    lastTap.current = { id: n.id, t: now }
    if (singleTap.current) clearTimeout(singleTap.current)
    singleTap.current = setTimeout(() => {
      lastTap.current = null
      openDetail(n.id)
    }, 260)
  }

  function commitRename() {
    if (!renameId) return
    const v = renameText.trim()
    if (v) updateOutline(renameId, { title: v })
    setRenameId('')
  }

  return (
    <View style={styles.root}>
      <View style={styles.top}>
        <Segmented
          options={[
            { value: 'outline', label: '大纲' },
            { value: 'mindmap', label: '导图' },
            { value: 'nodes', label: '小说节点' },
          ]}
          value={mode}
          onChange={setMode}
        />
      </View>
      {mode !== 'nodes' ? (
        <View style={styles.toolbar}>
          <Btn label="+ 根节点" small kind="primary" onPress={addRoot} style={{ marginRight: 6 }} />
          <Btn label="全部展开" small onPress={() => setAllCollapsed(false)} style={{ marginRight: 6 }} />
          <Btn label="全部收起" small onPress={() => setAllCollapsed(true)} />
          <Text style={styles.tip}>
            {mode === 'mindmap' ? '单击节点看详情 · 双击直接改名 · 右侧角标展开/收起' : '点击节点编辑 · 点击箭头折叠展开'}
          </Text>
        </View>
      ) : null}

      {mode === 'nodes' ? (
        <StoryNodesPanel openNodeId={openNodeId} onConsumedOpenNode={() => setOpenNodeId('')} />
      ) : mode === 'outline' ? (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: spacing.md, paddingTop: 4 }}>
          {flatRows.map(({ node, depth, hasChildren }) => (
            <View
              key={node.id}
              style={[
                styles.olRow,
                { marginLeft: depth * 18 },
                detailId === node.id && { backgroundColor: colors.accentSoft },
              ]}
            >
              <Pressable
                onPress={() => hasChildren && toggleOutline(node.id)}
                hitSlop={8}
                style={styles.caret}
              >
                <Text style={styles.caretText}>{hasChildren ? (node.collapsed ? '▸' : '▾') : '·'}</Text>
              </Pressable>
              <Pressable style={{ flex: 1 }} onPress={() => openDetail(node.id)}>
                <Text style={styles.olTitle} numberOfLines={1}>
                  {node.title || '未命名节点'}
                </Text>
                {node.content ? (
                  <Text style={styles.olSub} numberOfLines={1}>
                    {node.content}
                  </Text>
                ) : null}
              </Pressable>
              <Btn label="+ 子" small onPress={() => addChild(node.id)} style={{ marginRight: 4 }} />
              <Pressable onPress={() => onDelete(node.id, node.title)} hitSlop={6} style={{ padding: 4 }}>
                <Text style={{ color: colors.danger, fontSize: 15 }}>×</Text>
              </Pressable>
            </View>
          ))}
          {!flatRows.length ? <EmptyHint>还没有大纲节点，点击「+ 根节点」开始。</EmptyHint> : null}
        </ScrollView>
      ) : (
        <ScrollView style={{ flex: 1 }} horizontal contentContainerStyle={{ minWidth: '100%' }}>
          <ScrollView contentContainerStyle={{ minHeight: '100%' }} nestedScrollEnabled>
            {layout.nodes.length ? (
              <Svg width={svgW} height={svgH}>
                {layout.edges.map((e, i) => (
                  <Path
                    key={`e-${i}`}
                    d={edgePath(e.from, e.to)}
                    stroke={branchColor(posOf(e.from)?.colorIndex ?? 0)}
                    strokeWidth={1.8}
                    strokeOpacity={0.65}
                    fill="none"
                  />
                ))}
                {layout.nodes.map((n) => {
                  const w = nodeW(n.title)
                  const col = branchColor(n.colorIndex)
                  const selected = detailId === n.id
                  return (
                    <G key={n.id} transform={`translate(${n.x}, ${n.y - 20})`}>
                      <Rect
                        width={w}
                        height={40}
                        rx={9}
                        fill={col}
                        fillOpacity={selected ? 0.24 : 0.12}
                        stroke={col}
                        strokeWidth={selected ? 2.4 : 1.2}
                        strokeDasharray={n.collapsed ? '5 3' : undefined}
                        onPress={() => onNodePress(n)}
                      />
                      <SvgText
                        x={12}
                        y={25}
                        fontSize={13}
                        fill={colors.text}
                        onPress={() => onNodePress(n)}
                      >
                        {trimTitle(n.title)}
                      </SvgText>
                      {n.hasChildren ? (
                        <G onPress={() => toggleOutline(n.id)}>
                          <Rect
                            x={w - (n.collapsed ? 6 : 4)}
                            y={9}
                            width={n.collapsed ? 32 : 22}
                            height={22}
                            rx={11}
                            fill={colors.panel}
                            stroke={col}
                            strokeWidth={1.4}
                          />
                          <SvgText
                            x={w + (n.collapsed ? 10 : 7)}
                            y={24}
                            textAnchor="middle"
                            fontSize={11}
                            fill={colors.text}
                            pointerEvents="none"
                          >
                            {n.collapsed ? `+${n.childCount}` : '−'}
                          </SvgText>
                        </G>
                      ) : null}
                    </G>
                  )
                })}
              </Svg>
            ) : (
              <View style={{ padding: spacing.lg }}>
                <EmptyHint>还没有大纲节点，点击「+ 根节点」开始。</EmptyHint>
              </View>
            )}
          </ScrollView>
        </ScrollView>
      )}

      <Sheet visible={detailOpen} title="节点详情" onClose={() => setDetailOpen(false)} maxHeight="82%">
        {detailNode ? (
          <>
            <Field
              label="节点标题"
              value={detailNode.title}
              onChangeText={(t) => updateOutline(detailNode.id, { title: t })}
              placeholder="节点标题"
            />
            <Field
              label="补充内容 / 细纲"
              value={detailNode.content}
              onChangeText={(t) => updateOutline(detailNode.id, { content: t })}
              placeholder="记录起因、冲突、转折、伏笔……"
              multiline
              inputStyle={{ minHeight: 150 }}
            />
            <View style={styles.rowBetween}>
              <Btn label="+ 添加子节点" small kind="primary" onPress={() => addChild(detailNode.id)} />
              <Btn
                label="删除此节点"
                small
                kind="danger"
                onPress={() => onDelete(detailNode.id, detailNode.title)}
              />
            </View>
            <View style={{ height: 8 }} />
            <Btn
              label="转为小说节点"
              kind="primary"
              onPress={() => {
                const r = convertOutlineToStoryNode(detailNode.id)
                if (r.node) {
                  setDetailOpen(false)
                  setMode('nodes')
                  setOpenNodeId(r.node.id)
                  if (r.existed) notice('该大纲节点已转换过', '已为你打开对应的小说节点，未重复创建。')
                } else if (!r.ok) {
                  notice('转换失败', r.error || '请稍后再试')
                }
              }}
              style={{ marginBottom: 8 }}
            />
            <Btn label="完成" onPress={() => setDetailOpen(false)} />
          </>
        ) : null}
      </Sheet>

      <Sheet visible={!!renameId} title="节点改名" onClose={() => setRenameId('')} maxHeight="50%">
        <Field label="节点名称" value={renameText} onChangeText={setRenameText} placeholder="输入节点名称" />
        <View style={styles.rowEnd}>
          <Btn label="取消" onPress={() => setRenameId('')} style={{ marginRight: 8 }} />
          <Btn label="保存" kind="primary" onPress={commitRename} />
        </View>
      </Sheet>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, width: '100%', minWidth: 0, backgroundColor: colors.bg },
  top: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: 6 },
  toolbar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingBottom: 6,
  },
  tip: { width: '100%', fontSize: 11, color: colors.textDim, marginTop: 4 },
  olRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: 6,
    paddingVertical: 6,
    marginBottom: 6,
  },
  caret: { width: 24, alignItems: 'center', paddingVertical: 4 },
  caretText: { fontSize: 14, color: colors.textDim },
  olTitle: { fontSize: 14, color: colors.text, fontWeight: '500' },
  olSub: { fontSize: 11, color: colors.textDim, marginTop: 1 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },
  rowEnd: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 8 },
})
