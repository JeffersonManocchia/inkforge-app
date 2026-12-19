/** 人物页：人物卡片（含角色重要性）+ 关系图与关系管理。 */
import React, { useEffect, useMemo, useState } from 'react'
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native'
import Svg, { Circle, Line, Text as SvgText } from 'react-native-svg'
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
  const [zoom, setZoom] = useState(1)

  const { width } = useWindowDimensions()
  const graphW = Math.max(280, width - spacing.md * 2)
  const graphH = 400

  useEffect(() => {
    setExpandedId('')
    setSelectedChar('')
    setRelOpen(false)
  }, [currentBookId])

  const sorted = useMemo(() => sortCharactersByImportance(characters), [characters])
  const layout = useMemo(
    () => layoutGraph(characters, relations, { cx: 500, cy: 340, radius: 220, iterations: 60 }),
    [characters, relations]
  )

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

  const vw = 1000 / zoom
  const vh = 680 / zoom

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
            <Btn label="－" small onPress={() => setZoom((z) => Math.max(0.5, +(z - 0.2).toFixed(2)))} style={{ marginRight: 6 }} />
            <Btn label="＋" small onPress={() => setZoom((z) => Math.min(2.4, +(z + 0.2).toFixed(2)))} style={{ marginRight: 6 }} />
            <Btn label="重置" small onPress={() => setZoom(1)} style={{ marginRight: 8 }} />
            <Text style={styles.dim}>缩放 {Math.round(zoom * 100)}% · 点击节点可查看</Text>
          </View>
          <View style={styles.graphBox}>
            {layout.nodes.length ? (
              <Svg width={graphW} height={graphH} viewBox={`${500 - vw / 2} ${340 - vh / 2} ${vw} ${vh}`}>
                {layout.edges.map((e) => {
                  const a = layout.nodes.find((n) => n.id === e.from)
                  const b = layout.nodes.find((n) => n.id === e.to)
                  if (!a || !b) return null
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
                  const a = layout.nodes.find((n) => n.id === e.from)
                  const b = layout.nodes.find((n) => n.id === e.to)
                  if (!a || !b) return null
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
                  const selected = selectedChar === n.id
                  return (
                    <React.Fragment key={n.id}>
                      <Circle
                        cx={n.x}
                        cy={n.y}
                        r={n.radius}
                        fill={n.color}
                        stroke={selected ? colors.accent : colors.panel}
                        strokeWidth={selected ? 4 : 2}
                        onPress={() => setSelectedChar(n.id)}
                      />
                      <SvgText
                        x={n.x}
                        y={n.y + 4}
                        textAnchor="middle"
                        fontSize={n.radius >= 27 ? 12 : 10}
                        fill={colors.white}
                        pointerEvents="none"
                      >
                        {n.name.slice(0, n.importance === '龙套' ? 1 : 2)}
                      </SvgText>
                      <SvgText
                        x={n.x}
                        y={n.y + n.radius + 16}
                        textAnchor="middle"
                        fontSize={11}
                        fill={colors.text}
                        pointerEvents="none"
                      >
                        {n.name}
                      </SvgText>
                      {n.importance ? (
                        <SvgText
                          x={n.x}
                          y={n.y + n.radius + 29}
                          textAnchor="middle"
                          fontSize={10}
                          fill={colors.textDim}
                          pointerEvents="none"
                        >
                          {n.importance}
                        </SvgText>
                      ) : null}
                    </React.Fragment>
                  )
                })}
              </Svg>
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
  graphBox: {
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
  },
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
