import { computed, ref } from 'vue'
import { useLibrary } from '../knowledge/library'
import type { Operation } from '../../application/governance'
export function useHealth() {
  const { s, library, base } = useLibrary()
  const row = computed(() => s.data!.governance.find((r) => r.id === library.value?.id)!)
  const error = ref(''),
    revision = ref(row.value.revision)
  function reset() {
    error.value = ''
    revision.value = row.value.revision
  }
  async function save(intent: Operation, current = false) {
    const ok = await s.act({
      kind: 'governance',
      command: {
        library: row.value.id,
        revision: current ? row.value.revision : revision.value,
        intent,
      },
    })
    if (ok) reset()
    else error.value = s.notice
    return ok
  }
  return { s, row, base, library, error, save, reset }
}
