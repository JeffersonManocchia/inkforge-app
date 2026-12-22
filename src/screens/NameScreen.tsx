/** 取名器页：9 大分类 / 39 子分类，带逐字释义与整体寓意，支持收藏与一键复制；可按当前分类调用 AI 取名（BYOK）。 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import * as Clipboard from 'expo-clipboard'
import { NAME_CATEGORIES, getCategory, type GeneratedName, type NameCategoryId } from '../core'
import { isAiConfigured, useAi } from '../ai'
import { askAiNames } from '../aiNaming'
import { isAbortError } from '../aiWriting'
import { notice } from '../confirm'
import { useProject } from '../store'
import { colors, radius, spacing } from '../theme'
import { Btn, Chip, EmptyHint, SectionTitle } from '../ui'

/** 本地「换一批」与 AI 取名使用同一数量，便于对照 */
const NAME_BATCH = 6

function isAiName(n: GeneratedName): boolean {
  return !!n.tags?.includes('AI')
}

/** 名字卡片：点击展开逐段释义与整体寓意；右上角可复制、收藏。本地与 AI 结果共用。 */
function NameCard({
  n,
  open,
  fav,
  copied,
  onToggle,
  onCopy,
  onFav,
}: {
  n: GeneratedName
  open: boolean
  fav: boolean
  copied: boolean
  onToggle: () => void
  onCopy: () => void
  onFav: () => void
}) {
  return (
    <Pressable style={[styles.card, open && { borderColor: colors.accent }]} onPress={onToggle}>
      <View style={styles.cardHead}>
        <Text style={styles.name}>{n.full}</Text>
        <Text style={styles.tags}>
          {n.categoryLabel} · {n.subCategoryLabel}
          {isAiName(n) ? ' · AI' : ''}
        </Text>
        <View style={{ flex: 1 }} />
        <Pressable
          onPress={(e) => {
            e.stopPropagation?.()
            onCopy()
          }}
          hitSlop={8}
          accessibilityLabel={`复制${n.full}`}
          style={[styles.favBtn, { marginRight: 6 }, copied && { backgroundColor: colors.accentSoft, borderColor: colors.accent }]}
        >
          <Text style={{ fontSize: 12, color: copied ? colors.accent : colors.textDim }}>{copied ? '已复制' : '复制'}</Text>
        </Pressable>
        <Pressable
          onPress={(e) => {
            e.stopPropagation?.()
            onFav()
          }}
          hitSlop={8}
          accessibilityLabel={`${fav ? '取消收藏' : '收藏'}${n.full}`}
          style={[styles.favBtn, fav && { backgroundColor: colors.accentSoft, borderColor: colors.accent }]}
        >
          <Text style={{ fontSize: 12, color: fav ? colors.accent : colors.textDim }}>{fav ? '已收藏' : '收藏'}</Text>
        </Pressable>
      </View>

      {open ? (
        <View style={{ marginTop: 8 }}>
          {n.parts.map((p, i) => (
            <View key={i} style={styles.partRow}>
              <View style={styles.partRole}>
                <Text style={styles.partRoleText}>{p.role}</Text>
              </View>
              <Text style={styles.partText}>
                <Text style={{ fontWeight: '700', color: colors.text }}>{p.text}</Text>
                {'  '}
                {p.note}
              </Text>
            </View>
          ))}
          <Text style={styles.meaning}>{n.summary || n.meaning}</Text>
        </View>
      ) : (
        <Text style={styles.collapsedHint}>点击展开寓意与逐字释义</Text>
      )}
    </Pressable>
  )
}

