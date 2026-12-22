<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, nextTick } from 'vue'
import { X } from 'lucide-vue-next'
const props = withDefaults(
  defineProps<{
    title: string
    mode?: 'modal' | 'drawer' | 'search' | 'menu'
    height?: number
    width?: number
    locked?: boolean
    submenu?: boolean
  }>(),
  { mode: 'modal', width: 480 },
)
const emit = defineEmits<{ close: [] }>()
const dialog = ref<HTMLDialogElement>()
const language = () => document.documentElement.lang
const trigger = document.activeElement
const entry = history.state?.aisEntry
const composing = ref(false)
function cancel() {
  if (!composing.value) emit('close')
}
function dismiss(e: MouseEvent) {
  if (props.locked || e.target !== dialog.value) return
  const r = dialog.value.getBoundingClientRect()
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
    emit('close')
}
function key(e: KeyboardEvent) {
  if (e.isComposing || e.defaultPrevented) return
  if (e.repeat && e.key === 'Enter') {
    e.preventDefault()
    return
  }
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    emit('close')
    return
  }
  if (e.key !== 'Tab') return
  const list = Array.from(
    dialog.value!.querySelectorAll<HTMLElement>(
      'a[href],button:enabled,input:enabled,select:enabled,textarea:enabled,[tabindex="0"]',
    ),
  ).filter((n) => n.tabIndex >= 0 && n.getClientRects().length)
  if (!list.length) {
    e.preventDefault()
    return
  }
  const i = list.indexOf(document.activeElement as HTMLElement)
  if (i < 0 || (e.shiftKey ? i === 0 : i === list.length - 1)) {
    e.preventDefault()
    list[e.shiftKey ? list.length - 1 : 0].focus()
  }
}
onMounted(() => {
  const el = dialog.value!
  el.showModal()
  const target =
    el.querySelector<HTMLElement>('[data-first]') ?? el.querySelector<HTMLElement>('.layer-title')
  target?.focus({ preventScroll: true })
})
onBeforeUnmount(() => {
  dialog.value?.close()
  nextTick(() => {
    if (entry !== history.state?.aisEntry) return
    if (
      trigger instanceof HTMLElement &&
      trigger !== document.body &&
      trigger.isConnected &&
      !trigger.matches(':disabled')
    )
      trigger.focus({ preventScroll: true })
    else if (!document.querySelector('dialog[open]'))
      document
        .querySelector<HTMLElement>(props.mode === 'search' ? '.search-box' : '.account')
        ?.focus({ preventScroll: true })
  })
})
</script>
<template>
  <Teleport to="body">
    <dialog
      ref="dialog"
      :class="['surface', mode, { child: submenu }]"
      :style="{ width: props.width + 'px', height: props.height ? props.height + 'px' : undefined }"
      :aria-label="title"
      @keydown="key"
      @compositionstart="composing = true"
      @compositionend="composing = false"
      @cancel.prevent="cancel"
      @click="dismiss"
    >
      <template v-if="mode === 'modal' || mode === 'drawer'">
        <header>
          <h2 class="layer-title" tabindex="-1">{{ title }}</h2>
          <button
            class="icon-btn"
            :aria-label="language() === 'en' ? 'Close' : '关闭'"
            @click="emit('close')"
          >
            <X />
          </button>
        </header>
        <div class="layer-body"><slot /></div>
        <footer v-if="$slots.actions" class="actions"><slot name="actions" /></footer>
      </template>
      <slot v-else />
    </dialog>
  </Teleport>
</template>
<style scoped>
.surface {
  padding: 0;
  border: 0;
  border-radius: var(--radius-lg);
  color: var(--ink);
  max-width: calc(100vw - 32px);
  max-height: calc(100dvh - 32px);
  box-shadow: 0 16px 60px #17182029;
  overflow: hidden;
}
.surface[open] {
  display: flex;
  flex-direction: column;
}
.surface::backdrop {
  background: rgb(9 9 11 / 35%);
}
.drawer {
  margin: 0 0 0 auto;
  max-height: 100dvh;
  height: 100dvh;
  border-radius: 0;
}
.search {
  margin: 7vh auto 0;
  max-height: 86vh;
}
.menu {
  margin: auto 0 44px 0;
  max-height: calc(100dvh - 54px);
  border: 1px solid var(--line);
  border-radius: 13px;
  box-shadow: 0 4px 22px #18181b1c;
  overflow: auto;
}
.menu.child {
  margin-left: 226px;
  margin-bottom: 110px;
}
.menu::backdrop {
  background: transparent;
}
header,
footer {
  flex: none;
  padding: 16px 22px;
  display: flex;
  align-items: center;
  justify-content: space-between;
}
header {
  border-bottom: 1px solid var(--line);
}
footer {
  border-top: 1px solid var(--line);
}
.layer-title {
  font-size: 17px;
  font-weight: 600;
  outline: none;
}
.layer-body {
  flex: 1 1 auto;
  overflow: auto;
  overscroll-behavior: contain;
  padding: 22px;
}
</style>
