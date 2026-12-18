<script setup lang="ts">
import { computed, ref } from 'vue'
import { bound, type Config } from '../../domain/agents'
import { useSession } from '../../application/session'
import Pager from '../knowledge/Pager.vue'
const c = defineModel<Config>({ required: true })
const s = useSession(),
  space = ref(false),
  word = ref(''),
  category = ref(''),
  page = ref(1)
const libraries = computed(() => s.data!.knowledge.libraries.filter((l) => l.state === '使用中'))
const ids = computed(() => libraries.value.map((l) => l.id))
const filtered = computed(() =>
  libraries.value.filter(
    (l) =>
      (!category.value || l.category === category.value) &&
      l.name.toLowerCase().includes(word.value.trim().toLowerCase()),
  ),
)
</script>
<template>
  <section class="stack">
    <div class="fields ag-tools">
      <button :class="{ selected: !space }" @click="space = false">知识库</button
      ><button :class="{ selected: space }" @click="space = true">知识空间</button
      ><button class="text-action ag-push" @click="space ? (c.space = false) : (c.libraries = [])">
        清空
      </button>
    </div>
    <template v-if="!space">
      <div class="ag-pairs">
        <select class="field" v-model="category" aria-label="分类" @change="page = 1">
          <option value="">全部分类</option>
          <option v-for="x in new Set(libraries.map((l) => l.category).filter(Boolean))" :key="x">
            {{ x }}
          </option>
        </select>
        <input class="field" v-model="word" placeholder="搜索知识库" @input="page = 1" />
      </div>
      <label v-for="l in filtered.slice((page - 1) * 6, page * 6)" :key="l.id" class="ag-row fields"
        ><input type="checkbox" v-model="c.libraries" :value="l.id" />{{ l.name
        }}<small class="ag-push">{{ l.type }}</small></label
      >
      <Pager :total="filtered.length" :size="6" v-model="page" />
    </template>
    <label v-else-if="ids.includes('A') && ids.includes('B')"
      ><input type="checkbox" v-model="c.space" />业务知识空间 · 差旅制度库、员工培训资料</label
    >
    <p v-else>暂无可选空间</p>
    <div class="fields">
      有效来源 {{ bound(c).filter((x) => ids.includes(x)).length }}
      <button
        class="ag-tag"
        v-for="id in bound(c)"
        :key="id"
        @click="
          () => {
            c.libraries = c.libraries.filter((i) => i !== id)
            if (['A', 'B'].includes(id)) c.space = false
          }
        "
      >
        {{ libraries.find((l) => l.id === id)?.name ?? '来源已失效' }} ×
      </button>
    </div>
  </section>
</template>
