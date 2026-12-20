/** 取名器页：9 大分类 / 39 子分类，带逐字释义与整体寓意，支持收藏与一键复制。 */
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import * as Clipboard from 'expo-clipboard'
import { NAME_CATEGORIES, getCategory, type GeneratedName, type NameCategoryId } from '../core'
import { useProject } from '../store'
import { colors, radius, spacing } from '../theme'
import { Btn, Chip, EmptyHint, SectionTitle } from '../ui'
import { notice } from '../confirm'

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

  useEffect(
    () => () => {
      if (copyTimer.current) clearTimeout(copyTimer.current)
    },
    []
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
    setResults(rollNames(category, sub, gender, 6))
    setExpanded({})
  }, [category, subCategory, rollNames])

  function selectCategory(id: NameCategoryId) {
    setCategory(id)
    setSubCategory(getCategory(id).subCategories[0].id)
  }

  function reroll() {
    const gender = category === 'person' ? (subCategory as 'm' | 'f' | 'n') : 'n'
    setResults(rollNames(category, subCategory, gender, 6))
    setExpanded({})
  }

  function toggleExpand(full: string) {
    setExpanded((e) => ({ ...e, [full]: !e[full] }))
  }

  function isFav(full: string) {
    return favoriteNames.some((x) => x.full === full)
  }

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

      {results.map((n) => {
        const open = !!expanded[n.full]
        const fav = isFav(n.full)
        return (
          <Pressable key={n.full} style={[styles.card, open && { borderColor: colors.accent }]} onPress={() => toggleExpand(n.full)}>
            <View style={styles.cardHead}>
              <Text style={styles.name}>{n.full}</Text>
              <Text style={styles.tags}>
                {n.categoryLabel} · {n.subCategoryLabel}
              </Text>
              <View style={{ flex: 1 }} />
              <Pressable
                onPress={(e) => {
                  e.stopPropagation?.()
                  void copyText(n.full, n.full)
                }}
                hitSlop={8}
                accessibilityLabel={`复制${n.full}`}
                style={[styles.favBtn, { marginRight: 6 }, copied === n.full && { backgroundColor: colors.accentSoft, borderColor: colors.accent }]}
              >
                <Text style={{ fontSize: 12, color: copied === n.full ? colors.accent : colors.textDim }}>
                  {copied === n.full ? '已复制' : '复制'}
                </Text>
              </Pressable>
              <Pressable
                onPress={(e) => {
                  e.stopPropagation?.()
                  toggleFavorite(n)
                }}
                hitSlop={8}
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
      })}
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
              <Pressable onPress={() => toggleFavorite(n)} hitSlop={8} style={styles.favAction}>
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
  rollRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  dim: { fontSize: 11, color: colors.textDim, flex: 1 },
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
