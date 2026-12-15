/** 移动端本地持久化：AsyncStorage 存整份项目 JSON（与桌面端 ProjectData 兼容）。 */
import AsyncStorage from '@react-native-async-storage/async-storage'

export const STORAGE_KEY = 'inkforge.project.v1'

export async function loadRaw(): Promise<string | null> {
  return AsyncStorage.getItem(STORAGE_KEY)
}

export async function saveRaw(raw: string): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, raw)
}
