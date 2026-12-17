import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useSession } from '../../application/session'
import type { Intent } from '../../domain/knowledgeCommands'
import { available, type LibraryView } from '../../domain/knowledge'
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
  lib.usedMB + ' MB / ' + (lib.personal ? '1' : '10') + ' GB'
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
