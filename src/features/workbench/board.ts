import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useSession } from '../../application/session'
import { project, instancePath, inScope, type Entry, type Kind } from '../../domain/workbench'
import { canEnter, modulePath, modules } from '../../app/navigation'
import { change, documentAction } from '../knowledge/library'
import { members } from '../../domain/knowledge'
export const person = (id: string) => members[id as keyof typeof members]?.split(' · ')[0] ?? id
export type Section = Kind | '我的待办'
export function useBoard() {
  const session = useSession(),
    router = useRouter()
  const state = computed(() => session.data!)
  const data = computed(() =>
    project(state.value.knowledge.libraries, session.role, state.value.visits, state.value.todos),
  )
  const personal = computed(() =>
    state.value.knowledge.libraries.find(
      (l) => l.personal && l.owner === session.role && l.state === '使用中',
    ),
  )
  function path(index: number) {
    return modulePath(index < 2 ? modules[index].slug : instancePath(state.value.board, index))
  }
  const shortcuts = computed(() => [
    ...(personal.value
      ? [{ title: '个人知识库', path: '/knowledge/' + personal.value.id + '/home' }]
      : []),
    ...[
      { title: '知识库', path: '/knowledge' },
      { title: '智能体', path: '/agent' },
    ].filter((x) => canEnter(session.role, x.path, session.data?.rights)),
  ])
  function list(kind: Section, doc = false) {
    const d = data.value
    switch (kind) {
      case '我的关注':
        return doc ? d.watching : d.followed
      case '我的收藏':
        return d.favorites
      case '我的待办':
        return d.todos.filter((row) => inScope(row.task!, session.role, 'pending'))
      case '最近访问':
        return d.recent
      case '动态':
        return d.events
      case '推荐知识库':
        return d.spaces.filter((e) => ['A', 'B', 'finance', 'office'].includes(e.key))
      case '热门文档':
        return d.hot
      default:
        return []
    }
  }
  const selected = ref(''),
    removeType = ref<'favorite' | 'watching'>('watching'),
    issue = ref(''),
    taskId = ref('')
  const task = computed(() => data.value.todos.find((t) => t.key === taskId.value))
  const removing = computed(() =>
    (removeType.value === 'favorite'
      ? data.value.favorites
      : [...data.value.watching, ...data.value.followed]
    ).find((r) => r.key === selected.value),
  )
  watch(removing, (v) => {
    if (!v) selected.value = ''
  })
  function confirm(row: Entry, favorite = false) {
    issue.value = ''
    removeType.value = favorite ? 'favorite' : 'watching'
    selected.value = row.key
  }
  async function remove() {
    const r = removing.value
    if (!r) return
    const l = state.value.knowledge.libraries.find((l) => l.id === r.lib)
    if (!l) return
    const ok = r.item
      ? await documentAction(l, {
          op: 'mark',
          item: r.item.id,
          key: removeType.value,
          value: false,
        })
      : await change(l, { op: 'follow', value: false })
    if (ok) selected.value = ''
    else issue.value = session.notice
  }
  function open(row: Entry) {
    if (row.task) taskId.value = row.key
    else if (row.path) void router.push(row.path)
  }
  return {
    data,
    personal,
    shortcuts,
    path,
    list,
    open,
    confirm,
    remove,
    selected,
    removeType,
    removing,
    taskId,
    task,
    issue,
  }
}
export type BoardTools = ReturnType<typeof useBoard>
