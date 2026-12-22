/**
 * AI 设置弹层（BYOK）：选择内置 OpenAI 兼容服务商或自定义接口，填写 Base URL / 模型 / API Key；
 * 支持「测试连接并拉取模型」与保存（密钥仅存本机，不写入草稿）。
 */
import React, { useEffect, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { AI_PROVIDERS, chatEndpointFor } from '../core'
import { aiFetchModels, useAi, type AiConfig } from '../ai'
import { colors, radius, spacing } from '../theme'
import { Btn, Chip, Field } from '../ui'
import { Sheet } from './Sheet'

export function AiSheet({
  visible,
  onClose,
  onSaved,
}: {
  visible: boolean
  onClose: () => void
  onSaved?: () => void
}) {
  const [providerId, setProviderId] = useState('deepseek')
  const [baseUrl, setBaseUrl] = useState('')
  const [model, setModel] = useState('')
  const [apiKey, setApiKey] = useState('')
  const [models, setModels] = useState<string[]>([])
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState<'' | 'test' | 'save'>('')

  useEffect(() => {
    if (!visible) return
    const cfg = useAi.getState().config
    setProviderId(cfg.providerId)
    setBaseUrl(cfg.baseUrl)
    setModel(cfg.model)
    setApiKey(cfg.apiKey)
    setModels([])
    setNotice('')
    setBusy('')
    if (!useAi.getState().loaded) void useAi.getState().load()
  }, [visible])

  const preset = AI_PROVIDERS.find((p) => p.id === providerId) ?? null
  const quickModels = models.length ? models : (preset?.models ?? [])
  const shownModels = quickModels.slice(0, 18)

  function draftConfig(): AiConfig {
    return {
      providerId,
      baseUrl: baseUrl.trim(),
      model: model.trim(),
      apiKey: apiKey.trim(),
    }
  }

  function pickProvider(id: string) {
    setNotice('')
    setModels([])
    setProviderId(id)
    if (id === 'custom') {
      // 从预设切到自定义时清空预设地址，避免误用；已是自定义则保留已填内容
      if (providerId !== 'custom') {
        setBaseUrl('')
        setModel('')
        setApiKey('')
      }
      return
    }
    const p = AI_PROVIDERS.find((x) => x.id === id)
    if (p) {
      setBaseUrl(p.baseUrl)
      setModel(p.defaultModel)
      if (providerId !== id) setApiKey('')
    }
  }

  async function testConnection() {
    if (busy) return
    const cfg = draftConfig()
    if (!chatEndpointFor(cfg.baseUrl)) {
      setNotice('Base URL 无效：请填写 http:// 或 https:// 开头的接口地址。')
      return
    }
    setBusy('test')
    setNotice('正在连接并拉取模型列表…')
    try {
      const list = await aiFetchModels(cfg)
      setModels(list)
      if (list.length) {
        setNotice(`连接成功：获取到 ${list.length} 个模型，点下方模型即可填入。`)
        if (!cfg.model) setModel(list[0])
      } else {
        setNotice('连接成功，但接口没有返回模型，请手动填写模型 ID。')
      }
    } catch (e) {
      setNotice(e instanceof Error ? `连接失败：${e.message}` : '连接失败')
    } finally {
      setBusy('')
    }
  }

  async function save() {
    if (busy) return
    const cfg = draftConfig()
    if (!chatEndpointFor(cfg.baseUrl)) {
      setNotice('Base URL 无效：请填写 http:// 或 https:// 开头的接口地址。')
      return
    }
    if (!cfg.model) {
      setNotice('请填写模型 ID（可先点「测试连接并拉取模型」再选）。')
      return
    }
    if (preset?.requiresKey && !cfg.apiKey) {
      setNotice('该服务商需要 API Key，请填写后再保存（本地 Ollama 可选「自定义」并留空 Key）。')
      return
    }
    setBusy('save')
    try {
      await useAi.getState().save(cfg)
      onSaved?.()
      onClose()
    } catch (e) {
      setNotice(e instanceof Error ? `保存失败：${e.message}` : '保存失败')
    } finally {
      setBusy('')
    }
  }

  return (
    <Sheet visible={visible} title="AI 设置（BYOK）" onClose={onClose} maxHeight="90%">
      <Text style={styles.hint}>
        使用自己的 API Key 调用 OpenAI 兼容接口（对话补全）。密钥只保存在本机独立存储里，不写入草稿、不随草稿导出或同步。
      </Text>

      {notice ? (
        <View style={styles.notice}>
          <Text style={styles.noticeText}>{notice}</Text>
        </View>
      ) : null}

      <Text style={styles.label}>服务商</Text>
      <View style={styles.chipWrap}>
        {AI_PROVIDERS.map((p) => (
          <Chip
            key={p.id}
            label={p.short}
            active={providerId === p.id}
            onPress={() => pickProvider(p.id)}
            style={{ marginRight: 6, marginBottom: 6 }}
          />
        ))}
        <Chip
          label="自定义"
          active={providerId === 'custom'}
          onPress={() => pickProvider('custom')}
          style={{ marginRight: 6, marginBottom: 6 }}
        />
      </View>
      {preset ? (
        <Text style={styles.tip}>
          {preset.name} 默认地址：{preset.baseUrl} · 默认模型：{preset.defaultModel}
          {preset.requiresKey ? ' · 需要 API Key' : ' · 无需 API Key'}
        </Text>
      ) : (
        <Text style={styles.tip}>自定义：任意 OpenAI 兼容接口，Base URL 通常以 /v1 结尾；API Key 可留空。</Text>
      )}

      <Field label="Base URL" value={baseUrl} onChangeText={setBaseUrl} placeholder="https://api.example.com/v1" />
      <Field
        label="模型 ID"
        value={model}
        onChangeText={setModel}
        placeholder={preset?.defaultModel || '例如 deepseek-chat'}
      />
      {shownModels.length ? (
        <>
          <Text style={styles.label}>
            {models.length ? `接口返回的模型（${models.length}）` : '预设常用模型'}
          </Text>
          <View style={styles.chipWrap}>
            {shownModels.map((m) => (
              <Chip
                key={m}
                label={m}
                active={model.trim() === m}
                onPress={() => setModel(m)}
                style={{ marginRight: 6, marginBottom: 6 }}
              />
            ))}
          </View>
          {models.length > shownModels.length ? (
            <Text style={styles.tip}>仅显示前 {shownModels.length} 个，其余可直接在「模型 ID」里手动填写。</Text>
          ) : null}
        </>
      ) : null}
      <Field
        label="API Key"
        value={apiKey}
        onChangeText={setApiKey}
        placeholder="sk-…（本地 Ollama / 自定义接口可留空）"
        secureTextEntry
      />

      <View style={styles.actions}>
        <Btn
          label={busy === 'test' ? '正在连接…' : '测试连接并拉取模型'}
          small
          disabled={!!busy}
          onPress={testConnection}
          style={{ marginRight: 8 }}
        />
        <Btn
          label={busy === 'save' ? '正在保存…' : '保存设置'}
          small
          kind="primary"
          disabled={!!busy}
          onPress={save}
        />
      </View>
      <Text style={styles.tip}>
        配置会用于「小说节点 → AI 完成度核对」；每次核对按每批最多 6 章 / 约 6500 字分批请求，费用由对应服务商按实际用量计算。
      </Text>
    </Sheet>
  )
}

const styles = StyleSheet.create({
  hint: { fontSize: 11, color: colors.textDim, lineHeight: 16, marginBottom: spacing.sm },
  notice: {
    backgroundColor: colors.accentSoft,
    borderRadius: radius.sm,
    paddingHorizontal: 9,
    paddingVertical: 6,
    marginBottom: spacing.sm,
  },
  noticeText: { fontSize: 12, color: colors.accent, lineHeight: 17 },
  label: { fontSize: 11, color: colors.textDim, marginBottom: 4 },
  tip: { fontSize: 10, color: colors.textDim, lineHeight: 15, marginTop: -2, marginBottom: spacing.sm },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 4 },
  actions: { flexDirection: 'row', alignItems: 'center', marginTop: 4, marginBottom: 8 },
})
