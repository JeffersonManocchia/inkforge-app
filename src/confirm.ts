/** 跨平台确认/提示：原生走 Alert，Web 端（Expo Web 调试）走 window.confirm / alert。 */
import { Alert, Platform } from 'react-native'

export function notice(title: string, message?: string) {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && typeof window.alert === 'function') {
      window.alert(message ? `${title}\n\n${message}` : title)
    }
    return
  }
  Alert.alert(title, message)
}

export function confirmAction(
  title: string,
  message: string,
  onConfirm: () => void,
  options?: { confirmLabel?: string; cancelLabel?: string; destructive?: boolean }
) {
  const confirmLabel = options?.confirmLabel ?? '确定'
  const cancelLabel = options?.cancelLabel ?? '取消'
  const destructive = options?.destructive ?? true
  if (Platform.OS === 'web') {
    const ok =
      typeof window !== 'undefined' && typeof window.confirm === 'function'
        ? window.confirm(`${title}\n\n${message}`)
        : true
    if (ok) onConfirm()
    return
  }
  Alert.alert(title, message, [
    { text: cancelLabel, style: 'cancel' },
    { text: confirmLabel, style: destructive ? 'destructive' : 'default', onPress: onConfirm },
  ])
}
