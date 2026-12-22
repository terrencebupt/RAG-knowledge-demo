import { defineStore } from 'pinia'
import { ref, shallowRef } from 'vue'
import {
  storeFile,
  type FileRequest,
  receiveFile,
  StaleSessionError,
  recordVisit,
  tick,
  snapshot,
  execute,
  type Action,
  type Context,
  type Snapshot,
} from './service'
import { roles, type Role } from '../domain/model'
import { openChannel, sendSignal } from '../infra/channel'

export const useSession = defineStore('session', () => {
  const assistant = ref({ question: '', answer: '', model: 'local' })
  const ticketKey = (r: Role) => 'ais.session.' + r
  const saved = sessionStorage.getItem('ais.role')
  const role = ref<Role>(saved && Object.hasOwn(roles, saved) ? (saved as Role) : 'a')
  const data = shallowRef<Snapshot>()
  const boardFaults = ref({ capacity: false, feed: false })
  const notice = ref(''),
    error = ref(false),
    blocked = ref(false),
    busy = ref(false)
  const channelName = 'ais.demo.v2'
  const refreshKey = channelName + '.refresh'
  let channel = openChannel(channelName)
  function receive(ev: MessageEvent) {
    void refresh(
      ['directory', 'grant', 'reset', 'logout', 'login', 'knowledge', 'agent'].includes(
        ev.data?.kind,
      ),
    )
  }
  function broadcast(kind: string) {
    if (sendSignal(channel, { kind })) return
    if (channel) {
      channel.close()
      channel = openChannel(channelName)
      if (channel) channel.onmessage = receive
      if (sendSignal(channel, { kind })) return
      channel?.close()
      channel = null
      poll()
    }
    // 不在本地存储中复制通知内容或身份，只唤醒其他标签重新判权。
    try {
      localStorage.setItem(refreshKey, crypto.randomUUID())
      localStorage.removeItem(refreshKey)
    } catch {
      // 存储事件也不可用时仍在标签激活时复核。
    }
  }
  let request = 0,
    epoch = '',
    timer: number | undefined
  function notify(text: string, fail = false) {
    clearTimeout(timer)
    notice.value = text
    error.value = fail
    if (!fail) timer = window.setTimeout(() => (notice.value = ''), 4000)
  }
  let wake: number | undefined
  const pausedAnswers = new Set<string>()
  function schedule(snap: Snapshot) {
    clearTimeout(wake)
    const next = Math.min(snap.due, snap.boundary)
    if (!snap.active || !Number.isFinite(next)) return
    wake = window.setTimeout(
      async () => {
        if (document.hidden || data.value !== snap) return
        try {
          if (snap.due <= Date.now()) {
            const result = await tick(snap.context, pausedAnswers)
            if (result.changed) broadcast('document')
            if (result.unsaved)
              notify('有回答状态未能保存，本次尝试已暂停。请检查本地存储并刷新页面恢复。', true)
          }
          await refresh(snap.boundary <= Date.now())
        } catch {
          notify('处理暂停，请刷新后重试', true)
        }
      },
      Math.min(2147483647, Math.max(5, next - Date.now())),
    )
  }
  async function refresh(mask = false) {
    const id = ++request
    if (mask) blocked.value = true
    try {
      const next = await snapshot(
        role.value,
        pausedAnswers,
        sessionStorage.getItem(ticketKey(role.value)),
      )
      if (id !== request) return
      if (epoch && epoch !== next.context.epoch) {
        role.value = 'a'
        sessionStorage.removeItem('ais.role')
        for (const role of Object.keys(roles)) sessionStorage.removeItem('ais.sidebar.' + role)
        epoch = next.context.epoch
        window.location.replace('/home')
        return
      }
      epoch = next.context.epoch
      if (next.active || !sessionStorage.getItem(ticketKey(role.value)))
        sessionStorage.setItem(ticketKey(role.value), epoch + ':' + next.context.session)
      if (!next.active || next.context.session !== data.value?.context.session)
        assistant.value = { question: '', answer: '', model: 'local' }
      document.documentElement.lang = next.account?.locale === 'en' ? 'en' : 'zh-CN'
      data.value = next
      schedule(next)
      blocked.value = false
    } catch {
      if (id === request) {
        blocked.value = true
        notify('本地数据无法读取，请刷新后重试', true)
      }
    }
  }
  async function act(action: Action, ctx?: Context) {
    const context = ctx ?? data.value?.context
    if (!context || busy.value) return false
    busy.value = true
    try {
      const msg = await execute(context, action)
      if (action.kind === 'login') sessionStorage.removeItem(ticketKey(context.role))
      broadcast(
        action.kind === 'personal' && action.command.op === 'password' ? 'logout' : action.kind,
      )
      notify(msg)
      return true
    } catch (e) {
      notify(
        e instanceof DOMException && e.name === 'QuotaExceededError'
          ? '存储配额不足，已回滚'
          : e instanceof Error
            ? e.message
            : String(e),
        true,
      )
      return false
    } finally {
      await refresh()
      busy.value = false
    }
  }
  // 文件操作不经过 act。即使标签丢失复位或撤权广播，事务判定失效后也要撤下原界面。
  async function rejectStaleFile(error: unknown): Promise<never> {
    if (error instanceof StaleSessionError) await refresh(true)
    throw error
  }
  async function archive(snap: Snapshot, request: FileRequest) {
    const result = await storeFile(snap, request).catch(rejectStaleFile)
    broadcast('file')
    await refresh()
    return result
  }
  async function download(id: string, partId?: string) {
    const ctx = data.value!.context
    const { body, name } = await receiveFile(ctx, id, partId).catch(rejectStaleFile)
    if (
      blocked.value ||
      ctx.role !== role.value ||
      !data.value?.active ||
      ctx.session !== data.value.context.session ||
      ctx.epoch !== data.value.context.epoch ||
      ctx.generation !== data.value.context.generation ||
      !data.value.account?.files.some(
        (f) =>
          f.id === id &&
          (f.state === '已完成' ||
            (partId &&
              f.state === '生成失败' &&
              f.batch?.parts.some((p) => p.id === partId && p.status === '成功'))),
      )
    )
      throw Error('会话已变化')
    const link = document.createElement('a')
    link.href = URL.createObjectURL(body)
    link.download = name
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }
  async function visit(library: string, id: string, sample = false) {
    const ctx = data.value?.context
    if (!ctx) return
    try {
      if (await recordVisit(ctx, library, id, crypto.randomUUID(), sample)) {
        broadcast('visit')
        await refresh()
      }
    } catch {
      notify('本次访问未保存', true)
    }
  }
  async function choose(next: Role) {
    boardFaults.value = { capacity: false, feed: false }
    sessionStorage.removeItem(ticketKey(next))
    role.value = next
    sessionStorage.setItem('ais.role', next)
    data.value = undefined
    notice.value = ''
    await refresh(true)
  }
  function poll() {
    window.setInterval(() => void refresh(), 1500)
  }
  if (channel) channel.onmessage = receive
  else poll()
  window.addEventListener('storage', (e) => {
    if (e.key === refreshKey && e.newValue) void refresh(true)
  })
  window.addEventListener('focus', () => void refresh())
  window.addEventListener('pageshow', () => void refresh(true))
  window.addEventListener('pagehide', () => {
    request++
    blocked.value = true
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      request++
      blocked.value = true
    } else void refresh(true)
  })
  window.addEventListener('ais-blocked', () => notify('请关闭旧版本页面后重试', true))
  window.addEventListener('ais-upgrade', () => {
    blocked.value = true
    notify('数据库已升级，请刷新页面', true)
  })
  return {
    archive,
    download,
    assistant,
    boardFaults,
    role,
    data,
    notice,
    error,
    blocked,
    busy,
    refresh,
    notify,
    act,
    choose,
    visit,
  }
})
