import { computed, ref, watch, inject, provide, type Ref, type InjectionKey } from 'vue'
import { useRoute } from 'vue-router'
import { useSession } from '../../application/session'
import type { ManagementChange } from '../../domain/management'
import type { Change } from '../../domain/system'
import { keyOf } from '../../domain/system'
import { useDirtyGuard } from '../../ui/useDirtyGuard'
import { uid, clone } from '../admin/shared'
export { uid, clone }
function create() {
  const s = useSession(),
    route = useRoute(),
    section = String(route.meta.menu).split('/').at(-1)!
  const data = computed(() => s.data!.settings),
    options = computed(() => s.data!.catalog)
  const can = (op: string) => !!s.data?.rights.includes(section + '.' + op)
  const rev = ref(data.value.rev),
    error = ref(''),
    dirty = ref(false),
    instance = ref(0)
  const conflict = computed(() => dirty.value && rev.value !== data.value.rev)
  const guard = useDirtyGuard(dirty, reset)
  function reset() {
    dirty.value = false
    rev.value = data.value.rev
    error.value = ''
    instance.value++
  }
  function begin() {
    rev.value = data.value.rev
    error.value = ''
    dirty.value = true
  }
  function end() {
    dirty.value = false
    error.value = ''
    rev.value = data.value.rev
  }
  async function save(change: Change) {
    if (s.busy) return false
    error.value = ''
    const command = {
      change: clone(change),
      attempt: uid(),
      revision: dirty.value ? rev.value : data.value.rev,
    }
    const ok = await s.act({
      kind: 'system',
      command,
    })
    if (!ok) {
      error.value = s.notice
      return false
    }
    if (change.op === 'management' && change.value.page === 'device-config' && change.value.lost) {
      if (!(await s.act({ kind: 'system', command }))) {
        error.value = s.notice
        return false
      }
      s.notify('模拟响应不明 · 已按原操作标识核对，保存成功')
    }
    end()
    return true
  }
  const confirm = ref<{ title: string; message: string; change: Change }>()
  function ask(title: string, message: string, change: Change) {
    begin()
    confirm.value = { title, message, change }
  }
  return {
    manage: (value: ManagementChange) => save({ op: 'management', value }),
    request: (title: string, message: string, value: ManagementChange) =>
      ask(title, message, { op: 'management', value }),
    office: computed(() => s.data!.office),
    s,
    section,
    data,
    options,
    can,
    rev,
    error,
    dirty,
    instance,
    conflict,
    guard,
    reset,
    begin,
    end,
    save,
    confirm,
    ask,
  }
}
const key: InjectionKey<ReturnType<typeof create>> = Symbol('settings')
export function init() {
  const c = create()
  provide(key, c)
  return c
}
export const useSettings = () => inject(key)!
// 临时勾选属于当前结果页。取消确认或只刷新会话不丢选择；换页、列表变化或保存后清空。
export function pageSelection(
  rows: Ref<{ id: string }[]>,
  page: Ref<number>,
  size: Ref<number>,
  query: Ref<string>,
) {
  const { data } = useSettings()
  const selected = ref<string[]>([])
  watch(
    [page, size, query, () => data.value.rev, () => JSON.stringify(rows.value.map((x) => x.id))],
    () => {
      selected.value = []
    },
  )
  return selected
}
export function listing<T>(rows: () => T[], text: (x: T) => string, cards = false, tab = '') {
  const s = useSession(),
    route = useRoute()
  const id = [
    'ais.settings',
    s.data!.context.epoch,
    s.role,
    s.data!.context.session,
    route.meta.menu,
    tab,
  ].join('.')
  const saved = JSON.parse(sessionStorage.getItem(id) ?? '{}')
  const term = ref<string>(saved.term ?? ''),
    query = ref(term.value),
    size = ref<number>(saved.size ?? (cards ? 24 : 10)),
    page = ref(1)
  const list = computed(() => rows().filter((row) => keyOf(text(row)).includes(keyOf(query.value))))
  const visible = computed(() =>
    list.value.slice((page.value - 1) * size.value, page.value * size.value),
  )
  function search(clear = false) {
    if (clear) term.value = ''
    query.value = term.value.trim()
    page.value = 1
  }
  watch([query, size], () =>
    sessionStorage.setItem(id, JSON.stringify({ size: size.value, term: query.value })),
  )
  return { term, query, size, page, list, visible, search }
}
