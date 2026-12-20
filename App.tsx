/** 墨铸移动端入口：安全区、底部标签栏、启动载入与后台自动保存。 */
import React, { useEffect, useRef, useState } from 'react'
import { AppState, Keyboard, Platform, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import { useProject } from './src/store'
import { colors, spacing } from './src/theme'
import { WritingScreen } from './src/screens/WritingScreen'
import { OutlineScreen } from './src/screens/OutlineScreen'
import { CharacterScreen } from './src/screens/CharacterScreen'
import { NameScreen } from './src/screens/NameScreen'
import { InspirationScreen } from './src/screens/InspirationScreen'

type TabKey = 'writing' | 'outline' | 'characters' | 'names' | 'inspiration'

const TABS: Array<{ key: TabKey; label: string; icon: string }> = [
  { key: 'writing', label: '码字', icon: '✎' },
  { key: 'outline', label: '大纲', icon: '▤' },
  { key: 'characters', label: '人物', icon: '◉' },
  { key: 'names', label: '取名', icon: '✦' },
  { key: 'inspiration', label: '灵感', icon: '❖' },
]

function Root() {
  const loaded = useProject((s) => s.loaded)
  const hydrate = useProject((s) => s.hydrate)
  const flush = useProject((s) => s.flush)
  const [tab, setTab] = useState<TabKey>('writing')
  const [keyboardUp, setKeyboardUp] = useState(false)
  const [kbHeight, setKbHeight] = useState(0)
  const [appHeight, setAppHeight] = useState(0)
  const [kbLift, setKbLift] = useState(0)
  const insets = useSafeAreaInsets()
  const kbHeightRef = useRef(0)
  const appHeightRef = useRef(0)
  const baseHeightRef = useRef(0)

  // 记录键盘高度并隐藏底部标签栏：否则 Android 调整窗口高度会把标签栏顶到键盘上方
  useEffect(() => {
    const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow'
    const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide'
    const s1 = Keyboard.addListener(showEvt, (e) => {
      const h = Math.round(e?.endCoordinates?.height ?? 0)
      kbHeightRef.current = h
      setKeyboardUp(true)
      setKbHeight(h)
    })
    const s2 = Keyboard.addListener(hideEvt, () => {
      kbHeightRef.current = 0
      setKeyboardUp(false)
      setKbHeight(0)
      setKbLift(0)
    })
    return () => {
      s1.remove()
      s2.remove()
    }
  }, [])

  // 键盘覆盖而非压缩窗口时（某些机型 / 全面屏），给码字页底部补键盘高度；系统已压缩窗口则不重复补
  useEffect(() => {
    if (kbHeight <= 0) {
      setKbLift(0)
      return
    }
    const t = setTimeout(() => {
      const base = baseHeightRef.current
      const shrunk = base > 0 ? Math.max(0, base - appHeightRef.current) : 0
      setKbLift(Math.max(0, kbHeight - shrunk))
    }, 220)
    return () => clearTimeout(t)
  }, [kbHeight, appHeight])

  function onRootLayout(e: LayoutChangeEvent) {
    const h = Math.round(e.nativeEvent.layout.height)
    appHeightRef.current = h
    setAppHeight(h)
    if (kbHeightRef.current === 0) baseHeightRef.current = h
  }

  useEffect(() => {
    void hydrate()
  }, [hydrate])

  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'background' || st === 'inactive') void flush()
    })
    return () => sub.remove()
  }, [flush])

  if (!loaded) {
    return (
      <View style={styles.loading}>
        <Text style={{ color: colors.textDim, fontSize: 14 }}>正在载入草稿…</Text>
      </View>
    )
  }

  return (
    <SafeAreaView style={styles.root} edges={['top', 'left', 'right']} onLayout={onRootLayout}>
      <StatusBar style="dark" />
      <View style={{ flex: 1, width: '100%', minWidth: 0 }}>
        {tab === 'writing' ? <WritingScreen keyboardLift={kbLift} /> : null}
        {tab === 'outline' ? <OutlineScreen /> : null}
        {tab === 'characters' ? <CharacterScreen /> : null}
        {tab === 'names' ? <NameScreen /> : null}
        {tab === 'inspiration' ? <InspirationScreen /> : null}
      </View>
      {!keyboardUp ? (
        <View style={[styles.tabBar, { paddingBottom: Math.max(insets.bottom, 8) }]}>
          {TABS.map((t) => {
            const active = tab === t.key
            return (
              <Pressable key={t.key} style={styles.tabItem} onPress={() => setTab(t.key)}>
                <Text style={[styles.tabIcon, active && { color: colors.accent }]}>{t.icon}</Text>
                <Text style={[styles.tabLabel, active && { color: colors.accent, fontWeight: '700' }]}>{t.label}</Text>
              </Pressable>
            )
          })}
        </View>
      ) : null}
    </SafeAreaView>
  )
}

export default function App() {
  return (
    <SafeAreaProvider>
      <Root />
    </SafeAreaProvider>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, width: '100%', overflow: 'hidden', backgroundColor: colors.bg },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: colors.panel,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    width: '100%',
    paddingTop: spacing.xs + 2,
  },
  tabItem: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 4 },
  tabIcon: { fontSize: 19, color: colors.textDim, marginBottom: 2 },
  tabLabel: { fontSize: 11, color: colors.textDim },
})
