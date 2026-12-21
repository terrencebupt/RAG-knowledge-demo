import { defineStore } from 'pinia'
import { ref, shallowRef } from 'vue'
import {
  recordVisit,
  tick,
  snapshot,
  execute,
  type Action,
  type Context,
  type Snapshot,
} from './service'
import { roles, type Role } from '../domain/model'

export const useSession = defineStore('session', () => {
  const saved = sessionStorage.getItem('ais.role')
  const role = ref<Role>(saved && Object.hasOwn(roles, saved) ? (saved as Role) : 'a')
  const data = shallowRef<Snapshot>()
  const boardFaults = ref({ capacity: false, feed: false })
  const notice = ref(''),
    error = ref(false),
    blocked = ref(false),
    busy = ref(false)
  const channel =
    typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('ais.demo.v2')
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
            if (result.changed) channel?.postMessage({ kind: 'document' })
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
      const next = await snapshot(role.value, pausedAnswers)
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
      channel?.postMessage({ kind: action.kind })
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
  async function visit(library: string, id: string, sample = false) {
    const ctx = data.value?.context
    if (!ctx) return
    try {
      if (await recordVisit(ctx, library, id, crypto.randomUUID(), sample)) {
        channel?.postMessage({ kind: 'visit' })
        await refresh()
      }
    } catch {
      notify('本次访问未保存', true)
    }
  }
  async function choose(next: Role) {
    boardFaults.value = { capacity: false, feed: false }
    role.value = next
    sessionStorage.setItem('ais.role', next)
    data.value = undefined
    notice.value = ''
    await refresh(true)
  }
  if (channel)
    channel.onmessage = (ev) =>
      void refresh(
        ['directory', 'grant', 'reset', 'logout', 'login', 'knowledge', 'agent'].includes(
          ev.data?.kind,
        ),
      )
  else window.setInterval(() => void refresh(), 1500)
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
