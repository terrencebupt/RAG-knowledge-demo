import { provide, inject, type InjectionKey } from 'vue'

type TableState = {
  term: string
  from: string
  to: string
  size: number
  page: number
  sort: number
  focus?: string
  task?: string
  group?: string
  order?: number
  descending?: boolean
  top?: number
  left?: number
}
const tables: InjectionKey<Map<string, TableState>> = Symbol('pageTables')
export function provideTables() {
  const cache = new Map<string, TableState>()
  provide(tables, cache)
}
export function tableHistory(name: string) {
  const cache = inject(tables)
  const key = history.state.aisEntry + ':' + name
  const handoff = 'handoff:' + key
  const previous = cache?.get(handoff)
  cache?.delete(handoff)
  return {
    saved: cache?.get(key) ?? previous,
    transfer: (state: TableState) =>
      cache?.set('handoff:' + history.state.aisEntry + ':' + name, state),
    save: (state: TableState) => cache?.set(key, state),
  }
}
