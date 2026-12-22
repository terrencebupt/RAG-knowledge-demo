<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { FileText, Search } from 'lucide-vue-next'
import type { LibraryView } from '../../domain/knowledge'
import type { Online, Template } from '../../domain/advanced'
import { textUpload } from '../../application/advanced'

import { saveAdvanced, useLibrary, documentAction } from './library'
import OnlineEditor from './OnlineEditor.vue'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
const props = defineProps<{ library: LibraryView; mode: string; parent: string }>(),
  emit = defineEmits<{ close: []; done: [] }>()
const { s } = useLibrary(),
  router = useRouter()
const initial = ref<Online | undefined>(
  props.mode === '创建在线 Excel'
    ? { title: '', text: '', grid: Array.from({ length: 6 }, () => Array(5).fill('')) }
    : props.mode === '创建空白文档'
      ? { title: '', text: '' }
      : undefined,
)
const templates = computed<Template[]>(() => [
  {
    category: '项目管理',
    title: '项目周报',
    text: '## 本周进展\n- 工作成果\n- 待解决问题\n\n## 下周计划\n- 重点任务',
  },
  { category: '项目管理', title: '项目复盘', text: '## 目标与结果\n\n## 经验总结\n\n## 改进行动' },
  {
    category: '协同办公',
    title: '会议纪要',
    text: '## 会议信息\n时间、地点、参会人\n\n## 议题与结论\n\n## 待办事项',
  },
  { category: '协同办公', title: '差旅申请', text: '## 出差目的\n\n## 行程安排\n\n## 费用预算' },
  ...s.data!.catalog.templates,
  ...(props.library.templates ?? []),
])
const query = ref(''),
  category = ref('全部'),
  chosen = ref(''),
  creating = ref(false),
  custom = ref({ title: '', text: '', category: '我的模板' })
const filtered = computed(() =>
  templates.value.filter(
    (t) =>
      (category.value === '全部' || t.category === category.value) &&
      t.title.includes(query.value.trim()),
  ),
)
const current = computed(
  () => filtered.value.find((t) => (t.id ?? t.title) === chosen.value) ?? filtered.value[0],
)
const issue = ref(''),
  url = ref(''),
  title = ref(''),
  preview = ref(''),
  revision = ref(props.library.revision)
