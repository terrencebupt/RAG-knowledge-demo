<script setup lang="ts">
import { useRoute } from 'vue-router'
import ProcessingFields from './ProcessingFields.vue'
import ToolFields from './ToolFields.vue'
import BindingPicker from './BindingPicker.vue'
import FieldValue from '../knowledge/FieldValue.vue'
import { computed, ref } from 'vue'
import { Plus, Trash2, Copy } from 'lucide-vue-next'
import {
  accepts,
  destinations,
  documents,
  folders,
  formats,
  triggers,
  copy,
  type Graph,
  type Node,
  type Plan,
} from '../../domain/pipeline'
import { choices } from '../../domain/graph'
import { nextTime } from '../../domain/flowPreview'
import { useStudio } from './studio'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
import ConfirmBox from '../../ui/ConfirmBox.vue'
const n = defineModel<Node>({ required: true })
const props = defineProps<{ graph: Graph; readonly: boolean }>()
const emit = defineEmits<{ action: [] }>()
const { s, studio, scope, act } = useStudio(),
  o = computed(() => n.value.options)
const inputs = computed(() => choices(props.graph, n.value, accepts(n.value.kind)))
const titleOptions = computed(() => choices(props.graph, n.value, ['文本']))
const selected = computed(() =>
  inputs.value.findIndex(
    (c) =>
      c.value.source === n.value.input?.source &&
      c.value.key === n.value.input?.key &&
      c.value.type === n.value.input.type,
  ),
)
const titleIndex = computed(() =>
  titleOptions.value.findIndex(
    (c) => c.value.source === n.value.titleRef?.source && c.value.key === n.value.titleRef?.key,
  ),
)
function changeBinding(e: Event, title = false) {
  const i = Number((e.target as HTMLSelectElement).value)
  if (title) n.value.titleRef = titleOptions.value[i]?.value
  else n.value.input = inputs.value[i]?.value
}
const libs = computed(() => destinations(scope.value.libraries))
const library = computed(() => libs.value.find((l) => l.id === n.value.target))
const targets = computed(() => documents(n.value, library.value))
function resetDoc() {
  n.value.document = ''
  n.value.base = 0
}
function changeLibrary() {
  n.value.folder = '0'
  n.value.metadata = {}
  resetDoc()
}
function selectDoc() {
  n.value.base = targets.value.find((t) => t.id === n.value.document)?.versions?.length ?? 1
}
const schemes = computed(() => studio.value.plans.filter((v) => v.kind === n.value.kind))
const showSchemes = ref(false),
  searchScheme = ref(''),
  scheme = ref<Plan>(),
  name = ref(''),
  creating = ref(false),
  failure = ref('')
