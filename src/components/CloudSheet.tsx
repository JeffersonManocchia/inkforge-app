/**
 * 登录云端账号弹层：邮箱 + 验证码（注册 / 登录合一）。
 * 登录态与同步状态由 src/sync.ts 统一管理；本组件只负责表单与提示。
 */
import React, { useEffect, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useSync } from '../sync'
import { colors, radius, spacing } from '../theme'
import { Btn, Field } from '../ui'
import { Sheet } from './Sheet'

const EMAIL_RE = /^\S+@\S+\.\S+$/

export function CloudSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [challenge, setChallenge] = useState<{ verificationId: string; isExistingUser: boolean } | null>(null)
  const [busy, setBusy] = useState<'' | 'send' | 'verify'>('')
  const [message, setMessage] = useState('')
  const [isError, setIsError] = useState(false)

  useEffect(() => {
    if (!visible) return
    setCode('')
    setChallenge(null)
    setBusy('')
    setMessage('')
    setIsError(false)
  }, [visible])

  async function send() {
    if (busy) return
    const addr = email.trim()
    if (!EMAIL_RE.test(addr)) {
      setIsError(true)
      setMessage('请输入正确的邮箱地址')
      return
    }
    setBusy('send')
    setIsError(false)
    setMessage('正在发送验证码…')
    const r = await useSync.getState().sendCode(addr)
    setBusy('')
    if (!r.ok || !r.verificationId) {
      setIsError(true)
      setMessage(r.error || '发送验证码失败，请稍后重试')
      return
    }
    setChallenge({ verificationId: r.verificationId, isExistingUser: !!r.isExistingUser })
    setIsError(false)
    setMessage(
      r.isExistingUser
        ? '验证码已发送到邮箱，请查收（已注册账号将直接登录）'
        : '验证码已发送到邮箱，验证后将自动注册并登录'
    )
  }

  async function verify() {
    if (busy || !challenge) return
    const token = code.trim()
    if (token.length < 4) {
      setIsError(true)
      setMessage('请输入邮箱收到的验证码')
      return
    }
    setBusy('verify')
    setIsError(false)
    setMessage('正在验证…')
    const r = await useSync.getState().verifyCode({
      email: email.trim(),
      verificationId: challenge.verificationId,
      isExistingUser: challenge.isExistingUser,
      code: token,
    })
    setBusy('')
    if (!r.ok) {
      setIsError(true)
      setMessage(r.error || '验证码错误或已失效')
      return
    }
    setMessage('登录成功，正在同步…')
    onClose()
  }

  return (
    <Sheet visible={visible} title="登录云端账号" onClose={onClose} maxHeight="86%">
      <Text style={styles.hint}>
        登录后，桌面端与移动端会按条目双向同步作品与设定（书与卷章正文、人物、关系、大纲、小说节点、灵感、时光机、收藏名、自定义预设与写作设置）。
        两端同时改动同一项时保留较新版本，另一方另存为「云端冲突副本」，不会直接覆盖稿件。
      </Text>

      <Field
        label="邮箱"
        value={email}
        onChangeText={(v) => {
          setEmail(v)
          if (isError) {
            setIsError(false)
            setMessage('')
          }
        }}
        placeholder="you@example.com"
        keyboardType="email-address"
        editable={!challenge && !busy}
        accessibilityLabel="云端登录邮箱"
      />
      {challenge ? (
        <Field
          label="验证码（已发送到邮箱）"
          value={code}
          onChangeText={setCode}
          placeholder="6 位验证码"
          keyboardType="number-pad"
          accessibilityLabel="云端登录验证码"
        />
      ) : null}

      {message ? (
        <View style={[styles.notice, isError ? styles.noticeError : null]}>
          <Text
            style={[styles.noticeText, isError ? { color: colors.danger } : { color: colors.success }]}
            accessibilityLabel="云端登录提示"
          >
            {message}
          </Text>
        </View>
      ) : null}

      <View style={styles.actions}>
        {!challenge ? (
          <Btn
            label={busy === 'send' ? '发送中…' : '获取验证码'}
            kind="primary"
            disabled={!!busy}
            onPress={send}
            accessibilityLabel="获取邮箱验证码"
          />
        ) : (
          <>
            <Btn
              label={busy === 'verify' ? '登录中…' : '登录 / 注册'}
              kind="primary"
              disabled={!!busy}
              onPress={verify}
              accessibilityLabel="验证码登录"
              style={{ marginRight: 8 }}
            />
            <Btn label="重新发送" small disabled={!!busy} onPress={send} accessibilityLabel="重新发送验证码" />
          </>
        )}
      </View>
      <Text style={styles.tip}>验证码由云服务发送到你的邮箱；未登录时所有内容只保存在本机，不会上传。</Text>
    </Sheet>
  )
}

const styles = StyleSheet.create({
  hint: { fontSize: 11.5, color: colors.textDim, lineHeight: 17, marginBottom: spacing.md },
  notice: {
    backgroundColor: '#e6f3ec',
    borderRadius: radius.sm,
    paddingHorizontal: 9,
    paddingVertical: 6,
    marginBottom: spacing.sm,
  },
  noticeError: { backgroundColor: '#fbe9e7' },
  noticeText: { fontSize: 12, lineHeight: 17 },
  actions: { flexDirection: 'row', alignItems: 'center', marginTop: 2, marginBottom: spacing.sm },
  tip: { fontSize: 10.5, color: colors.textDim, lineHeight: 16 },
})
