<script setup lang="ts">
import { ref, useId } from 'vue'
import { Ellipsis } from 'lucide-vue-next'
defineProps<{ label: string; text?: boolean }>()
const id = useId(),
  trigger = ref<HTMLElement>(),
  menu = ref<HTMLElement>()
function position() {
  const rect = trigger.value!.getBoundingClientRect()
  const el = menu.value!
  el.style.left = Math.max(8, rect.right - 168) + 'px'
  el.style.top = rect.bottom + 4 + 'px'
  if (rect.bottom + el.offsetHeight > innerHeight - 8)
    el.style.top = Math.max(8, rect.top - el.offsetHeight - 4) + 'px'
}
function move(e: KeyboardEvent) {
  const list = Array.from(menu.value!.querySelectorAll('button:enabled,a[href]')) as HTMLElement[]
  const i = list.indexOf(document.activeElement as HTMLElement)
  if (['ArrowUp', 'ArrowDown'].includes(e.key)) {
    e.preventDefault()
    list[(i + list.length + (e.key === 'ArrowDown' ? 1 : -1)) % list.length]?.focus()
  }
}
</script>
<template>
  <button
    ref="trigger"
    type="button"
    :class="text ? 'action' : 'icon-btn'"
    :aria-label="text ? label : '更多操作 ' + label"
    :popovertarget="id"
    @click="position"
  >
    <slot name="trigger"><Ellipsis /></slot>
  </button>
  <div
    ref="menu"
    class="more"
    popover="auto"
    :id="id"
    @toggle="position"
    @keydown="move"
    @click="menu?.hidePopover()"
  >
    <slot />
  </div>
</template>
<style scoped>
.more {
  position: fixed;
  inset: auto;
  margin: 0;
  border: 1px solid var(--line);
  padding: 5px;
  border-radius: 12px;
  width: 168px;
  max-height: calc(100vh - 16px);
  overflow: auto;
  box-shadow: 0 6px 20px #11182717;
}
.more :deep(a),
.more :deep(button) {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 8px 10px;
  border-radius: 6px;
  text-align: left;
}
.more :deep(button:disabled) {
  color: var(--muted);
  opacity: 0.55;
}
.more :deep(a:hover),
.more :deep(button:hover) {
  background: var(--subtle);
}
</style>
