<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { itemPath, type Item } from '../../domain/knowledge'
import StatePanel from '../../ui/StatePanel.vue'
const props = defineProps<{ docs: Item[]; limit: number; libraryId: string }>()
const query = ref(''),
  page = ref(1)
const ranked = computed(() =>
  props.docs
    .filter((i) => i.views && i.name.toLowerCase().includes(query.value.trim().toLowerCase()))
    .sort((a, b) => b.views - a.views),
)
const pages = computed(() => Math.ceil(ranked.value.length / props.limit))
const offset = computed(() => (page.value - 1) * props.limit)
watch(query, () => (page.value = 1))
watch(pages, (n) => (page.value = Math.min(page.value, Math.max(1, n))))
</script>
<template>
  <input
    type="search"
    class="field"
    v-model="query"
    placeholder="搜索热门文档"
    aria-label="搜索热门文档"
  />
  <RouterLink
    class="rank"
    v-for="(item, n) in ranked.slice(offset, offset + limit)"
    :key="item.id"
    :to="itemPath(libraryId, item)"
    ><span class="tag">{{ offset + n + 1 }}</span
    ><span class="cut"
      >{{ item.name
      }}<small class="caption">{{ item.author }} · 最近查看 {{ item.updated }}</small></span
    ><span class="caption">{{ item.views }} 次</span></RouterLink
  >

  <div v-if="pages > 1" class="fields caption">
    <button class="plain" :disabled="page === 1" @click="page--">上一页</button>
    {{ page }} / {{ pages }}
    <button class="plain" :disabled="page >= pages" @click="page++">下一页</button>
  </div>
  <StatePanel v-if="!ranked.length" :text="query ? '没有匹配的文档' : '暂无热门文档'" />
</template>
<style scoped>
.rank {
  display: grid;
  grid-template-columns: 25px minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
}
.rank small {
  display: block;
}
</style>
