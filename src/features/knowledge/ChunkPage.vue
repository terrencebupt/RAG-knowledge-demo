<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Search, Plus, Merge } from 'lucide-vue-next'
import type { LibraryView, ItemView } from '../../domain/knowledge'
import { mergeParts, type Part, type Version } from '../../domain/documents'
import { documentAction } from './library'
import { useSession } from '../../application/session'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
import ConfirmBox from '../../ui/ConfirmBox.vue'
import { useDirtyGuard } from '../../ui/useDirtyGuard'
import Pager from './Pager.vue'
const props = defineProps<{
  item: ItemView
  library: LibraryView
  version: Version
  parts: Part[]
  editable: boolean
}>()
const s = useSession(),
  router = useRouter(),
  revision = props.library.revision
const draft = ref<Part[]>(),
  page = ref(1),
  term = ref(''),
  word = ref(''),
  selected = ref<number[]>([])
const parts = computed(() => draft.value ?? props.parts)
const filtered = computed(() =>
  parts.value.map((p, i) => ({ ...p, i })).filter((p) => p.text.toLowerCase().includes(word.value)),
)
const shown = computed(() => filtered.value.slice((page.value - 1) * 12, page.value * 12))
const index = ref(0),
  dialog = ref(''),
  issue = ref(''),
  candidate = ref(''),
  merged = ref<Part[]>(),
  failed = ref(false)
const dirty = computed(() => !!draft.value && props.editable)
const { confirming, decide } = useDirtyGuard(dirty, () => {})
watch(
  () => props.editable,
  (ok) => {
    if (!ok) {
      draft.value = undefined
      dialog.value = ''
    }
  },
)
function search() {
  page.value = 1
  word.value = term.value.trim().toLowerCase()
  selected.value = []
}
function show(label: string, i = 0) {
  issue.value = ''
  index.value = i
  failed.value = false
  candidate.value = label === '知识精调' ? '请核对以下事项。' + parts.value[i].text : ''
  if (label === '合并切片') {
    try {
      merged.value = mergeParts(parts.value, selected.value)
      candidate.value = merged.value[Math.min(...selected.value)].text
    } catch (e) {
      issue.value = (e as Error).message
      return
    }
  }
  dialog.value = label
}
function accept() {
  if (!candidate.value.trim()) {
    issue.value = '切片内容不能为空'
    return
  }
  const copy = parts.value.slice()
  const text = candidate.value.trim()
  if (dialog.value === '合并切片') draft.value = merged.value
  else {
    if (dialog.value === '新增切片') copy.push({ page: copy.at(-1)?.page ?? 1, text })
    else copy[index.value] = { ...copy[index.value], text }
    draft.value = copy
  }
  selected.value = []
  dialog.value = issue.value = ''
}
async function publish() {
  if (!draft.value) return
  const ok = await documentAction(
    props.library,
    {
      op: 'revise',
      item: props.item.id,
      n: props.version.n,
      parts: draft.value.map((p) => ({ ...p })),
    },
    revision,
  )
  if (ok) {
    draft.value = undefined
    router.replace('/knowledge/' + props.library.id + '/' + props.item.id + '/preview')
  } else issue.value = s.notice
}
</script>
<template>
  <div class="inner stack">
    <form class="fields" @submit.prevent="search">
      <input
        class="field"
        v-model="term"
        style="width: 230px"
        type="search"
        placeholder="搜索切片"
      /><button class="action"><Search />查询</button>
      <span class="caption">v{{ version.n }} · {{ draft ? '修订稿' : '原文切片' }}</span>
      <template v-if="editable">
        <button type="button" class="action push" @click="show('新增切片')">
          <Plus />新增切片
        </button>
        <button type="button" class="action" @click="show('合并切片')"><Merge />合并切片</button>
        <button
          v-if="draft"
          type="button"
          class="action primary"
          @click="publish"
          :disabled="s.busy"
        >
          发布修订
        </button></template
      >
    </form>
    <p class="field-error" role="alert" v-if="issue && !dialog">{{ issue }}</p>
    <p class="caption" v-if="!filtered.length">
      {{ parts.length ? '没有匹配的切片' : '暂无解析结果' }}
    </p>
    <section class="section stack" v-for="p in shown" :key="p.i">
      <div class="fields">
        <input
          v-if="editable"
          :aria-label="'选择切片 ' + (p.i + 1)"
          v-model="selected"
          type="checkbox"
          :value="p.i"
        />
        <span class="tag">#{{ p.i + 1 }}</span
        ><span class="caption">第 {{ p.page }} 页　{{ Array.from(p.text).length }} 字</span>
        <button class="plain push" @click="show('摘要标签', p.i)">摘要标签</button>
        <button class="text-action" v-if="editable" @click="show('知识精调', p.i)">知识精调</button>
      </div>
      <p>{{ p.text }}</p>
    </section>
    <Pager :total="filtered.length" :size="12" v-model="page" />
    <SurfaceLayer v-if="dialog" :title="dialog" @close="dialog = ''">
      <div class="kb stack">
        <template v-if="dialog === '摘要标签'"
          ><p>{{ parts[index].text.slice(0, 100) }}</p>
          <span class="caption"
            >摘要样例 ·
            {{
              item.labels
                ?.map((id) => s.data!.catalog.labels.find((t) => t.id === id)?.name ?? id)
                .join('、') || '暂无标签'
            }}</span
          ></template
        >
        <template v-else>
          <template v-if="dialog === '知识精调'"
            ><strong>原文</strong>
            <p>{{ parts[index].text }}</p>
            <span>候选内容 · 本地模拟</span>
            <label><input type="checkbox" v-model="failed" /> 模拟精调失败</label></template
          >
          <p v-if="failed" class="field-error">生成失败，已保留原文</p>
          <textarea
            v-else
            class="field"
            aria-label="切片内容"
            :readonly="dialog === '合并切片'"
            v-model="candidate"
          />
          <p class="field-error" v-if="issue">{{ issue }}</p>
          <div class="actions">
            <button class="action" @click="dialog = ''">取消</button
            ><button :disabled="failed" class="action solid" @click="accept">
              {{ dialog === '知识精调' ? '采纳' : '确认' }}
            </button>
          </div>
        </template>
      </div></SurfaceLayer
    >
    <ConfirmBox
      v-if="confirming"
      title="放弃切片修订"
      accept="放弃更改"
      @close="decide(false)"
      @confirm="decide(true)"
      >未发布的修改将丢失。</ConfirmBox
    >
  </div>
</template>
<style scoped>
p {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  line-height: 1.8;
}
.section {
  padding: 16px 20px;
  gap: 10px;
}
</style>
