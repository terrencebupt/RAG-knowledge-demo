<script setup lang="ts">
import { computed, ref, watch, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  House,
  Folder,
  FileText,
  Table2,
  MessageSquare,
  Search,
  Trash2,
  ShieldCheck,
  Files,
  Settings,
  HardDrive,
  ScanSearch,
  CodeXml,
  ChartColumn,
  HeartPulse,
} from 'lucide-vue-next'
import { ancestors, available, itemPath, type LibraryView } from '../../domain/knowledge'
import MoreMenu from './MoreMenu.vue'
import { capacity } from './library'
const props = defineProps<{ library: LibraryView }>()
const route = useRoute(),
  router = useRouter()
const base = computed(() => '/knowledge/' + props.library.id)
const input = ref(''),
  term = ref(''),
  expanded = ref<string[]>([])
const treeRows = ref<HTMLElement>()
const rows = computed(() => {
  const items = props.library.items.filter((i) => available(props.library, i))
  if (term.value)
    return items
      .filter((i) => i.kind !== 'folder' && i.name.toLowerCase().includes(term.value))
      .map((item) => ({ item, depth: 0 }))
  const flat: { item: (typeof items)[number]; depth: number }[] = []
  function visit(parent: string, depth: number) {
    for (const item of items.filter((i) => i.parent === parent)) {
      flat.push({ item, depth })
      if (item.kind === 'folder' && expanded.value.includes(item.id)) visit(item.id, depth + 1)
    }
  }
  visit('0', 0)
  return flat
})
watch(
  () => route.path,
  () => {
    const current = props.library.items.find(
      (i) => i.id === (route.params.item ?? route.params.folder),
    )
    if (!current) return
    for (const i of ancestors(props.library, current.parent) ?? [])
      if (!expanded.value.includes(i.id)) expanded.value.push(i.id)
    if (current.kind === 'folder' && !expanded.value.includes(current.id))
      expanded.value.push(current.id)
    nextTick(() =>
      treeRows.value?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest' }),
    )
  },
  { immediate: true },
)
function toggle(id: string) {
  expanded.value = expanded.value.includes(id)
    ? expanded.value.filter((x) => x !== id)
    : [...expanded.value, id]
}
function search() {
  term.value = input.value.trim().toLowerCase()
  if (term.value && rows.value.length) router.push(itemPath(props.library.id, rows.value[0].item))
}
</script>
<template>
  <aside class="kb library-tree">
    <div class="tree-heading">
      <RouterLink to="/knowledge" aria-label="知识库" title="返回知识库" class="icon-btn"
        ><ArrowLeft
      /></RouterLink>
      <h2 class="cut" :title="library.name">{{ library.name }}</h2>
    </div>
    <form v-if="library.type !== '数据库直连'" class="tree-search" @submit.prevent="search">
      <Search :size="15" /><input
        type="search"
        placeholder="快速搜索文档标题"
        aria-label="快速搜索文档标题"
        v-model="input"
        @input="term = input.trim().toLowerCase()"
      />
    </form>
    <RouterLink class="entry" :to="base + '/home'"><House />主页</RouterLink>
    <template v-if="library.level >= 5">
      <RouterLink class="entry" :to="base + '/debug'"><ScanSearch />知识调试</RouterLink>
      <RouterLink class="entry" :to="base + '/open-api'"><CodeXml />API 接口</RouterLink>
      <RouterLink
        class="entry"
        :class="{ 'router-link-active': route.path.includes('/analysis/') }"
        :to="base + '/analysis/visits'"
        ><ChartColumn />知识分析</RouterLink
      >
    </template>
    <RouterLink
      v-if="library.level >= 4 && !library.personal && library.type === '通用知识库'"
      class="entry"
      :class="{ 'router-link-active': route.path.includes('/health') }"
      :to="base + '/health'"
      ><HeartPulse />知识健康</RouterLink
    >
    <div v-if="library.type === '数据库直连'" class="tree-rows">
      <RouterLink class="entry" :to="base + '/db-home'"><Files />数据模型</RouterLink>
    </div>
    <div v-else ref="treeRows" class="tree-rows">
      <RouterLink class="entry" :to="base + '/0/folder'"><Files />全部</RouterLink>
      <div
        class="node-row"
        v-for="{ item: i, depth } in rows"
        :key="i.id"
        :style="{ paddingLeft: Math.min(depth, 6) * 14 + 'px' }"
      >
        <button
          v-if="i.kind === 'folder'"
          :aria-label="(expanded.includes(i.id) ? '收起 ' : '展开 ') + i.name"
          :aria-expanded="expanded.includes(i.id)"
          @click="toggle(i.id)"
        >
          <component :is="expanded.includes(i.id) ? ChevronDown : ChevronRight" :size="15" />
        </button>
        <RouterLink :to="itemPath(library.id, i)" class="entry" :title="i.name"
          ><component
            :is="{ folder: Folder, qa: MessageSquare, table: Table2, file: FileText }[i.kind]"
          /><span class="cut">{{ i.name }}</span></RouterLink
        >
      </div>
      <p class="caption" v-if="!rows.length">{{ term ? '没有匹配的文档' : '暂无文档' }}</p>
    </div>
    <div v-if="library.level >= 5" class="tree-settings">
      <RouterLink v-if="!library.personal" class="entry" :to="base + '/permission'"
        ><ShieldCheck />权限配置</RouterLink
      >

      <MoreMenu label="知识库设置" text
        ><template #trigger><Settings />知识库设置</template>
        <RouterLink :to="base + '/setting'">基础配置</RouterLink
        ><template v-if="library.config"
          ><RouterLink :to="base + '/analyze'">解析配置</RouterLink
          ><RouterLink :to="base + '/map-index'">地图索引</RouterLink></template
        ><RouterLink v-if="!library.personal" :to="base + '/permission'"
          >权限配置</RouterLink
        ></MoreMenu
      >
    </div>
    <RouterLink
      v-if="library.level >= 5 && library.type !== '数据库直连'"
      class="entry"
      :to="base + '/recycle'"
      ><Trash2 />回收区</RouterLink
    >
    <div class="fields caption"><HardDrive :size="15" />已用 {{ capacity(library) }}</div>
  </aside>
