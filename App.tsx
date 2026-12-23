/** 墨铸移动端入口：安全区、底部标签栏、启动载入与后台自动保存。 */
import React, { useEffect, useState } from 'react'
import { AppState, Keyboard, Platform, Pressable, StyleSheet, Text, View } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import { useProject } from './src/store'
import { usePomodoro } from './src/pomodoro'
import { formatLockResult, useLock } from './src/lock'
import { useNodeTimer } from './src/nodeTimer'
import { useAi } from './src/ai'
import { backgroundSync, foregroundSync, useSync } from './src/sync'
import { notice } from './src/confirm'
import { colors, spacing } from './src/theme'
import { WritingScreen } from './src/screens/WritingScreen'
import { OutlineScreen } from './src/screens/OutlineScreen'
import { CharacterScreen } from './src/screens/CharacterScreen'
import { NameScreen } from './src/screens/NameScreen'
import { InspirationScreen } from './src/screens/InspirationScreen'
import { SettingsScreen } from './src/screens/SettingsScreen'
import { AiSheet } from './src/components/AiSheet'
import { CloudSheet } from './src/components/CloudSheet'

type TabKey = 'writing' | 'outline' | 'characters' | 'names' | 'inspiration' | 'settings'

const TABS: Array<{ key: TabKey; label: string; icon: string }> = [
  { key: 'writing', label: '码字', icon: '✎' },
  { key: 'outline', label: '大纲', icon: '▤' },
  { key: 'characters', label: '人物', icon: '◉' },
  { key: 'names', label: '取名', icon: '✦' },
  { key: 'inspiration', label: '灵感', icon: '❖' },
  { key: 'settings', label: '设置', icon: '⚙' },
]

function Root() {
  const loaded = useProject((s) => s.loaded)
  const hydrate = useProject((s) => s.hydrate)
  const flush = useProject((s) => s.flush)
  const [tab, setTab] = useState<TabKey>('writing')
  const [keyboardUp, setKeyboardUp] = useState(false)
  const insets = useSafeAreaInsets()
  const pomoRunning = usePomodoro((s) => s.running)
  const lockActive = useLock((s) => s.active)
  const lockFinished = useLock((s) => s.finished)
  const nodeTimerStartedAt = useNodeTimer((s) => s.startedAt)
  const aiSheetOpen = useAi((s) => s.sheetOpen)
  // 全局 AI 弹层按需挂载：在 Web 端 Modal 按挂载顺序决定叠放次序，打开时才挂载才能保证盖在节点详情等已打开弹层之上
  const [aiSheetMounted, setAiSheetMounted] = useState(false)
  useEffect(() => {
    if (aiSheetOpen) {
      setAiSheetMounted(true)
      return
    }
    const t = setTimeout(() => setAiSheetMounted(false), 280)
    return () => clearTimeout(t)
  }, [aiSheetOpen])

  // 云端登录弹层同样按需挂载（叠在设置页之上）
  const cloudSheetOpen = useSync((s) => s.sheetOpen)
  const [cloudSheetMounted, setCloudSheetMounted] = useState(false)
  useEffect(() => {
    if (cloudSheetOpen) {
      setCloudSheetMounted(true)
      return
    }
    const t = setTimeout(() => setCloudSheetMounted(false), 280)
    return () => clearTimeout(t)
  }, [cloudSheetOpen])

  // 小说节点写作计时挂在根部：切到「码字」或其它标签页时仍继续计时，每 30 秒自动累计
  useEffect(() => {
    if (!nodeTimerStartedAt) return
    const t = setInterval(() => useNodeTimer.getState().tick(), 1000)
    return () => clearInterval(t)
  }, [nodeTimerStartedAt])

  // 番茄钟计时器挂在根部：关闭统计弹层 / 切换底部标签页时仍继续走时，到点自动记录番茄
  useEffect(() => {
    if (!pomoRunning) return
    const t = setInterval(() => usePomodoro.getState().tick(), 250)
    return () => clearInterval(t)
  }, [pomoRunning])

  // 强制锁定同样挂在根部：切换底部标签页时仍计时，并在字数达标 / 到点时自动解锁
  useEffect(() => {
    if (!lockActive) return
    const t = setInterval(() => useLock.getState().tick(), 250)
    return () => clearInterval(t)
  }, [lockActive])

  useEffect(() => {
    if (!lockFinished) return
    useLock.getState().clearFinished()
    notice('强制锁定完成', formatLockResult(lockFinished))
  }, [lockFinished])

  // 草稿载入后把已保存的专注 / 休息时长同步到番茄钟初始显示
  useEffect(() => {
    if (loaded) usePomodoro.getState().syncSettings()
  }, [loaded])

  // 键盘弹出时隐藏底部标签栏：否则 Android 调整窗口高度会把标签栏顶到键盘上方
  useEffect(() => {
    const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow'
    const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide'
    const s1 = Keyboard.addListener(showEvt, () => setKeyboardUp(true))
    const s2 = Keyboard.addListener(hideEvt, () => setKeyboardUp(false))
    return () => {
      s1.remove()
      s2.remove()
    }
  }, [])

  useEffect(() => {
    void hydrate()
    void useAi.getState().load()
    // 恢复云端登录态；已登录且开启自动同步时拉取 / 上传一次
    void useSync.getState().init()
  }, [hydrate])

  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'background' || st === 'inactive') {
        // 切后台先结算节点计时段（计时继续走）并立刻落盘草稿
        useNodeTimer.getState().checkpoint()
        void flush()
        // 已登录且开启自动同步时，尽量把未上传的改动补传到云端（不等待结果）
        backgroundSync()
      } else if (st === 'active') {
        // 回到前台：拉取云端变更（30 秒内不重复触发）
        foregroundSync()
      }
    })
    return () => sub.remove()
  }, [flush])

  // 前台周期拉取（配合 foregroundSync 内部 30 秒节流）：停留在应用内也能在约 30 秒内拿到另一端的改动
  useEffect(() => {
    const t = setInterval(() => {
      if (AppState.currentState === 'active' && useSync.getState().user) foregroundSync()
    }, 15000)
    return () => clearInterval(t)
  }, [])

  if (!loaded) {
    return (
      <View style={styles.loading}>
        <Text style={{ color: colors.textDim, fontSize: 14 }}>正在载入草稿…</Text>
      </View>
    )
  }

  return (
    <SafeAreaView style={styles.root} edges={['top', 'left', 'right']}>
      <StatusBar style="dark" />
      <View style={{ flex: 1, width: '100%', minWidth: 0 }}>
        {tab === 'writing' ? <WritingScreen /> : null}
        {tab === 'outline' ? <OutlineScreen /> : null}
        {tab === 'characters' ? <CharacterScreen /> : null}
        {tab === 'names' ? <NameScreen /> : null}
        {tab === 'inspiration' ? <InspirationScreen /> : null}
        {tab === 'settings' ? <SettingsScreen /> : null}
      </View>
      {/* 全局唯一的 AI 配置弹层：设置页与各 AI 功能入口共用（由 useAi.openSheet 打开） */}
      {aiSheetMounted ? <AiSheet visible={aiSheetOpen} onClose={() => useAi.getState().closeSheet()} /> : null}
      {/* 云端账号登录弹层：设置页「登录云端」入口打开（由 useSync.openSheet 打开） */}
      {cloudSheetMounted ? <CloudSheet visible={cloudSheetOpen} onClose={() => useSync.getState().closeSheet()} /> : null}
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
