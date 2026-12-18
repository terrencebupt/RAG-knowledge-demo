<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { beijing, published } from '../../domain/documents'
import { available, effective, itemPath } from '../../domain/knowledge'
import { copy, type Link } from '../../domain/agents'
import { useSession } from '../../application/session'
import Pager from '../knowledge/Pager.vue'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
import ConfirmBox from '../../ui/ConfirmBox.vue'
const links = defineModel<Link[]>({ required: true })
const s = useSession(),
  term = ref(''),
  type = ref(''),
  page = ref(1),
  index = ref(-1),
  remove = ref(-1),
  edit = ref<Link>()
const types = ['预设问题', '本地页面', '授权文档']
const docs = computed(() =>
  s.data!.knowledge.libraries.flatMap((l) =>
    l.items
      .filter((i) => {
        const v = published(i)
        return (
          i.kind !== 'folder' &&
          available(l, i) &&
          v?.publishedAt &&
          v.stage === '处理完成' &&
          effective(v)
        )
      })
      .map((i) => ({ path: itemPath(l.id, i), label: l.name + ' / ' + i.name })),
  ),
)
watch(docs, (available) => {
  const lost = (x: Link) =>
    x.type === '授权文档' && x.target && !available.some((d) => d.path === x.target)
  if (edit.value && lost(edit.value)) edit.value = undefined
  for (const x of links.value) {
    if (lost(x)) {
      x.title = '目标暂不可访问'
      x.target = ''
    }
  }
})
const list = computed(() =>
  links.value
    .map((x, i) => ({ x, i }))
    .filter(
      ({ x }) => x.title.includes(term.value.trim()) && (!type.value || x.type === type.value),
    ),
)
function open(i = -1) {
  index.value = i
  edit.value =
    i < 0
      ? { title: '', type: '预设问题', target: '', order: links.value.length, at: beijing() }
      : copy(links.value[i])
}
function apply() {
  if (!edit.value) return
  links.value.splice(index.value < 0 ? links.value.length : index.value, 1, edit.value)
  links.value.sort((a, b) => a.order - b.order)
  edit.value = undefined
}
</script>
<template>
  <div class="fields ag-tools">
    <input class="field" v-model="term" placeholder="查询标题" @input="page = 1" /><select
      class="field"
      v-model="type"
      @change="page = 1"
    >
      <option value="">全部类型</option>
      <option v-for="t in types" :key="t">{{ t }}</option></select
    ><button
      class="action"
      @click="
        () => {
          term = type = ''
          page = 1
        }
      "
    >
      重置查询</button
    ><button class="action" @click="open()">新增导航</button>
  </div>
  <div v-for="{ x, i } in list.slice((page - 1) * 10, page * 10)" :key="i" class="ag-row fields">
    {{ x.order }} · {{ x.title }} · {{ x.type }}<small>{{ x.at }}</small
    ><button class="text-action ag-push" @click="open(i)">编辑</button
    ><button @click="remove = i">删除</button>
  </div>
  <Pager v-model="page" :total="list.length" :size="10" />
  <SurfaceLayer v-if="edit" title="导航设置" @close="edit = undefined">
    <div class="stack">
      <label>标题<input class="field" v-model="edit.title" /></label
      ><label
        >类型<select class="field" v-model="edit.type" @change="edit.target = ''">
          <option v-for="t in types" :key="t">{{ t }}</option>
        </select></label
      >
      <label
        >目标<input v-if="edit.type === '预设问题'" class="field" v-model="edit.target" /><select
          v-else-if="edit.type === '授权文档'"
          class="field"
          v-model="edit.target"
        >
          <option v-for="x in docs" :key="x.path" :value="x.path">{{ x.label }}</option>
        </select>
        <select v-else class="field" v-model="edit.target">
          <option value="/home">首页</option>
          <option value="/workbench">工作台</option>
          <option value="/agent">智能体</option>
          <option value="/knowledge">知识库</option>
        </select></label
      ><label>排序<input class="field" type="number" v-model.number="edit.order" /></label>
    </div>
    <template #actions
      ><button
        class="action solid"
        @click="apply"
        :disabled="
          !edit.title.trim() ||
          !edit.target.trim() ||
          !Number.isInteger(edit.order) ||
          edit.order < 0
        "
      >
        确认
      </button></template
    >
  </SurfaceLayer>
  <ConfirmBox
    v-if="remove >= 0"
    title="删除此导航？"
    accept="删除"
    @close="remove = -1"
    @confirm="
      () => {
        links.splice(remove, 1)
        remove = -1
      }
    "
  />
</template>
