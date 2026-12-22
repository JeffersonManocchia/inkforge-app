/**
 * 本地改动通知总线：store 与云同步运行时之间的单向解耦。
 * store 在每次安排草稿落盘时调用 notifyLocalChange()；sync 注册监听后按防抖触发自动同步，
 * 避免 store ↔ sync 互相 import 形成环。
 */
type Listener = () => void

let listener: Listener | null = null

export function setLocalChangeListener(fn: Listener | null): void {
  listener = fn
}

export function notifyLocalChange(): void {
  try {
    listener?.()
  } catch {
    /* 监听方异常不影响本地保存 */
  }
}