</template>
<style scoped>
.library-tree {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: none;
  width: var(--tree);
  margin-right: 4px;
  padding: 22px 16px 18px;
  border-right: 1px solid var(--line);
}
.plain,
h2,
.fields,
.caption {
  margin-left: 10px;
}
.tree-heading,
.tree-settings {
  display: flex;
  align-items: center;
}
.tree-settings {
  justify-content: space-between;
  gap: 6px;
  border-top: 1px solid var(--line);
  padding-top: 10px;
}
.tree-heading .icon-btn {
  flex: none;
}
.node-row .entry svg {
  flex: none;
}

.tree-search {
  display: flex;
  align-items: center;
  gap: 8px;
  background: var(--subtle);
  border-radius: 9px;
  padding: 8px 11px;
  margin: 10px 0 12px;
  color: var(--secondary);
}
.tree-search input {
  border: none;
  background: transparent;
  width: 100%;
  min-width: 0;
  outline: none;
}
.tree-search:focus-within {
  outline: 2px solid var(--focus);
}
.entry {
  display: flex;
  align-items: center;
  gap: 9px;
  border-radius: 8px;
  min-height: 35px;
  padding: 6px 10px;
  min-width: 0;
  flex-shrink: 0;
}
.entry svg {
  width: 16px;
  height: 16px;
  color: var(--secondary);
}
.entry:hover {
  background: var(--aside);
}
.entry.router-link-active {
  background: var(--subtle);
  font-weight: 500;
}
.tree-rows {
  flex: 1;
  overflow: auto;
  border-top: 1px solid var(--line);
  padding-top: 12px;
  margin-top: 10px;
}
.node-row {
  display: flex;
  align-items: center;
  margin: 1px 0;
}
.node-row button {
  width: 22px;
  flex: none;
}
.node-row .entry {
  flex: 1;
  padding-left: 32px;
}
.node-row button + .entry {
  padding-left: 10px;
}
.fields {
  margin-top: 12px;
}
</style>
