import { onBeforeUnmount, ref, watch, type Ref } from 'vue'
import { useRouter } from 'vue-router'

const forms = new Set<Ref<boolean>>()
export const hasUnsaved = (except?: Ref<boolean>) =>
  Array.from(forms).some((d) => d !== except && d.value)
export function useDirtyGuard(
  dirty: Ref<boolean>,
  close: () => void,
  saving?: () => Promise<void> | undefined,
) {
  forms.add(dirty)
  const confirming = ref(false)
  let pending: ((allow: boolean) => void) | undefined
  const unregister = useRouter().beforeEach(async () => {
    const pendingSave = saving?.()
    if (pendingSave) await pendingSave
    if (!dirty.value) return true
    if (pending) return false
    confirming.value = true
    return new Promise<boolean>((resolve) => {
      pending = resolve
    })
  })
  function requestClose() {
    if (dirty.value) confirming.value = true
    else close()
  }
  function decide(discard: boolean) {
    confirming.value = false
    const navigate = pending
    pending = undefined
    if (navigate) navigate(discard)
    else if (discard) close()
  }
  function warn(event: BeforeUnloadEvent) {
    event.preventDefault()
    event.returnValue = true
  }
  watch(
    dirty,
    (changed, _, cleanup) => {
      if (!changed) return
      window.addEventListener('beforeunload', warn)
      cleanup(() => window.removeEventListener('beforeunload', warn))
    },
    { immediate: true },
  )
  onBeforeUnmount(() => {
    forms.delete(dirty)
    unregister()
    pending?.(false)
  })
  return { confirming, requestClose, decide }
}
