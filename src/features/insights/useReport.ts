import { ref, shallowRef, watch, onUnmounted, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useSession } from '../../application/session'
import type { Context } from '../../application/service'
import '../governance/governance.css'
import '../operations/operations.css'
import './insights.css'

export function useReport<T extends { now: number; scope: number }>(
  read: (c: Context, group: string) => Promise<T>,
  groups: string[],
) {
  const s = useSession(),
    router = useRouter(),
    route = useRoute(),
    ctx = s.data!.context
  const key = ['ais.report', ctx.epoch, ctx.role, history.state.aisEntry].join('/')
  const group = ref(
    groups.includes(String(route.query.group)) ? String(route.query.group) : groups[0],
  )
  const data = shallowRef<T>(),
    busy = ref(false),
    failure = ref(''),
    fail = ref(false),
    last = ref('')
  let generation = 0
  const readFresh = () => read(ctx, group.value)
  const stop = router.beforeEach(() =>
    sessionStorage.setItem(
      key + '/top',
      String(document.querySelector('.shell-body')?.scrollTop ?? 0),
    ),
  )
  onUnmounted(() => {
    generation++
    stop()
  })
  async function load(manual = false) {
    const request = ++generation
    busy.value = true
    const first = !data.value
    if (data.value?.scope !== s.data?.knowledge.accessRevision) data.value = undefined
    try {
      const fresh = await readFresh()
      if (request !== generation || s.role !== ctx.role) return
      if (manual && fail.value) {
        fail.value = false
        failure.value = '本次刷新失败，保留上次成功结果'
        return
      }
      data.value = fresh
      failure.value = ''
      last.value = new Date().toLocaleTimeString('zh-CN', {
        timeZone: 'Asia/Shanghai',
        hour12: false,
      })
      if (first) {
        await nextTick()
        if (request === generation)
          document
            .querySelector('.shell-body')
            ?.scrollTo(0, Number(sessionStorage.getItem(key + '/top')) || 0)
      }
    } catch (e) {
      if (request === generation) {
        failure.value = (e as Error).message
        data.value = undefined
      }
    } finally {
      if (request === generation) busy.value = false
    }
  }
  watch([() => s.data?.seq, () => s.data?.knowledge.accessRevision, group], () => load(), {
    immediate: true,
  })
  function change(value: string) {
    data.value = undefined
    failure.value = ''
    group.value = value
  }
  return { data, group, load, change, busy, failure, fail, last, readFresh, ctx, key }
}
