/** 设置页：云端同步、全局统一的 AI 配置（BYOK）入口、Word 导出与本地存储说明。 */
import React, { useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { aiProviderPreset, isAiConfigured, useAi } from '../ai'
import { notice } from '../confirm'
import { selectCurrentBook, selectCurrentChapter, useProject } from '../store'
import { useSync } from '../sync'
import { colors, radius, spacing } from '../theme'
import { Btn } from '../ui'
import {
  exportBookWord,
  exportChapterWord,
  exportStoryNodesWord,
  type ExportResult,
} from '../wordExport'

function fmtSyncTime(ts: number): string {
  const d = new Date(ts)
  const p = (x: number) => String(x).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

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

  const book = useProject(selectCurrentBook)
  const chapter = useProject(selectCurrentChapter)
  const allStoryNodes = useProject((s) => s.storyNodes)
  const bookNodeCount = book ? allStoryNodes.filter((n) => n.bookId === book.id).length : 0
  const [exporting, setExporting] = useState<'' | 'chapter' | 'book' | 'nodes'>('')
  const [exportStatus, setExportStatus] = useState<{ ok: boolean; text: string } | null>(null)

  const syncUser = useSync((s) => s.user)
  const syncing = useSync((s) => s.syncing)
  const autoSync = useSync((s) => s.autoSync)
  const lastSyncAt = useSync((s) => s.lastSyncAt)
  const syncStatusText = useSync((s) => s.statusText)
  const syncSummary = useSync((s) => s.summary)
  const syncError = useSync((s) => s.lastError)

  async function runExport(kind: 'chapter' | 'book' | 'nodes') {
    if (exporting) return
    setExporting(kind)
    setExportStatus(null)
    let r: ExportResult
    try {
      if (kind === 'chapter') {
        r = chapter ? await exportChapterWord(chapter) : { ok: false, message: '当前没有打开的章节' }
      } else if (kind === 'book') {
        r = book ? await exportBookWord(book) : { ok: false, message: '当前没有打开的书' }
      } else {
        r = book ? await exportStoryNodesWord(book, allStoryNodes) : { ok: false, message: '当前没有打开的书' }
      }
    } catch (e) {
      r = { ok: false, message: e instanceof Error ? e.message : String(e) }
    }
    setExporting('')
    setExportStatus({ ok: r.ok, text: r.message })
    if (!r.ok) notice('导出失败', r.message)
  }

  return (
    <View style={styles.root}>
      <View style={styles.top}>
        <Text style={styles.title}>设置</Text>
        <Text style={styles.subtitle}>云同步、AI 配置与本地存储</Text>
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.content}>
        <View style={styles.card} accessibilityLabel="云端同步">
          <View style={styles.cardHead}>
            <Text style={styles.cardTitle}>云端同步</Text>
            <View style={[styles.badge, syncUser ? styles.badgeOn : styles.badgeOff]}>
              <Text style={[styles.badgeText, syncUser ? { color: colors.success } : { color: colors.textDim }]}>
                {syncUser ? '已登录' : '未登录'}
              </Text>
            </View>
          </View>

          {syncUser ? (
            <>
              <Text style={styles.desc}>
                与桌面端按条目双向同步作品与设定；两端同时改动同一项时保留较新版本，另一方另存为「云端冲突副本」。
              </Text>
              <View style={styles.infoBox}>
                <InfoRow label="账号" value={syncUser.email || syncUser.name || syncUser.id.slice(0, 8)} />
                <InfoRow label="上次同步" value={lastSyncAt ? fmtSyncTime(lastSyncAt) : '尚未同步'} />
                <InfoRow label="状态" value={syncStatusText} />
                {syncSummary ? (
                  <InfoRow
                    label="上次结果"
                    value={`上传 ${syncSummary.pushed} 项 · 更新 ${syncSummary.applied} 项${
                      syncSummary.conflicts ? ` · 冲突 ${syncSummary.conflicts} 个` : ''
                    }`}
                  />
                ) : null}
              </View>
              <View style={styles.syncBtns}>
                <Btn
                  label={syncing ? '正在同步…' : '立即同步'}
                  kind="primary"
                  disabled={syncing}
                  onPress={() => {
                    void useSync.getState().syncNow()
                  }}
                  accessibilityLabel="立即同步"
                  style={{ marginRight: 8 }}
                />
                <Btn
                  label="退出登录"
                  small
                  disabled={syncing}
                  onPress={() => {
                    void useSync.getState().signOut()
                  }}
                  accessibilityLabel="退出云端登录"
                />
              </View>
              <Pressable
                onPress={() => useSync.getState().setAutoSync(!autoSync)}
                accessibilityRole="switch"
                accessibilityState={{ checked: autoSync }}
                accessibilityLabel="自动同步"
                style={styles.switchRow}
              >
                <View style={[styles.checkbox, autoSync && styles.checkboxOn]}>
                  <Text style={styles.checkMark}>{autoSync ? '✓' : ''}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.switchTitle}>自动同步</Text>
                  <Text style={styles.switchHint}>本地改动后自动上传，回到前台时自动拉取云端变更；关闭后仅手动同步。</Text>
                </View>
              </Pressable>
              {syncError ? (
                <Text style={styles.syncError} accessibilityLabel="同步错误">
                  最近错误：{syncError}
                </Text>
              ) : null}
            </>
          ) : (
            <>
              <Text style={styles.desc}>
                登录后可在手机与电脑间同步作品与设定（书与卷章正文、人物、关系、大纲、小说节点、灵感、时光机、收藏名、自定义预设与写作设置），冲突自动保留副本。
              </Text>
              <Btn
                label="登录云端"
                kind="primary"
                onPress={() => useSync.getState().openSheet()}
                accessibilityLabel="登录云端"
              />
              <Text style={styles.syncHint}>未登录时作品只保存在本机，不会上传云端。</Text>
            </>
          )}
        </View>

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

        <View style={styles.card} accessibilityLabel="Word 导出">
          <Text style={styles.cardTitle}>Word 导出（.docx）</Text>
          <Text style={styles.desc}>
            采用内置「起点标准」排版（宋体小四、1.5 倍行距、首行缩进两字，保留正文粗体 / 斜体 / 下划线 / 颜色 / 字体）。
            原生端生成后调起系统分享面板，可另存到文件或发送给其它应用；Web 端直接下载。
          </Text>
          <View style={styles.exportBtns}>
            <Btn
              label={exporting === 'chapter' ? '正在导出…' : '导出本章 Word'}
              small
              kind="primary"
              disabled={!chapter || !!exporting}
              onPress={() => runExport('chapter')}
              accessibilityLabel="导出本章 Word"
              style={{ marginRight: 6, marginBottom: 6 }}
            />
            <Btn
              label={exporting === 'book' ? '正在导出…' : '导出全书 Word'}
              small
              kind="primary"
              disabled={!book || !!exporting}
              onPress={() => runExport('book')}
              accessibilityLabel="导出全书 Word"
              style={{ marginRight: 6, marginBottom: 6 }}
            />
            <Btn
              label={exporting === 'nodes' ? '正在导出…' : '导出节点细纲 Word'}
              small
              disabled={!bookNodeCount || !!exporting}
              onPress={() => runExport('nodes')}
              accessibilityLabel="导出节点细纲 Word"
              style={{ marginBottom: 6 }}
            />
          </View>
          <Text style={styles.exportMeta}>
            {book
              ? `当前书《${book.title}》：本章${chapter ? `「${chapter.title}」` : '无'} · 小说节点 ${bookNodeCount} 个`
              : '当前没有打开的书'}
          </Text>
          {exportStatus ? (
            <Text
              style={[styles.exportStatus, !exportStatus.ok && { color: '#8a5a1f' }]}
              accessibilityLabel="导出状态"
            >
              {exportStatus.text}
            </Text>
          ) : null}
        </View>

        <View style={styles.card} accessibilityLabel="本地存储与隐私">
          <Text style={styles.cardTitle}>本地存储与隐私</Text>
          <Text style={styles.bullet}>
            • 作品草稿默认只保存在本机；只有在你登录云端账号并开启同步后，才会同步到云端。
          </Text>
          <Text style={styles.bullet}>
            • AI 配置单独保存在本机独立存储里，不写入草稿，也不随草稿导出或同步。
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
  exportBtns: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 2 },
  exportMeta: { fontSize: 11.5, color: colors.textDim, lineHeight: 17, marginBottom: 4 },
  exportStatus: { fontSize: 12, color: colors.success, lineHeight: 18, marginTop: 2 },
  syncBtns: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', marginTop: 2 },
  switchRow: { flexDirection: 'row', alignItems: 'flex-start', marginTop: spacing.md },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.panel2,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
    marginTop: 1,
  },
  checkboxOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  checkMark: { color: colors.white, fontSize: 12, fontWeight: '700', lineHeight: 16 },
  switchTitle: { fontSize: 13, fontWeight: '600', color: colors.text },
  switchHint: { fontSize: 11, color: colors.textDim, lineHeight: 16, marginTop: 2 },
  syncHint: { fontSize: 11, color: colors.textDim, lineHeight: 16, marginTop: spacing.sm },
  syncError: { fontSize: 11.5, color: colors.danger, lineHeight: 17, marginTop: spacing.sm },
  foot: { fontSize: 11, color: colors.textDim, textAlign: 'center', marginTop: spacing.sm },
})
