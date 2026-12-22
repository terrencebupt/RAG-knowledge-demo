<script setup lang="ts">
import { computed, ref, defineAsyncComponent, toRaw } from 'vue'
import { CloudUpload, Trash2, FileText } from 'lucide-vue-next'
import {
  MB,
  preflight,
  sizeOf,
  sizeText,
  validPeriod,
  type Version,
  type Upload,
} from '../../domain/documents'
import type { LibraryView, ItemView } from '../../domain/knowledge'
import { allows } from '../../domain/flowAccess'
import { useSession } from '../../application/session'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
import PeriodFields from './PeriodFields.vue'
import { documentAction } from './library'
const Pdf = defineAsyncComponent(() => import('../PdfPage.vue'))
const props = defineProps<{
  library: LibraryView
  parent: string
  target?: ItemView
  folder?: boolean
}>()
const emit = defineEmits<{ close: []; done: [] }>()
const s = useSession(),
  revision = props.library.revision
const storage = ref<number>()
async function checkSpace() {
  try {
    const estimate = await navigator.storage?.estimate()
    if (estimate?.quota) storage.value = estimate.quota - (estimate.usage ?? 0)
  } catch {
    /* 浏览器未开放估算时，仍以写入事务为准。 */
  }
}
const fields = ref<InstanceType<typeof PeriodFields>>()
const period = ref({ start: props.target?.start ?? '', end: props.target?.end ?? '' })
const fault = ref<Version['fault'] | '传输'>(),
  review = ref(false),
  note = ref(''),
  error = ref(''),
  busy = ref(false),
  over = ref(false)
const picker = ref<HTMLInputElement>(),
  directory = ref<HTMLInputElement>()
type Entry = {
  file: File
  path: string[]
  name: string
  result?: Awaited<ReturnType<typeof import('./prepare').prepare>>
  error?: string
}
const rows = ref<Entry[]>([]),
  index = ref(0),
  current = computed(() => rows.value[index.value])
