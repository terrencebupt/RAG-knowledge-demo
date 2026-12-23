<script setup lang="ts">
import { computed, ref } from 'vue'
import { Plus, X } from 'lucide-vue-next'
import { choices } from '../../domain/graph'
import type { Binding, Graph, Node, Type } from '../../domain/pipeline'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
const value = defineModel<Binding>()
const props = defineProps<{
  graph: Graph
  node: Node
  types: Type[]
  label: string
  compact?: boolean
}>()
const open = ref(false),
  search = ref(''),
  tab = ref('步骤变量')
const all = computed(() => choices(props.graph, props.node, props.types))
const list = computed(() =>
  all.value.filter(
    (c) =>
      (c.value.source === 'system'
        ? '系统变量'
        : c.value.source === 'variables'
          ? '流程变量'
          : '步骤变量') === tab.value &&
      c.text.toLowerCase().includes(search.value.trim().toLowerCase()),
  ),
)
function show() {
  search.value = ''
  tab.value = '步骤变量'
  open.value = true
}
function pick(v: Binding) {
  value.value = v
  open.value = false
}
</script>
<template>
  <div class="line binding">
    <button class="text-action" type="button" :aria-label="'插入变量 · ' + label" @click="show">
      <Plus :size="14" />插入变量
    </button>
    <template v-if="!compact && value"
      ><span class="cut badge pending">{{ value.label }}</span
      ><button :aria-label="'移除变量 · ' + label" class="icon-btn" @click="value = undefined">
        <X /></button
    ></template>
    <SurfaceLayer v-if="open" title="插入变量" @close="open = false">
      <div class="pipeline stack">
        <div class="tabs">
          <button
            v-for="name in ['步骤变量', '流程变量', '系统变量']"
            :key="name"
            :aria-pressed="name === tab"
            @click="tab = name"
          >
            {{ name }}
          </button>
        </div>
        <input class="field" placeholder="搜索节点或变量" v-model="search" data-first />
        <button
          class="choice"
          v-for="c in list"
          :key="c.value.source + '.' + c.value.key"
          @click="pick(c.value)"
        >
          {{ c.text }}
        </button>
        <p v-if="!list.length" class="caption">
          没有匹配的变量。可引用必经上游的{{ types.join('、') }}。
        </p>
      </div>
    </SurfaceLayer>
  </div>
</template>
<style scoped>
.binding {
  font-size: 12px;
}
.binding .text-action {
  flex: none;
  display: flex;
  align-items: center;
}
.choice {
  padding: 10px;
  text-align: left;
  border-radius: 8px;
  background: var(--aside);
  overflow-wrap: anywhere;
}
.choice:hover {
  background: var(--wash);
  color: var(--blue);
}
</style>
