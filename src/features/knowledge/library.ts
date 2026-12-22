import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useSession } from '../../application/session'
import type { Intent } from '../../domain/knowledgeCommands'
import { available, type LibraryView } from '../../domain/knowledge'
import { sizeText, MB } from '../../domain/documents'
import './library.css'
export function useLibrary() {
  const s = useSession(),
    route = useRoute()
  const library = computed(() =>
    s.data?.knowledge.libraries.find((l) => l.id === route.params.library && l.state === '使用中'),
  )
  const item = computed(() =>
    library.value?.items.find((i) => i.id === route.params.item && available(library.value!, i)),
  )
  const base = computed(() => '/knowledge/' + route.params.library)
  return { s, library, item, base }
}
export function change(lib: LibraryView, intent: Intent, revision = lib.revision) {
  return useSession().act({
    kind: 'knowledge',
    command: { op: 'change', id: lib.id, revision, intent },
  })
}
export const capacity = (lib: LibraryView) =>
  (lib.usedMB ? sizeText(lib.usedMB * MB) : '0 MB') +
  ' / ' +
  (lib.limitGB ?? (lib.personal ? 1 : 10)) +
  ' GB'
export function useCopy() {
  const fallback = ref('')
  async function copy(value: string) {
    const session = useSession()
    try {
      await navigator.clipboard.writeText(value)
      session.notify('已复制知识库 ID')
    } catch {
      fallback.value = value
    }
  }
  return { copy, fallback }
}
export function documentAction(
  lib: LibraryView,
  intent: import('../../application/documents').DocumentIntent,
  revision = lib.revision,
) {
  return useSession().act({ kind: 'document', command: { library: lib.id, revision, intent } })
}
export function useFollowing() {
  const s = useSession(),
    target = ref(''),
    failure = ref('')
  const removing = computed(() =>
    s.data?.knowledge.libraries.find(
      (l) => l.id === target.value && l.followed && l.state === '使用中',
    ),
  )
  function toggleFollow(lib: LibraryView) {
    failure.value = ''
    if (lib.followed) target.value = lib.id
    else void change(lib, { op: 'follow', value: true })
  }
  async function unfollow() {
    if (!removing.value) return
    if (await change(removing.value, { op: 'follow', value: false })) target.value = ''
    else failure.value = s.notice
  }
  return { removing, toggleFollow, unfollow, failure, dismiss: () => (target.value = '') }
}
export function saveAdvanced(
  lib: LibraryView,
  intent: import('../../application/advanced').AdvancedIntent,
  revision = lib.revision,
) {
  return useSession().act({ kind: 'advanced', command: { library: lib.id, revision, intent } })
}
