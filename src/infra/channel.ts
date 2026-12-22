// 广播只是通知，不是业务提交的一部分。页面恢复、关闭时通道可能先于异步操作失效。
export function openChannel(name: string) {
  try {
    return typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(name)
  } catch {
    return null
  }
}

export function sendSignal(channel: BroadcastChannel | null, value: unknown) {
  if (!channel) return false
  try {
    channel.postMessage(value)
    return true
  } catch {
    return false
  }
}