async function saveTemplate() {
  if (templates.value.some((t) => t.title === custom.value.title)) {
    issue.value = '模板名重复'
    return
  }
  if (
    await saveAdvanced(props.library, { op: 'template', template: custom.value }, revision.value)
  ) {
    category.value = '我的模板'
    query.value = ''
    chosen.value = custom.value.title
    creating.value = false
    custom.value = { title: '', text: '', category: '我的模板' }
    revision.value = props.library.revision
    issue.value = ''
  } else issue.value = s.notice
}
const site = 'https://example.com/guide'
function useSample() {
  url.value = site
  preview.value = ''
  title.value = '出差归档指南'
}
function webpage() {
  issue.value = preview.value = ''
  try {
    const u = new URL(url.value)
    if (!['http:', 'https:'].includes(u.protocol)) throw Error()
    if (!title.value.trim()) {
      issue.value = '请填写标题'
      return
    }
    if (u.href !== site) {
      issue.value = '未找到本地快照，未发起网络请求'
      return
    }
    preview.value = '出差归档指南\n请在返程后整理行程单和费用凭证，提交部门负责人复核。'
  } catch {
    issue.value = '请输入有效的 HTTP(S) 地址'
  }
}
let version = 0
async function convert(input: File | string | undefined) {
  const current = ++version
  issue.value = preview.value = title.value = ''
  if (!input) return
  try {
    const { prepare, sample } = await import('./prepare')
    const file = typeof input === 'string' ? await sample(input) : input
    if (!/\.(txt|docx)$/i.test(file.name)) throw Error('仅支持 UTF-8 TXT 或内置 DOCX 样例')
    const result = await prepare(file, props.library.config)
    if (current === version) {
      preview.value = result.text
      title.value = file.name.replace(/\.[^.]+$/, '')
    }
  } catch (e) {
    if (current === version) issue.value = (e as Error).message
  }
}
async function confirm() {
  if (!preview.value || !title.value.trim()) return
  if (props.mode === '网页') {
    if (
      await documentAction(
        props.library,
        {
          op: 'upload',
          parent: props.parent,
          files: [textUpload(title.value, preview.value, props.library)],
        },
        revision.value,
      )
    )
      emit('done')
    else issue.value = s.notice
  } else {
    const id = crypto.randomUUID()
    if (
      await saveAdvanced(
        props.library,
        {
          op: 'draft',
          parent: props.parent,
          id,
          submit: false,
          content: { title: title.value, text: preview.value },
        },
        revision.value,
      )
    )
      router.push('/knowledge/' + props.library.id + '/' + id + '/preview')
    else issue.value = s.notice
  }
}
</script>
<template>
  <OnlineEditor
    v-if="initial"
    :initial="initial"
    :library="library"
    :parent="parent"
    @close="emit('close')"
  />
  <SurfaceLayer
    v-else-if="mode === '模板创建文档'"
    title="模板创建文档"
    :width="1210"
    :height="680"
    @close="emit('close')"
  >
    <div class="kb stack">
      <div class="fields">
        <Search :size="17" /><input
          data-first
          class="field"
          style="width: 280px"
          type="search"
          placeholder="搜索模板"
          aria-label="搜索模板"
          v-model="query"
        />
        <button class="action push" @click="initial = { title: '', text: '' }">创建空白文档</button
        ><button class="action" @click="creating = true">创建模板</button>
      </div>
      <div class="chips">
        <button
          v-for="v in new Set([
            '全部',
            '项目管理',
            '协同办公',
            '我的模板',
            ...templates.map((t) => t.category),
          ])"
          :key="v"
          :aria-pressed="category === v"
          @click="category = v"
        >
          {{ v }}
        </button>
      </div>
      <div class="layout">
        <div class="stack">
          <button
            v-for="t in filtered"
            :key="t.id ?? t.title"
            :class="{ active: current === t }"
            class="section fields"
            @click="chosen = t.id ?? t.title"
          >
            <FileText />{{ t.title }}<small class="caption push">{{ t.category }}</small>
          </button>
          <p class="caption" v-if="!filtered.length">没有匹配的模板</p>
        </div>
        <div v-if="creating" class="subtle stack">
          <input class="field" placeholder="模板名称" v-model.trim="custom.title" /><textarea
            class="field"
            style="height: 250px"
            v-model="custom.text"
            placeholder="模板正文"
          />
          <p class="field-error">{{ issue }}</p>
          <div class="fields">
            <button class="action" @click="creating = false">取消</button
            ><button class="action primary" @click="saveTemplate">保存模板</button>
          </div>
        </div>
        <div v-else-if="current" class="subtle stack">
          <div class="line">
            <h2>{{ current.title }}</h2>
            <button
              class="action primary"
              @click="
                initial = {
                  title: current.title,
                  text: current.text,
                  template: current.id ? { id: current.id, version: current.version! } : undefined,
                }
              "
            >
              使用模板
            </button>
          </div>
          <div class="section" style="min-height: 304px; white-space: pre-wrap; line-height: 2">
            {{ current.text }}
          </div>
        </div>
      </div>
    </div></SurfaceLayer
  >
  <SurfaceLayer v-else :title="mode" :width="650" @close="emit('close')"
    ><div class="kb stack">
      <template v-if="mode === '网页'"
        ><p class="caption">仅读取本地快照，不访问外部网址。</p>
        <label class="label"
          >网页地址<input
            class="field"
            data-first
            v-model.trim="url"
            @input="preview = ''"
            :placeholder="site" /></label
        ><button class="text-action" @click="useSample">使用样例地址</button></template
      >
      <template v-else
        ><input
          type="file"
          accept=".txt,.docx"
          @change="convert(($event.target as HTMLInputElement).files?.[0])"
        />
        <div class="fields">
          <button class="action" @click="convert('txt')">TXT 样例</button
          ><button class="action" @click="convert('docx')">DOCX 样例</button>
        </div></template
      >
      <label class="label">文档标题<input class="field" v-model="title" /></label>
      <button v-if="mode === '网页'" class="action" @click="webpage">预览快照</button>
      <p class="field-error" v-if="issue" role="alert">{{ issue }}</p>
      <template v-if="preview"
        ><p class="subtle" style="white-space: pre-wrap; max-height: 250px; overflow: auto">
          {{ preview }}
        </p>
        <button class="action primary push" :disabled="s.busy || !title.trim()" @click="confirm">
          {{ mode === '网页' ? '确认入库' : '转为在线草稿' }}
        </button></template
      >
    </div></SurfaceLayer
  >
</template>
<style scoped>
.layout {
  display: grid;
  grid-template-columns: 2fr 3fr;
  gap: 24px;
}
.layout .active {
  border-color: var(--kb-accent);
  color: var(--kb-accent);
  background: var(--tint);
}
</style>
