import { provide, inject, type InjectionKey } from 'vue'

type TableState = {
  term: string
  from: string
  to: string
  size: number
  page: number
  sort: number
  focus?: string
}
const tables: InjectionKey<Map<string, TableState>> = Symbol('pageTables')
export function provideTables() {
  const cache = new Map<string, TableState>()
  provide(tables, cache)
}
export function tableHistory(name: string) {
  const cache = inject(tables)
  const key = history.state.aisEntry + ':' + name
  return { saved: cache?.get(key), save: (state: TableState) => cache?.set(key, state) }
}
