<script setup lang="ts">
import { computed, ref } from 'vue'
import { Search } from 'lucide-vue-next'
import { categories, describeAction } from '../../domain/flowCatalog'
import { actions, permitted, titles, triggers, type Kind } from '../../domain/pipeline'
import { icons, useStudio } from './studio'
const props = defineProps<{ trigger: boolean }>()
defineEmits<{ choose: [kind: Kind] }>()
const { s, studio } = useStudio()
const filter = ref(''),
  category = ref('知识库')
const allowed = (k: Kind) => permitted(studio.value.operators, k, s.role)
const display = (k: Kind) => (k === 'branch' ? '条件分支' : titles[k])
const groups = computed<Record<string, Kind[]>>((): Record<string, Kind[]> => {
  const q = filter.value.trim().toLowerCase()
  if (q)
    return {
      搜索结果: (props.trigger ? triggers : actions).filter((k) =>
        (titles[k] + display(k) + describeAction(k)).toLowerCase().includes(q),
      ),
    }
  if (props.trigger) return { 触发方式: triggers }
  return category.value === '知识库'
    ? { ...categories[category.value], 兼容动作: ['pass', 'branch', 'notify'] }
    : categories[category.value]
})
function selectCategory(name: string) {
  category.value = name
  filter.value = ''
}
</script>
<template>
  <div class="chooser stack">
    <label class="line"
      ><Search :size="18" /><input
        class="field"
        data-first
        type="search"
        aria-label="搜索动作"
        :placeholder="trigger ? '搜索触发方式' : '搜索执行动作'"
        v-model="filter"
    /></label>
    <div v-if="!trigger" class="group-tabs">
      <button
        v-for="(_, name) in categories"
        :key="name"
        :aria-pressed="!filter && category === name"
        @click="selectCategory(name)"
      >
        {{ name }}
      </button>
    </div>
    <section v-for="(kinds, name) in groups" :key="name">
      <h3>{{ name }}</h3>
      <div :class="{ two: !trigger, stack: trigger }">
        <button
          v-for="k in kinds"
          :key="k"
          class="pick line"
          :disabled="!allowed(k)"
          :aria-label="name === '兼容动作' ? titles[k] : display(k)"
          @click="$emit('choose', k)"
        >
          <span class="symbol" :class="k"><component :is="icons[k]" /></span
          ><span
            >{{ display(k) }}<small v-if="!allowed(k)">算子已停用或无使用权限</small
            ><small v-else-if="trigger">{{ describeAction(k) }}</small></span
          >
        </button>
      </div>
      <p v-if="!kinds.length" class="caption">没有匹配的动作</p>
    </section>
  </div>
</template>
<style scoped>
.group-tabs {
  display: flex;
  gap: 16px;
  border-bottom: 1px solid var(--line);
  position: sticky;
  top: 0;
  background: white;
  z-index: 1;
}
.group-tabs button {
  padding: 9px 1px;
  white-space: nowrap;
  border-bottom: 2px solid transparent;
}
.group-tabs button[aria-pressed='true'] {
  color: var(--blue);
  border-color: currentColor;
  font-weight: 600;
}
h3 {
  margin: 0 0 10px;
  color: var(--secondary);
}
.pick {
  border: 1px solid var(--border);
  text-align: left;
  border-radius: 10px;
  padding: 10px;
  font-size: 14px;
  min-height: 56px;
}
.pick:hover:enabled {
  background: var(--wash);
  border-color: #aec6fc;
}
.pick:disabled {
  opacity: 0.62;
}
small {
  display: block;
  color: var(--muted);
  margin-top: 4px;
}
</style>
