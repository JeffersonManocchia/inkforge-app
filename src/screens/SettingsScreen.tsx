/** 设置页：全局统一的 AI 配置（BYOK）入口、当前配置摘要与本地存储说明。 */
import React from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { aiProviderPreset, isAiConfigured, useAi } from '../ai'
import { colors, radius, spacing } from '../theme'
import { Btn } from '../ui'

function maskKey(key: string): string {
  const k = key.trim()
  if (!k) return '未填写（本地 / 自定义接口可留空）'
  if (k.length <= 4) return '•'.repeat(k.length)
  return `••••••${k.slice(-4)}`
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue} numberOfLines={2}>
        {value || '—'}
      </Text>
    </View>
  )
}

export function SettingsScreen() {
  const config = useAi((s) => s.config)
  const configured = isAiConfigured(config)
  const preset = aiProviderPreset(config)
  const providerLabel = config.providerId === 'custom' ? '自定义接口' : (preset?.name ?? config.providerId)

  return (
    <View style={styles.root}>
      <View style={styles.top}>
        <Text style={styles.title}>设置</Text>
        <Text style={styles.subtitle}>AI 配置与本地存储</Text>
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.content}>
        <View style={styles.card} accessibilityLabel="AI 配置">
          <View style={styles.cardHead}>
            <Text style={styles.cardTitle}>AI 配置（BYOK）</Text>
            <View style={[styles.badge, configured ? styles.badgeOn : styles.badgeOff]}>
              <Text style={[styles.badgeText, configured ? { color: colors.success } : { color: colors.textDim }]}>
                {configured ? '已配置' : '未配置'}
              </Text>
            </View>
          </View>
          <Text style={styles.desc}>
            使用自己的 API Key 调用 OpenAI 兼容接口；配置一次后，节点完成度核对、AI 润色与 AI 续写等所有 AI 功能共用。
          </Text>

          {configured ? (
            <View style={styles.infoBox}>
              <InfoRow label="服务商" value={providerLabel} />
              <InfoRow label="接口地址" value={config.baseUrl} />
              <InfoRow label="模型" value={config.model} />
              <InfoRow label="API Key" value={maskKey(config.apiKey)} />
            </View>
          ) : (
            <View style={styles.warnBox}>
              <Text style={styles.warnText}>
                尚未配置：请填写 Base URL、模型 ID 与 API Key，并测试连接或直接保存。
              </Text>
            </View>
          )}

          <Btn
            label={configured ? '修改 AI 配置' : '配置 AI'}
            kind="primary"
            onPress={() => useAi.getState().openSheet()}
            accessibilityLabel="配置 AI"
          />
        </View>

        <View style={styles.card} accessibilityLabel="本地存储与隐私">
          <Text style={styles.cardTitle}>本地存储与隐私</Text>
          <Text style={styles.bullet}>• 作品草稿保存在本机，不会自动上传云端。</Text>
          <Text style={styles.bullet}>
            • AI 配置单独保存在本机独立存储里，不写入草稿，也不随草稿导出。
          </Text>
          <Text style={styles.bullet}>
            • 使用 AI 功能时，相关章节正文会直接发送到你配置的服务商接口，费用由服务商按实际用量计算。
          </Text>
        </View>

        <Text style={styles.foot}>墨铸 · 移动端 — 离线优先写作台</Text>
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, width: '100%', minWidth: 0, backgroundColor: colors.bg },
  top: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.xs },
  title: { fontSize: 20, fontWeight: '700', color: colors.text },
  subtitle: { fontSize: 11.5, color: colors.textDim, marginTop: 3 },
  content: { padding: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.xl },
  card: {
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  cardTitle: { fontSize: 14, fontWeight: '700', color: colors.text },
  badge: { borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2, borderWidth: 1 },
  badgeOn: { backgroundColor: '#e6f3ec', borderColor: '#b9dfcb' },
  badgeOff: { backgroundColor: colors.panel2, borderColor: colors.border },
  badgeText: { fontSize: 11, fontWeight: '600' },
  desc: { fontSize: 12, color: colors.textDim, lineHeight: 18, marginBottom: spacing.sm },
  infoBox: {
    backgroundColor: colors.panel2,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginBottom: spacing.md,
  },
  infoRow: { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 5 },
  infoLabel: { width: 64, fontSize: 12, color: colors.textDim },
  infoValue: { flex: 1, fontSize: 12.5, color: colors.text, lineHeight: 18 },
  warnBox: {
    backgroundColor: colors.accentSoft,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: spacing.md,
  },
  warnText: { fontSize: 12, color: colors.accent, lineHeight: 18 },
  bullet: { fontSize: 12, color: colors.textDim, lineHeight: 19, marginTop: 6 },
  foot: { fontSize: 11, color: colors.textDim, textAlign: 'center', marginTop: spacing.sm },
})