function apply() {
  n.value.options = copy(scheme.value!.options)
  scheme.value = undefined
}
async function save() {
  if (
    await act({
      op: 'plan',
      plan: { owner: s.role, kind: n.value.kind, name: name.value, options: o.value },
    })
  ) {
    creating.value = false
    name.value = ''
  } else failure.value = s.notice
}
const route = useRoute()
const address = computed(
  () => location.origin + '/flow?trigger=' + encodeURIComponent(route.path.split('/').at(-1) ?? ''),
)
async function copyUrl() {
  try {
    await navigator.clipboard.writeText(address.value)
    s.notify('已复制本地触发入口')
  } catch {
    s.notify('请选中地址手动复制', true)
  }
}
const maxMB = computed({ get: () => o.value.maxMB ?? 1024, set: (v) => (o.value.maxMB = v) })
const fallback = computed({ get: () => o.value.fallback ?? '', set: (v) => (o.value.fallback = v) })
const keep = computed({
  get: () => o.value.keepPosition ?? true,
  set: (v) => (o.value.keepPosition = v),
})
const separator = computed({
  get: () => o.value.separator ?? '\\n',
  set: (v) => (o.value.separator = v),
})
const similarity = computed({
  get: () => o.value.similarity ?? 0.7,
  set: (v) => (o.value.similarity = v),
})
const period = computed({
  get: () => (n.value.daily ? (o.value.period ?? '每日') : '单次'),
  set: (v) => {
    n.value.daily = v !== '单次'
    o.value.period = v
    o.value.day = 1
    n.value.at = ''
  },
})
const visibleSchemes = computed(() =>
  schemes.value.filter((v) => !showSchemes.value || v.name.includes(searchScheme.value.trim())),
)
const optionNames: Record<string, string> = {
  strategy: '处理策略',
  sensitive: '审核类型',
  auditAI: 'AI 检测',
  keywords: '关键词审核',
  language: '语言质量检测',
  manualTitle: '手动标题',
  useLimit: '分片阈值开关',
  customTerms: '分类词开关',
  customFix: '自定义修正开关',
  mode: '模式',
  model: '模型',
  embedding: 'Embedding',
  flags: '处理项',
  length: '阈值',
  overlap: '重叠',
  unit: '单位',
  scale: '量表',
  threshold: '最低分',
  temperature: '温度',
  terms: '分类词',
  fix: '修正内容',
}
function changeScale() {
  if (o.value.threshold !== null) o.value.threshold = 0
}
const inputLabels: Record<string, string> = {
  write: '切片列表',
  verify: '知识包',
  clean: '待清洗文件',
  parse: '要解析的文件',
  split: '待切片文件',
  label: '待处理内容',
}
</script>
<template>
  <fieldset class="stack" :disabled="readonly">
    <label class="label"
      >节点名称<input class="field" data-field="nodeName" v-model="n.name"
    /></label>
    <button
      v-if="!readonly && n.kind !== 'end'"
      data-field="kind"
      class="action"
      @click="emit('action')"
    >
      {{
        ['start', 'blank'].includes(n.kind)
          ? '选择' + (n.kind === 'start' ? '触发方式' : '执行动作')
          : triggers.includes(n.kind)
            ? '切换触发方式'
            : '更换动作'
      }}
    </button>
    <template v-if="n.kind === 'upload'">
      <label class="label"
        >上传地址 · 本地触发入口
        <div class="line">
          <input
            class="field"
            readonly
            :value="route.path.endsWith('/new') ? '保存草稿后生成本地地址' : address"
          /><button
            class="icon-btn"
            aria-label="复制上传地址"
            :disabled="route.path.endsWith('/new')"
            @click="copyUrl"
          >
            <Copy />
          </button></div
      ></label>
      <div data-field="formats" class="stack">
        <h3>文件类型</h3>
        <div class="fields">
          <label v-for="f in formats.filter((v) => v !== 'MD')" :key="f"
            ><input type="checkbox" :value="f" v-model="n.formats" /> {{ f }}</label
          >
        </div>
        <p class="caption">
          上传地址仅供本地使用，请勿外传。当前配套样例为 12 页
          PDF。其他格式的草稿调试沿用相同样例文本，正式触发只支持 PDF。
        </p>
      </div>
      <label class="label"
        >上传文件大小限制（MB）<input
          data-field="maxMB"
          type="number"
          class="field"
          min="1"
          max="1024"
          v-model.number="maxMB"
      /></label>
    </template>
    <template v-if="n.kind === 'event'"
      ><h3>离线事件字段</h3>
      <pre class="soft">
