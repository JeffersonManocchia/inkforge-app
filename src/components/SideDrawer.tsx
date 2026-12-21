/** 右侧滑出抽屉（目录等）：从右侧滑入，向左拖拽 / 点遮罩 / 系统返回键关闭。 */
import React, { useEffect, useRef, useState } from 'react'
import {
  Animated,
  Easing,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { colors, radius, spacing } from '../theme'

type DrawerPanHandlers = ReturnType<typeof PanResponder.create>['panHandlers']

// 单独 memo：Animated 每帧更新时避免重复渲染内部 View，否则 Web 端响应者系统会重新注册节点并中断正在进行的手势
const DrawerBody = React.memo(function DrawerBody({
  panHandlers,
  title,
  onClose,
  children,
}: {
  panHandlers: DrawerPanHandlers
  title: string
  onClose: () => void
  children: React.ReactNode
}) {
  return (
    <View style={styles.panelInner} {...panHandlers}>
      <View style={styles.head}>
        <Text style={styles.title}>{title}</Text>
        <Pressable onPress={onClose} style={styles.closeBtn} hitSlop={10}>
          <Text style={styles.closeText}>关闭</Text>
        </Pressable>
      </View>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'web' ? 'none' : 'on-drag'}
        contentContainerStyle={styles.scrollContent}
      >
        {children}
      </ScrollView>
    </View>
  )
})

export function SideDrawer({
  visible,
  title,
  onClose,
  children,
}: {
  visible: boolean
  title: string
  onClose: () => void
  children: React.ReactNode
}) {
  const { width: winW } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const drawerW = Math.min(340, Math.round(winW * 0.86))
  const drawerWRef = useRef(drawerW)
  drawerWRef.current = drawerW

  const [mounted, setMounted] = useState(visible)
  const tx = useRef(new Animated.Value(drawerW)).current
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (visible) {
      setMounted(true)
      tx.stopAnimation()
      tx.setValue(drawerWRef.current)
      Animated.timing(tx, {
        toValue: 0,
        duration: 220,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }).start()
      return
    }
    // visible 变为 false：若仍挂载，播放滑出动画后卸载
    tx.stopAnimation((val) => {
      if (val >= drawerWRef.current - 1) {
        setMounted(false)
        return
      }
      Animated.timing(tx, {
        toValue: drawerWRef.current,
        duration: 170,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: false,
      }).start(() => setMounted(false))
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible])

  // 向左拖拽抽屉关闭；只认横向左滑，纵向滚动交给内部 ScrollView
  const panRef = useRef(
    PanResponder.create({
      // 捕获阶段先于内部列表 / 按钮接管，这样在章节行上向左滑也能关闭抽屉
      onMoveShouldSetPanResponderCapture: (_, g) =>
        g.dx < -8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.4,
      onMoveShouldSetPanResponder: (_, g) =>
        g.dx < -8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.4,
      onPanResponderGrant: () => {
        tx.stopAnimation()
      },
      onPanResponderMove: (_, g) => {
        // 抽屉打开时位于 translateX=0，向左拖 dx 为负，面板随手指左移
        tx.setValue(Math.min(0, Math.max(-drawerWRef.current, g.dx)))
      },
      onPanResponderRelease: (_, g) => {
        if (g.dx < -drawerWRef.current * 0.28 || g.vx < -0.35) {
          onCloseRef.current()
        } else {
          Animated.timing(tx, {
            toValue: 0,
            duration: 160,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: false,
          }).start()
        }
      },
      onPanResponderTerminate: () => {
        Animated.timing(tx, {
          toValue: 0,
          duration: 160,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: false,
        }).start()
      },
    })
  ).current

  const closeRef = () => onCloseRef.current()

  if (!mounted) return null

  return (
    <Modal visible transparent animationType="none" onRequestClose={() => onCloseRef.current()} statusBarTranslucent>
      <View style={styles.root}>
        <Pressable style={styles.mask} onPress={() => onCloseRef.current()} accessibilityLabel="关闭目录" />
        <Animated.View
          style={[
            styles.panel,
            {
              width: drawerW,
              paddingTop: insets.top + spacing.sm,
              paddingBottom: Math.max(insets.bottom, spacing.sm),
              transform: [{ translateX: tx }],
            },
          ]}
        >
          <DrawerBody panHandlers={panRef.panHandlers} title={title} onClose={closeRef} children={children} />
        </Animated.View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  mask: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(20,16,10,0.42)' },
  panel: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.bg,
    borderTopLeftRadius: radius.lg,
    borderBottomLeftRadius: radius.lg,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: -3, height: 0 },
    elevation: 12,
  },
  panelInner: { flex: 1, userSelect: 'none' },
  scrollContent: { padding: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.lg, userSelect: 'none' },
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
