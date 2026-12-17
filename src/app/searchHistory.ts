import { watch, provide, inject, onScopeDispose, ref, type InjectionKey } from 'vue'
import { useRouter } from 'vue-router'
import { roles } from '../domain/model'
import { useSession } from '../application/session'
import { readCatalog, StaleSessionError } from '../application/service'
import { remember } from '../domain/search'
import { docPath } from './navigation'

export type SearchPosition = { term: string; path: string; scroll: number }
const ticketKey = 'ais.articleTicket'
const key: InjectionKey<ReturnType<typeof createHistory>> = Symbol('searchHistory')
export function provideSearchHistory() {
  provide(key, createHistory())
}
export function useSearchHistory() {
  return inject(key)!
}

// 会话代次或授权修订变化时，外框重建，旧页的词和待确认记录随之释放。
function createHistory() {
  const session = useSession(),
    router = useRouter()
  let snapshot = session.data!
  const { role, epoch, session: revision } = snapshot.context
  const recent = ref<string[]>([])
  const positions = new Map<string, SearchPosition>()
  let pending: SearchPosition | undefined
  let openedPath = ''
  let incoming = sessionStorage.getItem(ticketKey)
  sessionStorage.removeItem(ticketKey)
  const initialEntry = history.state.aisEntry
  const waiting = new Map<string, { word: string; path: string; timer: number; expires: number }>()
  const channel =
    typeof BroadcastChannel === 'undefined'
      ? null
      : new BroadcastChannel(
          ['ais.articles', epoch, role, revision, snapshot.authRevision].join('.'),
        )
  function forget(id: string) {
    clearTimeout(waiting.get(id)?.timer)
    waiting.delete(id)
  }
  if (channel)
    channel.onmessage = async ({ data }) => {
      const request = waiting.get(data)
      if (!request) return
      forget(data)
      if (Date.now() > request.expires) return
      try {
        const rows = await readCatalog(snapshot)
        if (rows.some((row) => docPath(row) === request.path))
          recent.value = remember(recent.value, request.word)
      } catch (error) {
        if (error instanceof StaleSessionError) void session.refresh(true)
      }
    }
  watch(
    () => session.data?.knowledge.accessRevision + '-' + session.data?.boundary,
    () => {
      if (session.data) snapshot = session.data
      positions.clear()
      pending = undefined
      recent.value = []
      openedPath = ''
      for (const id of waiting.keys()) forget(id)
    },
  )
  onScopeDispose(() => {
    for (const id of waiting.keys()) forget(id)
    channel?.close()
  })
  const remove = router.afterEach((to, _, failure) => {
    if (failure) return
    openedPath = ''
    if (pending?.path !== to.path) pending = undefined
  })
  onScopeDispose(remove)
  function take() {
    const entry = history.state.aisEntry
    const position = positions.get(entry)
    positions.delete(entry)
    return position
  }
  async function navigate(position: SearchPosition) {
    if (position.path === router.currentRoute.value.path) {
      if (openedPath === position.path) recent.value = remember(recent.value, position.term)
      return
    }
    const source = history.state.aisEntry
    positions.set(source, position)
    pending = position
    try {
      const failure = await router.push(position.path)
      if (!failure) return
    } catch {
      session.notify('文章暂时无法打开', true)
    }
    if (pending === position) pending = undefined
    positions.delete(source)
  }
  function newTab(position: SearchPosition) {
    const ticket = crypto.randomUUID()
    let child: Window | null = null
    try {
      child = window.open('about:blank', '_blank')
      if (!child) return false
      const storage = child.sessionStorage
      for (const r of Object.keys(roles)) storage.removeItem('ais.sidebar.' + r)
      storage.setItem('ais.role', role)
      storage.setItem(ticketKey, ticket)
      child.opener = null
      const ttl = 30000
      waiting.set(ticket, {
        word: position.term,
        path: position.path,
        expires: Date.now() + ttl,
        timer: window.setTimeout(() => forget(ticket), ttl),
      })
      child.location.replace(position.path)
      return true
    } catch {
      forget(ticket)
      child?.close()
      return false
    }
  }
  function rendered(path: string) {
    if (router.currentRoute.value.path !== path) return
    openedPath = path
    if (pending?.path === path) {
      recent.value = remember(recent.value, pending.term)
      pending = undefined
    }
    if (incoming && history.state.aisEntry === initialEntry) {
      channel?.postMessage(incoming)
      incoming = null
    }
  }
  return {
    recent,
    take,
    navigate,
    newTab,
    rendered,
    fromSearch: (path: string) =>
      pending?.path === path || (!!incoming && history.state.aisEntry === initialEntry),
  }
}