export function NameScreen() {
  const rollNames = useProject((s) => s.rollNames)
  const favoriteNames = useProject((s) => s.favoriteNames)
  const toggleFavorite = useProject((s) => s.toggleFavorite)

  const [category, setCategory] = useState<NameCategoryId>('person')
  const [subCategory, setSubCategory] = useState('n')
  const [results, setResults] = useState<GeneratedName[]>([])
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [favoritesOpen, setFavoritesOpen] = useState(false)
  const [copied, setCopied] = useState('')
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // AI 取名（手动触发、按当前分类）：加载 / 错误 / 上次结果模型与用时
  const [aiNames, setAiNames] = useState<GeneratedName[]>([])
  const [aiExpanded, setAiExpanded] = useState<Record<string, boolean>>({})
  const [aiLoading, setAiLoading] = useState(false)
  const [aiError, setAiError] = useState('')
  const [aiMeta, setAiMeta] = useState<{ model: string; elapsedMs: number } | null>(null)
  const aiSeqRef = useRef(0)
  const aiAbortRef = useRef<AbortController | null>(null)

  // 取消进行中的 AI 取名：中止请求、作废回调，并立即退出加载态（结果区为空时自动收起）
  const cancelAi = useCallback(() => {
    aiSeqRef.current++
    aiAbortRef.current?.abort()
    aiAbortRef.current = null
    setAiLoading(false)
  }, [])

  const resetAi = useCallback(() => {
    cancelAi()
    setAiLoading(false)
    setAiError('')
    setAiNames([])
    setAiMeta(null)
    setAiExpanded({})
  }, [cancelAi])

  useEffect(
    () => () => {
      if (copyTimer.current) clearTimeout(copyTimer.current)
      cancelAi()
    },
    [cancelAi]
  )

  /** 复制到系统剪贴板；copied 记录刚复制的内容键用于按钮短暂提示「已复制」。 */
  async function copyText(key: string, text: string) {
    if (!text) return
    try {
      await Clipboard.setStringAsync(text)
      setCopied(key)
      if (copyTimer.current) clearTimeout(copyTimer.current)
      copyTimer.current = setTimeout(() => setCopied(''), 1500)
    } catch {
      notice('复制失败', '当前环境无法访问剪贴板，可长按文字手动选择复制。')
    }
  }

  const cat = useMemo(() => getCategory(category), [category])

  useEffect(() => {
    const catDef = getCategory(category)
    const sub = catDef.subCategories.some((s) => s.id === subCategory) ? subCategory : catDef.subCategories[0].id
    const gender = category === 'person' ? (sub as 'm' | 'f' | 'n') : 'n'
    setResults(rollNames(category, sub, gender, NAME_BATCH))
    setExpanded({})
    // 分类或子分类变化：上一条分类的 AI 结果不再适用，取消进行中的请求并清空
    resetAi()
  }, [category, subCategory, rollNames, resetAi])

  function selectCategory(id: NameCategoryId) {
    setCategory(id)
    setSubCategory(getCategory(id).subCategories[0].id)
  }

  function reroll() {
    const gender = category === 'person' ? (subCategory as 'm' | 'f' | 'n') : 'n'
    setResults(rollNames(category, subCategory, gender, NAME_BATCH))
    setExpanded({})
  }

  function toggleExpand(full: string) {
    setExpanded((e) => ({ ...e, [full]: !e[full] }))
  }

  function toggleAiExpand(full: string) {
    setAiExpanded((e) => ({ ...e, [full]: !e[full] }))
  }

  function isFav(full: string) {
    return favoriteNames.some((x) => x.full === full)
  }

  /** 未配置 AI 时提示并弹出全局 AI 设置弹层（与码字页 AI 润色 / 续写一致）。 */
  function ensureAiReady(): boolean {
    if (isAiConfigured(useAi.getState().config)) return true
    notice('AI 尚未配置', '请先填写并保存 AI 配置（Base URL / 模型 / API Key）后再使用 AI 取名；也可从底部「设置」进入。')
    useAi.getState().openSheet()
    return false
  }

  /** AI 取名：按当前分类 / 子分类生成与本地同数量的名字；避开本地当前批次、收藏与已有 AI 名字。 */
  async function runAiNames() {
    if (!ensureAiReady()) return
    cancelAi()
    const seq = ++aiSeqRef.current
    const ac = new AbortController()
    aiAbortRef.current = ac
    setAiLoading(true)
    setAiError('')
    setAiNames([])
    setAiMeta(null)
    setAiExpanded({})
    const localNames = results.map((n) => n.full)
    const existing = [...localNames, ...aiNames.map((n) => n.full), ...favoriteNames.map((n) => n.full)]
    try {
      const res = await askAiNames(
        {
          category,
          subCategory,
          count: NAME_BATCH,
          existing,
          examples: localNames.slice(0, 4),
        },
        ac.signal
      )
      if (seq !== aiSeqRef.current) return
      setAiNames(res.names)
      setAiMeta({ model: res.model, elapsedMs: res.elapsedMs })
    } catch (e) {
      if (seq !== aiSeqRef.current || isAbortError(e)) return
      setAiError(e instanceof Error ? e.message : 'AI 取名失败')
    } finally {
      if (seq === aiSeqRef.current) {
        setAiLoading(false)
        aiAbortRef.current = null
      }
    }
  }

  const aiSubLabel = cat.subCategories.find((s) => s.id === subCategory)?.label ?? ''
  const aiVisible = aiLoading || !!aiError || aiNames.length > 0

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 6, flexGrow: 0 }}>
        <View style={{ flexDirection: 'row' }}>
          {NAME_CATEGORIES.map((c) => (
            <Chip key={c.id} label={c.label} active={category === c.id} onPress={() => selectCategory(c.id)} />
          ))}
        </View>
      </ScrollView>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 6, flexGrow: 0 }}>
        <View style={{ flexDirection: 'row' }}>
          {cat.subCategories.map((s) => (
            <Chip key={s.id} label={s.label} active={subCategory === s.id} onPress={() => setSubCategory(s.id)} />
          ))}
        </View>
      </ScrollView>

      <Text style={styles.hint}>{cat.hint}</Text>

      <View style={styles.rollRow}>
        <Btn label="换一批" kind="primary" onPress={reroll} style={{ marginRight: 8 }} />
        <Btn
          label={aiLoading ? 'AI 生成中…' : 'AI 取名'}
          small
          disabled={aiLoading}
          onPress={() => void runAiNames()}
          style={{ marginRight: 8 }}
          accessibilityLabel="AI 取名"
        />
        {results.length ? (
          <Btn
            label={copied === '__batch__' ? '已复制本批' : '复制本批'}
            small
            onPress={() => void copyText('__batch__', results.map((n) => n.full).join('、'))}
            style={{ marginRight: 8 }}
          />
        ) : null}
        <Text style={styles.dim}>点击名字卡片看释义；卡片右上角可复制单个名字</Text>
      </View>

      {aiVisible ? (
        <View style={styles.aiBlock} accessibilityLabel="AI 取名结果">
          <View style={styles.aiHead}>
            <Text style={styles.aiTitle}>AI 取名{aiNames.length ? `（${aiNames.length}）` : ''}</Text>
            <View style={styles.aiTag}>
              <Text style={styles.aiTagText}>AI</Text>
            </View>
            <View style={{ flex: 1 }} />
            {aiLoading ? (
              <Btn label="取消" small kind="ghost" onPress={cancelAi} accessibilityLabel="取消 AI 取名" />
            ) : (
              <Btn label="重新生成" small onPress={() => void runAiNames()} accessibilityLabel="重新生成 AI 名字" />
            )}
          </View>
          {aiLoading ? (
            <Text style={styles.aiHint}>
              正在按「{cat.label} · {aiSubLabel}」生成 {NAME_BATCH} 个名字，首次或较慢的模型可能需要几秒…
            </Text>
          ) : null}
          {aiError ? (
            <View style={styles.aiErrorBox} accessibilityLabel="AI 取名失败">
              <Text style={styles.aiErrorText}>{aiError}</Text>
              <View style={{ flexDirection: 'row', marginTop: 8 }}>
                <Btn label="重试" small onPress={() => void runAiNames()} style={{ marginRight: 8 }} accessibilityLabel="重试 AI 取名" />
                <Btn label="AI 设置" small onPress={() => useAi.getState().openSheet()} accessibilityLabel="打开 AI 设置" />
              </View>
            </View>
          ) : null}
          {!aiLoading && !aiError && aiMeta ? (
            <Text style={styles.aiHint}>
              模型 {aiMeta.model} · 用时 {(aiMeta.elapsedMs / 1000).toFixed(1)} 秒 · 点击卡片看释义，可复制或收藏
            </Text>
          ) : null}
          {!aiLoading
            ? aiNames.map((n) => (
                <NameCard
                  key={`ai-${n.full}`}
                  n={n}
                  open={!!aiExpanded[n.full]}
                  fav={isFav(n.full)}
                  copied={copied === `ai:${n.full}`}
                  onToggle={() => toggleAiExpand(n.full)}
                  onCopy={() => void copyText(`ai:${n.full}`, n.full)}
                  onFav={() => toggleFavorite(n)}
                />
              ))
            : null}
        </View>
      ) : null}

      {results.length ? (
        <View style={styles.localHead}>
          <Text style={styles.localTitle}>本地取名（{results.length}）</Text>
          <Text style={styles.tags}>本地词库生成 · 不消耗 AI 额度</Text>
        </View>
      ) : null}
      {results.map((n) => (
        <NameCard
          key={n.full}
          n={n}
          open={!!expanded[n.full]}
          fav={isFav(n.full)}
          copied={copied === n.full}
          onToggle={() => toggleExpand(n.full)}
          onCopy={() => void copyText(n.full, n.full)}
          onFav={() => toggleFavorite(n)}
        />
      ))}
      {!results.length ? <EmptyHint>点击「换一批」生成名字。</EmptyHint> : null}

      <SectionTitle
        right={
          <Btn
            label={favoritesOpen ? '收起' : `展开（${favoriteNames.length}）`}
            small
            kind="ghost"
            onPress={() => setFavoritesOpen((v) => !v)}
          />
        }
      >
        我的收藏（{favoriteNames.length}）
      </SectionTitle>
      {favoritesOpen ? (
        favoriteNames.length ? (
          favoriteNames.map((n) => (
            <View key={n.full} style={styles.favRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.favName}>
                  {n.full}
                  <Text style={styles.tags}>
                    {'  '}
                    {n.categoryLabel} · {n.subCategoryLabel}
                    {isAiName(n) ? ' · AI' : ''}
                  </Text>
                </Text>
                <Text style={styles.favMeaning} numberOfLines={2}>
                  {n.summary || n.meaning}
                </Text>
              </View>
              <Pressable
                onPress={() => void copyText(`fav:${n.full}`, n.full)}
                hitSlop={8}
                accessibilityLabel={`复制收藏${n.full}`}
                style={styles.favAction}
              >
                <Text style={{ color: colors.accent, fontSize: 12 }}>{copied === `fav:${n.full}` ? '已复制' : '复制'}</Text>
              </Pressable>
              <Pressable onPress={() => toggleFavorite(n)} hitSlop={8} style={styles.favAction} accessibilityLabel={`移除收藏${n.full}`}>
                <Text style={{ color: colors.danger, fontSize: 12 }}>移除</Text>
              </Pressable>
            </View>
          ))
        ) : (
          <EmptyHint>还没有收藏的名字。点击结果卡片右上角「收藏」即可保存到这里。</EmptyHint>
        )
      ) : null}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, paddingTop: spacing.sm, paddingBottom: 30, width: '100%' },
  hint: { fontSize: 12, color: colors.textDim, lineHeight: 18, marginBottom: 8 },
  rollRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 },
  dim: { fontSize: 11, color: colors.textDim, flex: 1, minWidth: 120 },
  aiBlock: {
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.accent,
    borderRadius: radius.md,
    padding: 10,
    marginBottom: 10,
  },
  aiHead: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  aiTitle: { fontSize: 13, fontWeight: '700', color: colors.text, marginRight: 6 },
  aiTag: {
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    paddingHorizontal: 7,
    paddingVertical: 1,
    marginRight: 6,
  },
  aiTagText: { fontSize: 10, color: colors.white, fontWeight: '700' },
  aiHint: { fontSize: 11, color: colors.textDim, lineHeight: 17, marginBottom: 6 },
  aiErrorBox: {
    backgroundColor: '#fdf1e3',
    borderWidth: 1,
    borderColor: '#efcf9f',
    borderRadius: radius.sm,
    padding: 8,
    marginBottom: 4,
  },
  aiErrorText: { fontSize: 12, color: '#8a5a1f', lineHeight: 18 },
  localHead: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', marginTop: 2, marginBottom: 6 },
  localTitle: { fontSize: 13, fontWeight: '700', color: colors.text, marginRight: 6 },
  card: {
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 12,
    marginBottom: 8,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  name: { fontSize: 18, fontWeight: '700', color: colors.text, marginRight: 8 },
  tags: { fontSize: 11, color: colors.textDim },
  favBtn: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  collapsedHint: { fontSize: 11, color: colors.textDim, marginTop: 6 },
  partRow: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 5 },
  partRole: {
    backgroundColor: colors.accentSoft,
    borderRadius: 5,
    paddingHorizontal: 6,
    paddingVertical: 2,
    marginRight: 6,
    marginTop: 1,
  },
  partRoleText: { fontSize: 10, color: colors.accent, fontWeight: '600' },
  partText: { flex: 1, fontSize: 12, color: colors.textDim, lineHeight: 18 },
  meaning: { fontSize: 12, color: colors.text, lineHeight: 19, marginTop: 4 },
  favRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    padding: 10,
    marginBottom: 6,
  },
  favName: { fontSize: 14, fontWeight: '700', color: colors.text },
  favMeaning: { fontSize: 11, color: colors.textDim, marginTop: 3, lineHeight: 16 },
  favAction: { paddingLeft: 10, paddingVertical: 2 },
})
