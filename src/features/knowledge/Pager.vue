<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ChevronLeft, ChevronRight } from 'lucide-vue-next'
const props = defineProps<{ total: number; size: number }>()
const page = defineModel<number>({ required: true })
const pages = computed(() => Math.max(1, Math.ceil(props.total / props.size)))
const jump = ref(String(page.value))
watch(pages, (count) => (page.value = Math.min(page.value, count)), { immediate: true })
watch(page, (n) => (jump.value = String(n)))
function go() {
  const n = Number(jump.value)
  if (Number.isInteger(n) && n >= 1 && n <= pages.value) page.value = n
  jump.value = String(page.value)
}
</script>
<template>
  <div class="fields paging">
    <span>共 {{ total }} 条</span><span class="tag-small">{{ size }} 条/页</span>
    <button class="icon-btn" aria-label="上一页" :disabled="page <= 1" @click="page--">
      <ChevronLeft />
    </button>
    <span>{{ page }} / {{ pages }}</span>
    <button class="icon-btn" aria-label="下一页" :disabled="page >= pages" @click="page++">
      <ChevronRight /></button
    >前往<input class="field" aria-label="跳转页码" v-model="jump" @keydown.enter="go" />页
  </div>
</template>