const total = computed(() => rows.value.reduce((n, r) => n + r.file.size, 0))
const remaining = computed(
  () =>
    ((props.library.limitGB ?? (props.library.personal ? 1 : 10)) * 1024 - props.library.usedMB) *
      MB +
    (props.target ? sizeOf(props.target) : 0),
)
const location = computed(
  () => props.library.items.find((i) => i.id === props.parent)?.name ?? '全部',
)
function duplicate(row: Entry) {
  return !props.target && !row.path.length
    ? props.library.items.find(
        (i) => i.parent === props.parent && i.name === row.name.trim() && i.state !== '已删除',
      )
    : undefined
}
const update = ref<ItemView>()
function invalid(row: Entry) {
  if (storage.value !== undefined && storage.value < total.value) return '浏览器存储空间不足'
  const issues = preflight(
    row.name,
    row.file.size,
    total.value,
    remaining.value + (update.value ? sizeOf(update.value) : 0),
  )
  if (issues) return issues
  const key = (r: Entry) => [...r.path, r.name.trim()].join('/')
  if (rows.value.some((r) => r.file !== row.file && key(r) === key(row))) return '同批路径重复'
  if (duplicate(row) && duplicate(row)?.id !== update.value?.id)
    return '目录已有同名项，请改名或更新文件'
  return row.error
}
function drop(e: DragEvent) {
  over.value = false
  void pick(e.dataTransfer?.files ?? null)
}
async function pick(files: FileList | null) {
  if (!files || busy.value) return
  error.value = ''
  update.value = undefined
  await checkSpace()
  const added = Array.from(files, (f) => ({
    file: f,
    name: props.target?.name ?? f.name,
    path: f.webkitRelativePath.split('/').slice(0, -1),
  }))
  if (props.target) rows.value = added.slice(0, 1)
  else rows.value.push(...added)
  if (picker.value) picker.value.value = ''
  if (directory.value) directory.value.value = ''
  await parse()
}
async function parse() {
  busy.value = true
  try {
    const { prepare } = await import('./prepare')
    for (const row of rows.value) {
      if (row.result || preflight(row.name, row.file.size, total.value, Infinity)) continue
      try {
        row.result = await prepare(row.file, props.library.config)
        row.error = ''
      } catch (e) {
        row.error = (e as Error).message
      }
    }
  } finally {
    busy.value = false
  }
}
async function add(ext: string) {
  busy.value = true
  try {
    const file = await (await import('./prepare')).sample(ext)
    const data = new DataTransfer()
    data.items.add(file)
    busy.value = false
    await pick(data.files)
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    busy.value = false
  }
}
function remove(n: number) {
  rows.value.splice(n, 1)
  index.value = 0
  update.value = undefined
  error.value = ''
  void parse()
}
async function submit() {
  error.value = ''
  if (fields.value?.invalid() || !validPeriod(period.value)) {
    error.value = '请输入完整且有序的有效时间'
    return
  }
  if (storage.value !== undefined && storage.value < total.value) {
    error.value = '浏览器存储空间不足'
    return
  }
  const scenario = fault.value
  if (scenario === '传输') {
    if (
      !(await documentAction(
        props.library,
        {
          op: 'transferFailure',
          item: (props.target ?? update.value)?.id,
          parent: props.parent,
          workflow: !!workflow.value,
          files: rows.value.map((r) => ({ name: r.file.name, size: r.file.size })),
        },
        revision,
      ))
    ) {
      error.value = s.notice
      return
    }
    error.value = '传输中断，未保存原件。请切换处理场景后重试'
    return
  }
  const flow = canUseFlow.value && flows.value.find((f) => f.id === workflow.value)
  if (workflow.value && !flow) {
    error.value = '所选流程已不可用，请重新选择流程或默认处理'
    workflow.value = ''
    return
  }
  const files: Upload[] = rows.value.map((r) => ({
    name: r.name,
    file: r.file,
    path: [...r.path],
    ...period.value,
    note: note.value,
    review: review.value,
    fault: scenario,
    text: r.result!.text,
    parts: toRaw(r.result!.parts),
  }))
  if (
    await documentAction(
      props.library,
      {
        op: 'upload',
        parent: props.parent,
        target: (props.target ?? update.value)?.id,
        files,
        workflow: flow ? { id: flow.id, n: flow.history.at(-1)!.n } : undefined,
      },
      revision,
    )
  )
    emit('done')
  else error.value = s.notice
}
const workflow = ref('')
const flows = computed(() =>
  s.data!.studio.flows.filter(
    (f) =>
      f.enabled &&
      allows(f, s.role, 'run') &&
      f.history.at(-1)?.graph.nodes[0].kind === 'upload' &&
      f.history.at(-1)?.graph.nodes[0].formats.includes('PDF') &&
      f.history.at(-1)?.graph.nodes.filter((n) => n.kind === 'write').length === 1,
  ),
)
const canUseFlow = computed(
  () =>
    rows.value.length === 1 &&
    !rows.value[0].path.length &&
    props.library.type === '通用知识库' &&
    !props.library.sample &&
    rows.value[0].result?.fixture &&
    flows.value.length,
)
const visible = computed(() => current.value?.result?.preview ?? [])
</script>
<template>
  <SurfaceLayer
    :title="target ? '更新文件' : folder ? '上传文件夹' : '上传文件'"
    :width="960"
    locked
    @close="!s.busy && emit('close')"
  >
    <div class="kb stack">
      <div class="line">
        <span class="caption">保存到　{{ library.name }}　/　{{ location }}</span
        ><span class="tag">{{ rows.length }} 个文件 · {{ sizeText(total) }} / 100 MB</span>
      </div>
      <PeriodFields ref="fields" v-model="period" />
      <div
        class="drop stack"
        :class="{ over }"
        @dragover.prevent="over = true"
        @dragleave="over = false"
        @drop.prevent="drop"
      >
        <div class="fields">
          <CloudUpload :size="22" /><strong>拖入文件，或</strong>
          <button class="text-action" :disabled="busy" @click="picker?.click()">选择文件</button>
          <button v-if="!target" class="text-action" :disabled="busy" @click="directory?.click()">
            选择文件夹
          </button>
        </div>
        <span class="caption"
          >PDF、UTF-8 TXT 可直接读取，DOCX、XLSX 仅限配套样例。空目录将忽略，请使用虚构资料。</span
        >
        <input
          ref="picker"
          type="file"
          hidden
          :multiple="!target"
          aria-label="本地文件"
          @change="pick(picker!.files)"
        />
        <input
          ref="directory"
          type="file"
          hidden
          webkitdirectory
          multiple
          aria-label="本地文件夹"
          @change="pick(directory!.files)"
        />
      </div>
      <div class="fields">
        <span class="caption">内置样例</span
        ><button
          v-for="[ext, label] in [
            ['pdf', '12 页 PDF'],
            ['pdf2', '修订版 PDF'],
            ['txt', 'TXT'],
            ['docx', 'DOCX'],
            ['xlsx', 'XLSX'],
          ]"
          :key="ext"
          :disabled="busy"
          class="action"
          @click="add(ext)"
        >
          <FileText />{{ label }}
        </button>
      </div>
      <div v-for="(r, n) in rows" :key="n" class="fields">
        <span class="cut" :title="r.file.name"
          >{{ r.path.length ? r.path.join('/') + '/' : '' }}{{ r.file.name }}</span
        >
        <input
          class="field"
          aria-label="文档名称"
          v-model="r.name"
          :disabled="!!target || !!update"
          @blur="!busy && !r.result && parse()"
        />
        <span class="caption">{{ sizeText(r.file.size) }}</span>
        <span class="field-error" v-if="invalid(r)">{{ invalid(r) }}</span>
        <span class="caption" v-else>{{ r.result ? '校验通过' : '正在读取…' }}</span>
        <button
          v-if="
            !update &&
            rows.length === 1 &&
            duplicate(r)?.kind === 'file' &&
            duplicate(r)!.access >= 4
          "
          class="text-action"
          @click="update = duplicate(r)"
        >
          转为更新
        </button>
        <button class="plain" v-if="update" @click="update = undefined">取消更新</button>
        <button class="text-action push" @click="index = n">预览</button>
        <button class="icon-btn" aria-label="移除文件" :disabled="busy" @click="remove(n)">
          <Trash2 />
        </button>
      </div>
      <div v-if="current?.result" class="two compare">
        <div>
          <Pdf
            v-if="current.file.name.toLowerCase().endsWith('.pdf')"
            :key="index + current.file.name + current.file.lastModified"
            embedded
            preview
            :source="current.file"
          />
          <p v-else>{{ current.result.text }}</p>
        </div>
        <div>
          <h3>切片预览 · 前 {{ Math.min(current.result.pages, 10) }} 页</h3>
          <small class="caption">{{
            current.result.fixture
              ? '归档样例 · 3 片，末片在第 12 页'
              : '按页分块 · 长度 ' +
                (library.config?.length || 500) +
                ' · 重叠 ' +
                (library.config?.overlap || 0)
          }}</small>
          <p v-for="(part, j) in visible" :key="j">
            <small class="tag">#{{ j + 1 }} · 第 {{ part.page }} 页</small><br />{{ part.text }}
          </p>
        </div>
      </div>
      <input
        v-if="target || update"
        class="field"
        placeholder="版本描述（选填）"
        aria-label="版本描述"
        v-model="note"
      />
      <div class="fields">
        <span class="caption">本地模拟</span
        ><select v-model="fault" aria-label="处理场景" class="field">
          <option :value="undefined">正常处理</option>
          <option value="传输">传输中断</option>
          <option value="解析">首次解析失败</option>
          <option value="发布">首次发布失败</option>
        </select>
        <span
          v-if="s.data?.governance.find((r) => r.id === library.id)?.policy.enabled"
          class="caption"
          >按库内准入策略审批</span
        >
        <label v-else><input v-model="review" type="checkbox" /> 模拟单节点复核</label>
      </div>
      <div class="stack" v-if="canUseFlow">
        <label class="label"
          >知识加工流程<select class="field" aria-label="知识加工流程" v-model="workflow">
            <option value="">使用知识库默认处理</option>
            <option v-for="f in flows" :key="f.id" :value="f.id">
              {{ f.history.at(-1)?.graph.name }} · p{{ f.history.at(-1)?.n }}
            </option>
          </select></label
        >
        <small v-if="workflow" class="caption"
          >使用本次导入的原件、目录和工作版本。可到运行日志查看进度和重试。</small
        >
      </div>
      <p role="alert" v-if="error" class="field-error">{{ error }}</p>
    </div>
    <template #actions
      ><button class="action" :disabled="s.busy" @click="emit('close')">取消</button
      ><button
        class="action solid"
        :disabled="busy || s.busy || !rows.length || rows.some((r) => !r.result || invalid(r))"
        @click="submit"
      >
        {{ target || update ? '确认更新' : '确认导入' }}
      </button></template
    >
  </SurfaceLayer>
</template>
<style scoped>
.drop {
  padding: 22px;
  border: 1px dashed #afbfeb;
  border-radius: 12px;
  background: #f7f9ff;
  align-items: center;
  gap: 8px;
  color: var(--kb-accent);
}
.drop.over {
  background: #edf2ff;
}
.fields .field {
  width: auto;
}
.cut {
  max-width: 185px;
}
.compare > div {
  overflow: auto;
  height: 235px;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: 10px;
}
.compare > div:first-child {
  padding: 0;
}
.compare p {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-size: 13px;
  line-height: 1.8;
  padding: 12px;
}
</style>
