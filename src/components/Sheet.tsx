/** 底部抽屉弹层：移动端编辑表单、详情统一用底部弹层承载；键盘弹出时自动抬升。 */
import React, { useEffect, useRef, useState } from 'react'
import {
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native'
import { colors, radius, spacing } from '../theme'

export function Sheet({
  visible,
  title,
  onClose,
  children,
  maxHeight = '88%',
}: {
  visible: boolean
  title: string
  onClose: () => void
  children: React.ReactNode
  maxHeight?: `${number}%`
}) {
  // Android Modal 不会随软键盘自动调整窗口高度，这里按键盘高度补底部内边距把弹层整体抬起；
  // 若某些机型 Modal 窗口本身已被键盘压缩（root 高度变小），按差值扣减，避免抬升两次。
  const [lift, setLift] = useState(0)
  const kbHeightRef = useRef(0)
  const baseHeightRef = useRef(0)
  const rootHeightRef = useRef(0)

  useEffect(() => {
    if (Platform.OS !== 'android') return
    if (!visible) {
      kbHeightRef.current = 0
      baseHeightRef.current = 0
      rootHeightRef.current = 0
      setLift(0)
      return
    }
    const applyLift = () => {
      const kb = kbHeightRef.current
      if (kb <= 0) {
        setLift(0)
        return
      }
      const base = baseHeightRef.current
      const cur = rootHeightRef.current
      const shrunk = base > 0 && cur > 0 ? Math.max(0, base - cur) : 0
      setLift(Math.max(0, Math.round(kb - shrunk)))
    }
    const onShow = (e: { endCoordinates?: { height?: number } }) => {
      kbHeightRef.current = Math.round(e.endCoordinates?.height ?? 0)
      applyLift()
    }
    const onHide = () => {
      kbHeightRef.current = 0
      baseHeightRef.current = rootHeightRef.current || baseHeightRef.current
      applyLift()
    }
    const s1 = Keyboard.addListener('keyboardDidShow', onShow)
    const s2 = Keyboard.addListener('keyboardDidHide', onHide)
    return () => {
      s1.remove()
      s2.remove()
    }
  }, [visible])

  const onRootLayout = (e: LayoutChangeEvent) => {
    const h = Math.round(e.nativeEvent.layout.height)
    if (rootHeightRef.current === h) return
    rootHeightRef.current = h
    if (kbHeightRef.current <= 0) {
      baseHeightRef.current = h
      return
    }
    const base = baseHeightRef.current
    const shrunk = base > 0 ? Math.max(0, base - h) : 0
    setLift(Math.max(0, Math.round(kbHeightRef.current - shrunk)))
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView
        style={[styles.root, Platform.OS === 'android' && { paddingBottom: lift }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        onLayout={onRootLayout}
      >
        <Pressable style={styles.mask} onPress={onClose} />
        <View style={[styles.sheet, { maxHeight }]}>
          <View style={styles.head}>
            <Text style={styles.title}>{title}</Text>
            <Pressable onPress={onClose} style={styles.closeBtn} hitSlop={10}>
              <Text style={styles.closeText}>关闭</Text>
            </Pressable>
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={{ padding: spacing.lg, paddingTop: spacing.sm }}
          >
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  mask: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(20,16,10,0.42)' },
  sheet: {
    backgroundColor: colors.bg,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    overflow: 'hidden',
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  title: { fontSize: 16, fontWeight: '700', color: colors.text },
  closeBtn: { paddingHorizontal: 8, paddingVertical: 4 },
  closeText: { fontSize: 13, color: colors.accent, fontWeight: '600' },
})