id · 文本 · 必填
file · 文本 · 绑定样例 X</pre>
      <p class="caption">使用虚构事件标识去重，不监听真实地址。</p></template
    >
    <template v-if="n.kind === 'timer'"
      ><label class="label"
        >重复方式<select class="field" v-model="period">
          <option v-for="v in ['单次', '每日', '每周', '每月', '法定工作日']" :key="v">
            {{ v }}
          </option>
        </select></label
      >
      <label v-if="['每周', '每月'].includes(period)" class="label"
        >重复日期<select class="field" data-field="day" v-model.number="o.day">
          <option v-for="i in period === '每周' ? 7 : 31" :key="i" :value="i">
            {{
              period === '每周'
                ? '周' + ['一', '二', '三', '四', '五', '六', '日'][i - 1]
                : i + ' 日'
            }}
          </option>
        </select></label
      >
      <p v-if="period === '法定工作日'" class="caption">
        演示日历按周一至周五推算，未接入节假日调休。
      </p>
      <label class="label"
        >计划时间<input
          class="field"
          data-field="at"
          :type="n.daily ? 'time' : 'datetime-local'"
          v-model="n.at"
      /></label>
      <p class="caption">
        北京时间 · 下次 {{ nextTime(n).replace('T', ' ') || '待设置' }} · PDF 样例 X
      </p></template
    >
    <template v-if="n.kind === 'clean' || n.kind === 'label'">
      <div class="line">
        <span class="badge pending">自定义</span
        ><button class="text-action" @click="showSchemes = !showSchemes">选择算子配置</button>
      </div>
      <p v-if="showSchemes && !schemes.length" class="soft caption">
        暂无可用方案。调整下方参数后可保存为方案。
      </p>
      <template v-if="showSchemes && schemes.length">
        <input type="search" class="field" placeholder="搜索算子配置方案" v-model="searchScheme" />
        <small v-if="!visibleSchemes.length" class="caption">无匹配方案</small>
      </template>
      <div class="fields">
        <button
          v-for="plan in visibleSchemes"
          class="action"
          :key="plan.name"
          @click="scheme = plan"
        >
          {{ plan.name }}</button><button class="text-action" @click="creating = true">
          保存为算子配置方案
        </button>
      </div>
    </template>
    <template v-if="accepts(n.kind).length">
      <label class="label"
        >{{ inputLabels[n.kind] ?? '上游输入' }} *
        <select
          class="field"
          data-field="input"
          aria-label="上游输入"
          :value="selected"
          @change="changeBinding($event)"
        >
          <option value="-1">
            {{ n.input && selected === -1 ? '引用已失效 · ' + n.input.label : '请选择上游字段' }}
          </option>
          <option v-for="(choice, i) in inputs" :value="i" :key="choice.text">
            {{ choice.text }}
          </option>
        </select></label
      >
      <div class="line">
        <small class="caption">可用类型　{{ accepts(n.kind).join('、') }}</small
        ><BindingPicker
          compact
          class="push"
          v-model="n.input"
          label="上游输入"
          :node="n"
          :graph="graph"
          :types="accepts(n.kind)"
        />
      </div>
    </template>
    <ToolFields :graph="graph" v-model="n" />
    <template v-if="n.kind === 'parse'"
      ><div data-field="parsers" class="stack">
        <div class="line">
          <h3>格式与解析器</h3>
          <button
            class="text-action push"
            @click="
              n.parsers.push({
                format: formats.find((f) => !n.parsers.some((p) => p.format === f)) ?? 'PDF',
                engine: 'TorchV 解析器',
              })
            "
          >
            <Plus :size="15" />添加解析器
          </button>
        </div>
        <div class="line" v-for="(parser, i) in n.parsers" :key="i">
          <select class="field" :aria-label="'文件类型 ' + (i + 1)" v-model="parser.format">
            <option v-for="f in formats" :key="f">{{ f }}</option>
          </select>
          <select class="field" :aria-label="'解析器 ' + (i + 1)" v-model="parser.engine">
            <option>TorchV 解析器</option>
            <option>MinerU</option>
            <option>本地文本解析器</option></select
          ><button
            class="icon-btn"
            :aria-label="'移除解析器 ' + (i + 1)"
            @click="n.parsers.splice(i, 1)"
          >
            <Trash2 />
          </button>
        </div>
        <label class="label"
          >默认兜底引擎<select class="field" v-model="fallback">
            <option value="">严格按格式映射</option>
            <option>TorchV 解析器</option>
            <option>MinerU</option>
            <option>本地文本解析器</option>
          </select></label
        >
        <small class="caption">没有单独映射时使用兜底引擎。严格模式会提示缺少的格式。</small>
      </div></template
    >
    <template v-if="n.kind === 'split'">
      <div class="two">
        <label class="label"
          >切片模式<select class="field" v-model="o.mode">
            <option value="固定长度">固定长度切片</option>
            <option>语义切片</option>
            <option>分隔符切片</option>
          </select></label
        ><label class="label"
          >单位<select aria-label="单位" class="field" v-model="o.unit">
            <option>Token</option>
            <option>字符</option>
            <option>单词</option>
          </select></label
        >
      </div>
      <div class="two">
        <label class="label"
          >切片长度<input
            class="field"
            data-field="length"
            type="number"
            v-model.number="o.length" /></label
        ><label class="label"
          >重叠长度<input
            class="field"
            data-field="overlap"
            type="number"
            v-model.number="o.overlap"
        /></label>
      </div>
      <label class="label" v-if="o.mode === '分隔符切片'"
        >分隔符<input
          class="field"
          data-field="separator"
          v-model="separator"
          placeholder="支持换行符和制表符"
      /></label>
      <label class="label" v-if="o.mode === '语义切片'"
        >语义相似度 {{ similarity
        }}<input
          type="range"
          min="0"
          max="1"
          step=".05"
          data-field="similarity"
          v-model.number="similarity"
      /></label>
      <label><input type="checkbox" v-model="keep" /> 保留位置信息</label>
      <p class="caption">样例 X 含 1,100 个预编号 Token。调试时可在输出中核对每片范围。</p>
    </template>
    <template v-if="n.kind === 'verify'">
      <h3>字段检查清单</h3>
      <div class="fields" data-field="flags">
        <label v-for="f in ['标题', '正文', '合规']" :key="f"
          ><input type="checkbox" v-model="o.flags" :value="f" /> {{ f }}</label
        >
      </div>
      <label class="label"
        >分值区间<select class="field" v-model.number="o.scale" @change="changeScale">
          <option v-for="v in [5, 10, 100]" :key="v" :value="v">1–{{ v }}</option>
        </select></label
      >
      <label
        ><input
          type="checkbox"
          :checked="o.threshold !== null"
          @change="o.threshold = o.threshold === null ? 0 : null"
        />
        启用阈值</label
      >
      <label class="label" v-if="o.threshold !== null"
        >最低分<input
          class="field"
          type="number"
          data-field="threshold"
          v-model.number="o.threshold" /></label
    ></template>
    <label v-if="n.kind === 'label' || n.kind === 'verify'" class="label"
      >对话模型 *<select data-field="model" class="field" v-model="o.model">
        <option value="">请选择可用模型</option>
        <option v-if="o.model && !scope.catalog.llm.includes(o.model)" disabled :value="o.model">
          {{ o.model }} · 已下架
        </option>
        <option v-for="m in scope.catalog.llm" :key="m">{{ m }}</option>
      </select></label
    >
    <ProcessingFields
      v-if="['label', 'clean', 'verify'].includes(n.kind)"
      v-model="n"
      :graph="graph"
    />
    <template v-if="n.kind === 'write'">
      <label class="label"
        >目标库 *<select
          aria-label="目标库"
          data-field="target"
          class="field"
          v-model="n.target"
          @change="changeLibrary"
        >
          <option value="">请选择知识库</option>
          <option v-for="l in libs" :key="l.id" :value="l.id">{{ l.name }}</option>
        </select></label
      >
      <small class="caption">仅列出可编辑的通用库，结构表不接收文件切片。</small>
      <template v-if="library"
        ><label class="label"
          >写入目录<select class="field" data-field="folder" v-model="n.folder" @change="resetDoc">
            <option value="0">根目录</option>
            <option v-for="f in folders(library)" :key="f.id" :value="f.id">{{ f.name }}</option>
          </select></label
        >
        <label class="label"
          >写入方式<select class="field" v-model="n.update" @change="resetDoc">
            <option :value="false">新建文档</option>
            <option :value="true">更新指定文档</option>
          </select></label
        >
        <template v-if="n.update"
          ><label class="label"
            >更新目标<select
              class="field"
              data-field="document"
              v-model="n.document"
              @change="selectDoc"
            >
              <option value="">请选择目标</option>
              <option v-for="v in targets" :key="v.id" :value="v.id">
                {{ v.name }} · v{{ v.versions?.length ?? 1 }}
              </option>
            </select></label
          ><button class="text-action" v-if="n.document" @click="selectDoc">
            重新确认基准版本（当前 v{{ n.base }}）
          </button></template
        >
      </template>
      <label class="label"
        >标题来源<select
          data-field="titleRef"
          :value="titleIndex"
          class="field"
          @change="changeBinding($event, true)"
        >
          <option value="-1">
            {{ n.titleRef && titleIndex === -1 ? '引用已失效 · ' + n.titleRef.label : '固定标题' }}
          </option>
          <option v-for="(v, i) in titleOptions" :value="i" :key="v.text">{{ v.text }}</option>
        </select></label
      >
      <label v-if="!n.titleRef || titleIndex === -1" class="label"
        >固定标题<input
          class="field"
          v-model="n.title"
          data-field="title"
          @input="n.titleRef = undefined"
      /></label>
      <template v-if="library"
        ><h3>元数据映射</h3>
        <div
          class="line"
          v-for="f in new Set([
            ...(library.fields ?? []).filter((name) =>
              s.data!.catalog.fields.some((x) => x.name === name && x.enabled),
            ),
            ...Object.keys(n.metadata),
          ])"
          :key="f"
          data-field="metadata"
        >
          <label
            ><input
              type="checkbox"
              :checked="f in n.metadata"
              @change="f in n.metadata ? delete n.metadata[f] : (n.metadata[f] = '')"
            />
            {{ f
            }}{{
              !library.fields?.includes(f) ||
              !s.data!.catalog.fields.some((x) => x.name === f && x.enabled)
                ? ' · 已失效，请取消映射'
                : ''
            }}</label
          ><FieldValue
            v-if="f in n.metadata"
            :name="f"
            class="field"
            :aria-label="f + '值'"
            v-model="n.metadata[f]"
          />
        </div>
        <div v-if="!n.update" class="two" data-field="period">
          <label class="label">生效日期<input type="date" v-model="n.start" class="field" /></label
          ><label class="label">截止日期<input type="date" v-model="n.end" class="field" /></label>
        </div> </template
    ></template>
    <label v-if="n.kind === 'branch' && !n.parameter" class="label"
      >样例判断结果<select class="field" v-model="o.mode">
        <option>命中</option>
        <option>默认</option>
      </select></label
    >
    <template v-if="n.kind === 'branch'">
      <BindingPicker
        v-model="n.parameter"
        label="条件判断"
        :graph="graph"
        :node="n"
        :types="['文本']"
      />
      <label v-if="n.parameter" class="label"
        >包含关键词<input data-field="setting" class="field" v-model="o.setting"
      /></label>
    </template>
    <p v-if="n.kind === 'notify'" class="caption">
      使用已授权的群组通知算子，仅预览，不发送外部消息。
    </p>
    <p v-if="n.kind === 'end' || n.kind === 'pass'" class="caption">
      {{ n.kind === 'end' ? '流程在此结束。' : '沿当前路径继续，不改变上游输出。' }}
    </p>
  </fieldset>
  <SurfaceLayer v-if="creating" title="保存为算子配置方案" @close="creating = false"
    ><div class="pipeline stack">
      <label class="label">方案名称<input class="field" v-model.trim="name" data-first /></label>
      <p class="caption">复制模型与参数，不携带文件、人员或引用。</p>
      <p v-if="failure" class="danger">{{ failure }}</p>
      <button class="action primary" :disabled="!name || s.busy" @click="save">保存方案</button>
    </div></SurfaceLayer
  >
  <ConfirmBox
    v-if="scheme"
    title="应用方案"
    accept="确认应用"
    @confirm="apply"
    @close="scheme = undefined"
    ><p>将覆盖参数并保留本节点输入引用。</p>
    <p v-for="(v, k) in scheme.options" :key="k">
      {{
        JSON.stringify(o[k]) === JSON.stringify(v)
          ? ''
          : (optionNames[k] ?? k) + '　' + o[k] + ' → ' + v
      }}
    </p></ConfirmBox
  >
</template>
<style scoped>
fieldset {
  border: 0;
  margin: 0;
  padding: 0;
  min-width: 0;
}
.field {
  max-width: 100%;
}
small {
  margin-top: -8px;
}
</style>
