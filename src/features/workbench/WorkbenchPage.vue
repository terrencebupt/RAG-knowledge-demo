<script setup lang="ts">
import { computed } from 'vue'
import { FolderLock, PanelsTopLeft } from 'lucide-vue-next'
import { useSession } from '../../application/session'
import { profile } from '../../app/navigation'
import { grids } from '../../domain/knowledge'
import { MB } from '../../domain/documents'
import { usage } from '../../domain/workbench'
import { useBoard } from './board'
import BoardBlock from './BoardBlock.vue'
import BoardLayers from './BoardLayers.vue'
import BlockBoundary from './BlockBoundary.vue'
const s = useSession(),
  tools = useBoard(),
  { personal } = tools
const capacity = computed(
  () =>
    !s.boardFaults.capacity &&
    personal.value &&
    usage(personal.value.usedMB * MB, (personal.value.limitGB ?? 1) * 1024 * MB),
)
async function retryCapacity() {
  await s.refresh()
  if (!s.blocked) s.boardFaults.capacity = false
}
</script>
<template>
  <div class="wb-home">
    <header class="head">
      <h1>{{ (s.data?.displayName ?? profile[s.role].name).trim() || '访客' }}的工作台</h1>
      <div v-if="capacity" class="meter">
        <progress :value="capacity.percent" max="100" aria-label="个人库容量" /><strong
          >{{ capacity.percent }}%</strong
        >{{ capacity.text }}
      </div>
      <span v-else-if="!personal" class="caption">未分配可访问的个人库</span>
      <span v-else class="caption"
        >容量暂不可用 <button class="text-action" @click="retryCapacity">重试</button></span
      >
      <div class="actions">
        <RouterLink v-if="personal" class="action" :to="'/knowledge/' + personal.id + '/home'"
          ><FolderLock />个人知识库</RouterLink
        >
        <button v-else class="action" disabled><FolderLock />个人知识库</button>
        <RouterLink class="action" to="/workbench/edit"><PanelsTopLeft />配置工作台</RouterLink>
      </div>
    </header>
    <div class="blocks">
      <BlockBoundary title="我的待办"><BoardBlock :tools="tools" /></BlockBoundary>
      <div
        class="layout"
        v-for="r in s.data!.board.rows"
        :key="r.id"
        :style="{ gridTemplateColumns: grids[r.style] }"
      >
        <div class="column" v-for="(col, j) in r.columns" :key="j">
          <BlockBoundary
            v-for="w in col"
            :key="w.id"
            :title="w.title"
            :unavailable="w.kind === '动态' && s.boardFaults.feed"
            @retry="s.boardFaults.feed = false"
            ><BoardBlock :tools="tools" :tile="w"
          /></BlockBoundary>
        </div>
      </div>
    </div>
    <BoardLayers :tools="tools" />
  </div>
</template>
<style scoped>
.wb-home {
  padding: 0 var(--gutter) 32px;
}
.head,
.meter {
  display: flex;
  align-items: center;
  gap: 18px;
}
.head {
  height: 64px;
}
.head h1 {
  font-size: 20px;
  font-weight: 600;
  line-height: 28px;
  min-width: 0;
  text-overflow: ellipsis;
  white-space: nowrap;
  overflow: hidden;
}
.head .actions {
  margin-left: auto;
  flex: none;
  gap: 12px;
}
.head .action {
  height: 36px;
  width: 116px;
  padding: 0;
}
.meter {
  gap: 8px;
  color: var(--muted);
  font: var(--caption);
}
.meter strong {
  font-weight: 500;
  color: var(--secondary);
}
progress {
  appearance: none;
  width: 100px;
  height: 6px;
  border-radius: 5px;
  overflow: hidden;
}
progress::-webkit-progress-bar {
  background: var(--subtle);
}
progress::-webkit-progress-value {
  background: var(--accent);
}
.blocks,
.column,
.layout {
  display: grid;
  gap: 28px;
  min-width: 0;
  align-content: start;
  grid-template-columns: minmax(0, 1fr);
}
.layout {
  gap: 16px;
}
@media (max-width: 960px) {
  .meter progress {
    display: none;
  }
  .head {
    gap: 8px;
  }
  .head .actions {
    gap: 6px;
  }
}
</style>
