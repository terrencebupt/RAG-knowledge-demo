<script setup lang="ts">
import { ref, watch, computed } from 'vue'
import { ChevronLeft, ChevronRight } from 'lucide-vue-next'
const props = defineProps<{ count: number; teams?: boolean; cards?: boolean }>()
const size = defineModel<number>('size', { required: true }),
  page = defineModel<number>({ required: true })
const n = computed(() => Math.max(1, Math.ceil(props.count / size.value))),
  jump = ref(''),
  err = ref('')
watch(size, () => (page.value = 1))
watch(
  n,
  (v) => {
    if (page.value > v) page.value = v
  },
  { immediate: true },
)
watch(
  page,
  (v) => {
    err.value = ''
    jump.value = String(v)
  },
  { immediate: true },
)
function go() {
  const x = Number(jump.value)
  if (!Number.isInteger(x) || x < 1 || x > n.value) {
    jump.value = String(page.value)
    err.value = '请输入范围内的整数页码'
    return
  }
  err.value = ''
  page.value = x
}
</script>
<template>
  <div class="fields ad-pages">
    <span v-if="err" role="alert" class="field-error">{{ err }}</span>共 {{ count }} 条
    <select class="field" aria-label="每页条数" v-model.number="size">
      <option
        v-for="v in cards ? [24, 48, 96] : teams ? [12, 24, 48] : [10, 20, 50]"
        :key="v"
        :value="v"
      >
        {{ v }} 条/页
      </option>
    </select>
    <button class="icon-btn" aria-label="上一页" :disabled="page <= 1" @click="page--">
      <ChevronLeft />
    </button>
    <span>{{ page }} / {{ n }}</span>
    <button class="icon-btn" aria-label="下一页" :disabled="page >= n" @click="page++">
      <ChevronRight />
    </button>
    前往<input class="field" aria-label="跳转页码" v-model="jump" @keydown.enter.prevent="go" />页
  </div>
</template>
