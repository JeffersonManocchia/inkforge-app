/** 右侧滑出抽屉（目录等）：挂载后从右侧滑入（遮罩同步淡入），关闭时先滑出再卸载；支持向左拖拽 / 点遮罩 / 系统返回键关闭。 */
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

// 动画统一走 JS 驱动：Android 原生驱动（useNativeDriver: true）下，动画自然结束后 JS 侧没有 _animation，
// 此时 Animated.Value.stopAnimation(callback) 走原生 getValue，而 single-op 批处理队列在没有动画 stop 时不会 flush，
// 回调永不触发 → 关闭动画与卸载不执行（真机表现为「点击关闭无效」）。JS 驱动的 stopAnimation 回调是同步的、值精确；
// 目录内容已在双 rAF（挂载完成）后起动画，220~280ms 位移 / 透明度动画足够均匀，且与 Web 端验证路径一致。
const OPEN_DURATION = 280
const CLOSE_DURATION = 220
const SNAP_BACK_DURATION = 180
const CLOSE_MIN_DURATION = 90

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

  // Modal 的 visible 由内部 mounted 接管：关闭时先播完滑出动画再卸载，避免父级 visible=false 让内容瞬间消失（无关闭过渡）
  const [mounted, setMounted] = useState(visible)
  const tx = useRef(new Animated.Value(drawerW)).current
  const mask = useRef(new Animated.Value(0)).current
  // 动画代次：每次重新打开 / 开始拖拽都作废上一轮动画回调，防止「关闭动画的卸载回调」误杀刚重新打开的抽屉
  const tokenRef = useRef(0)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  // 打开：先把 Modal 挂载到屏幕外（面板在右边界外、遮罩透明），下一帧再启动滑入动画
  useEffect(() => {
    if (!visible) return
    tokenRef.current += 1
    tx.stopAnimation()
    mask.stopAnimation()
    tx.setValue(drawerWRef.current)
    mask.setValue(0)
    setMounted(true)
  }, [visible, tx, mask])

  // 首帧挂载完成后（双 rAF 保证起始位置已经上屏、内容挂载不再阻塞动画）再播放滑入
  useEffect(() => {
    if (!visible || !mounted) return
    const token = ++tokenRef.current
    let raf1 = 0
    let raf2 = 0
    raf1 = requestAnimationFrame(() => {
      raf1 = 0
      raf2 = requestAnimationFrame(() => {
        raf2 = 0
        if (token !== tokenRef.current) return
        Animated.parallel([
          Animated.timing(tx, {
            toValue: 0,
            duration: OPEN_DURATION,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: false,
          }),
          Animated.timing(mask, {
            toValue: 1,
            duration: OPEN_DURATION,
            easing: Easing.out(Easing.quad),
            useNativeDriver: false,
          }),
        ]).start()
      })
    })
    return () => {
      if (raf1) cancelAnimationFrame(raf1)
      if (raf2) cancelAnimationFrame(raf2)
    }
  }, [visible, mounted, tx, mask])

  // 关闭：保持挂载播放滑出 + 遮罩淡出，结束后再卸载
  useEffect(() => {
    if (visible || !mounted) return
    const token = ++tokenRef.current
    const w = drawerWRef.current
    let guard: ReturnType<typeof setTimeout> | null = null
    // 卸载只认「本次关闭未被新的打开 / 拖拽取代」；不看动画 finished，并有定时器兜底，保证一定能关掉
    const finish = () => {
      if (guard) {
        clearTimeout(guard)
        guard = null
      }
      if (token === tokenRef.current) setMounted(false)
    }
    tx.stopAnimation((val) => {
      if (token !== tokenRef.current) return
      mask.stopAnimation()
      // 还在屏幕外（打开动画尚未开始 / 刚开始）直接收起，不播空动画
      if (val >= w - 1) {
        mask.setValue(0)
        finish()
        return
      }
      // 从当前位置滑出：已露出比例越高，剩余滑出距离越短、用时越短
      const duration = Math.max(CLOSE_MIN_DURATION, Math.round(CLOSE_DURATION * Math.max(0, Math.min(1, (w - val) / w))))
      guard = setTimeout(finish, duration + 120)
      Animated.parallel([
        Animated.timing(tx, {
          toValue: w,
          duration,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: false,
        }),
        Animated.timing(mask, {
          toValue: 0,
          duration,
          easing: Easing.in(Easing.quad),
          useNativeDriver: false,
        }),
      ]).start(finish)
    })
    return () => {
      if (guard) clearTimeout(guard)
    }
  }, [visible, mounted, tx, mask])

  // 未关闭回弹：从拖拽位置滑回全开
  const snapBack = () => {
    Animated.parallel([
      Animated.timing(tx, {
        toValue: 0,
        duration: SNAP_BACK_DURATION,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
      Animated.timing(mask, {
        toValue: 1,
        duration: SNAP_BACK_DURATION,
        easing: Easing.out(Easing.quad),
        useNativeDriver: false,
      }),
    ]).start()
  }

  // 向左拖拽抽屉关闭；只认横向左滑，纵向滚动交给内部 ScrollView
  const panRef = useRef(
    PanResponder.create({
      // 捕获阶段先于内部列表 / 按钮接管，这样在章节行上向左滑也能关闭抽屉
      onMoveShouldSetPanResponderCapture: (_, g) =>
        g.dx < -8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.4,
      onMoveShouldSetPanResponder: (_, g) =>
        g.dx < -8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.4,
      onPanResponderGrant: () => {
        tokenRef.current += 1
        tx.stopAnimation()
        mask.stopAnimation()
      },
      onPanResponderMove: (_, g) => {
        // 抽屉打开时位于 translateX=0，向左拖 dx 为负，面板随手指左移；遮罩透明度同步降低
        const w = drawerWRef.current
        const dx = Math.min(0, Math.max(-w, g.dx))
        tx.setValue(dx)
        mask.setValue(Math.max(0, 1 + dx / w))
      },
      onPanResponderRelease: (_, g) => {
        const w = drawerWRef.current
        if (g.dx < -w * 0.28 || g.vx < -0.35) {
          onCloseRef.current()
        } else {
          snapBack()
        }
      },
      onPanResponderTerminate: () => {
        snapBack()
      },
    })
  ).current

  const closeRef = () => onCloseRef.current()

  if (!mounted) return null

  return (
    <Modal visible={mounted} transparent animationType="none" onRequestClose={() => onCloseRef.current()} statusBarTranslucent>
      <View style={styles.root}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => onCloseRef.current()} accessibilityLabel="关闭目录">
          <Animated.View style={[styles.mask, { opacity: mask }]} pointerEvents="none" />
        </Pressable>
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
