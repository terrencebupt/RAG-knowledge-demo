<script setup lang="ts">
import { computed, ref, watch, nextTick } from 'vue'
import type { WorkChannel } from '../../domain/agentTasks'
import {
  outlineError,
  type WritingConfig,
  type Article,
  type Outline,
  type Rewrite,
} from '../../domain/agentWriting'
import type { WritingCommand } from '../../application/agentWriting'
import { roles } from '../../domain/model'
import { beijing } from '../../domain/documents'
import { useSession } from '../../application/session'
import ConfirmBox from '../../ui/ConfirmBox.vue'
import Evidence from './Evidence.vue'
const p = defineProps<{
  appId: string
  channel: WorkChannel
  version: number
  config: WritingConfig
  article?: Article
  options: { key: string; label: string }[]
}>()
const emit = defineEmits<{ select: [string]; dirty: [boolean] }>()
const s = useSession()
const id = p.article?.id ?? crypto.randomUUID()
const version = p.article?.version ?? p.version
const initial: Outline = {
  title: p.config.title,
  points: '',
  template: '默认',
  sections: [...p.config.sections],
  sourceKey: '',
}
const form = ref(structuredClone(initial))
const dialog = ref(''),
  error = ref(''),
  history = ref(0)
const latest = computed(() => p.article?.editions.at(-1))
const current = computed(() => p.article?.editions.at(history.value - 1))
const candidate = computed(() => p.article?.candidate)
const base = ref(p.article?.revision ?? 0)
// 确认框绑定打开时的命令，不能借用另一标签刚保存的修订号。
const confirmation = ref<WritingCommand>()
function target() {
  return { id: p.appId, channel: p.channel, version, object: id, revision: base.value }
}
function reviewRevision() {
  if (conflict.value || dirty.value || s.busy) return
  confirmation.value = history.value
    ? { ...target(), op: 'restore', n: history.value }
    : { ...target(), op: 'finalize' }
}
const text = ref(latest.value?.parts.map((x) => x.text) ?? [])
const saved = ref([...text.value])
const dirty = computed(() =>
  p.article
    ? JSON.stringify(text.value) !== JSON.stringify(saved.value)
    : JSON.stringify(form.value) !== JSON.stringify(initial),
)
watch(dirty, (v) => emit('dirty', v))
const conflict = computed(() => p.article && base.value !== p.article.revision)
const readonly = computed(() => !!history.value || (latest.value?.final && !conflict.value))
const undo = ref<string[][]>([]),
  redo = ref<string[][]>([])
const request = ref<Rewrite>({
  mode: '压缩',
  target: latest.value?.parts.at(-1)?.id ?? '',
  timeout: false,
})
const expected = ref(0)
const invalid = computed(
  () =>
    dirty.value ||
    conflict.value ||
    candidate.value?.attempt !== expected.value ||
    candidate.value?.base !== base.value,
)
const compare = ref<HTMLElement>()
function update(i: number, value: string) {
  expected.value = 0
  undo.value.push([...text.value])
  redo.value = []
  text.value[i] = value
}
function move(from: string[][], to: string[][]) {
  if (!from.length) return
  expected.value = 0
  to.push([...text.value])
  text.value = from.pop()!
}
function load() {
  text.value = latest.value!.parts.map((x) => x.text)
  saved.value = [...text.value]
  base.value = p.article!.revision
  undo.value = []
  redo.value = []
  history.value = 0
  expected.value = 0
  error.value = ''
}
watch(
  () => p.article?.revision,
  () => {
    if (p.article && !dirty.value) load()
    if (confirmation.value) {
      confirmation.value = undefined
      error.value = '另一标签已更新稿件，原确认已取消。请重新审阅后再操作。'
    }
  },
)
watch(
  () => candidate.value?.state,
  async (state) => {
    if (state === '待采纳') {
      await nextTick()
      compare.value?.scrollIntoView({ block: 'nearest' })
    }
  },
)
function outline() {
  error.value = outlineError(p.config, form.value)
  if (!error.value) dialog.value = 'outline'
}
type Op = Exclude<WritingCommand['op'], 'restore' | 'finalize'>
async function act(op: Op, paragraph = '') {
  dialog.value = ''
  if (s.busy) return
  const currentTarget = target()
  const attempt = p.article?.attempt ?? 0
  if (op === 'accept' && invalid.value) return
  if (op === 'rewrite') expected.value = attempt + 1
  let command: WritingCommand
  switch (op) {
    case 'compose':
      command = { ...currentTarget, op, outline: form.value }
      break
    case 'saveArticle':
      command = { ...currentTarget, op, texts: text.value }
      break
    case 'rewrite':
      command = { ...currentTarget, op, request: request.value, attempt }
      break
    case 'confirmSource':
      command = { ...currentTarget, op, paragraph }
      break
    case 'reject':
    case 'accept':
      command = { ...currentTarget, op, attempt }
      break
    default:
      command = { ...currentTarget, op }
  }
  await submit(command)
}
async function submit(command?: WritingCommand) {
  if (!command || s.busy) return
  confirmation.value = undefined
  const { op } = command
  const ok = await s.act({ kind: 'agentWork', command })
  if (!ok) {
    error.value = s.notice
    return
  }
  error.value = ''
  if (op === 'compose') {
    emit('dirty', false)
    emit('select', id)
  } else if (!['reject', 'rewrite'].includes(op) && p.article) load()
}
</script>
<template>
  <div class="stack aw-content">
    <p v-if="error" role="alert" class="ag-warning">{{ error }}</p>
    <template v-if="!article">
      <h2>起草文稿</h2>
      <div class="aw-card stack">
        <div class="ag-pairs">
          <label>写作主题<input class="field" v-model="form.title" /></label>
          <label
            >写作模板<select class="field" v-model="form.template">
              <option value="默认">{{ config.purpose }} · {{ config.title }}</option>
              <option>简报</option>
            </select></label
          >
        </div>
        <small
          >{{ config.audience }} · {{ config.tone }} · {{ config.length }} ·
          {{ config.allowEmpty ? '资料可选' : '需要授权素材' }}</small
        >
        <label
          >写作要点<textarea
            class="field"
            v-model="form.points"
            placeholder="填写需要强调的内容，缺乏依据的事实将标为待补"
          />
        </label>
        <label
          >参考素材<select class="field" aria-label="参考素材" v-model="form.sourceKey">
            <option value="">未选择资料</option>
            <option v-for="v in options" :key="v.key" :value="v.key">{{ v.label }}</option>
          </select></label
        >
      </div>
      <div class="aw-card stack">
        <h3>章节大纲</h3>
        <div class="fields" v-for="(_, i) in form.sections" :key="i">
          <span class="ag-tag">{{ i + 1 }}</span><input
            style="flex: 1"
            class="field"
            :aria-label="'章节 ' + (i + 1)"
            v-model="form.sections[i]"
          />
        </div>
        <button class="action solid ag-push" @click="outline">确认大纲</button>
      </div>
    </template>
    <template v-else-if="current && latest">
      <div class="fields">
        <h2>{{ article.outline.title }}</h2>
        <span class="ag-tag">{{ current.final ? '已定稿' : '草稿' }} · v{{ current.n }}</span>
        <small
          >{{ roles[current.by] }} · {{ beijing(current.at) }} · a{{ version }} ·
          {{ id.slice(0, 8) }}</small
        >
        <select
          class="field ag-push"
          aria-label="历史修订"
          v-model="history"
          :disabled="dirty || !!conflict"
        >
          <option :value="0">当前版本</option>
          <option v-for="e in article.editions.slice(0, -1).reverse()" :key="e.n" :value="e.n">
            v{{ e.n }} · {{ e.final ? '定稿' : e.reason }}
          </option>
        </select>
        <button v-if="history" class="action" @click="reviewRevision">恢复此版</button>
        <button v-else-if="latest.final && !conflict" class="action" @click="act('reopen')">
          再次编辑
        </button>
      </div>
      <div v-if="conflict" class="ag-warning fields">
        另一标签已提交新修订，请对照后重载。
        <button class="text-action" @click="dialog = 'reload'">重载最新稿</button>
        <details>
          <summary>查看已保存正文</summary>
          <p v-for="x in latest.parts" :key="x.id">{{ x.text }}</p>
        </details>
      </div>
      <div class="aw-card stack">
        <div v-if="!readonly" class="fields">
          <button class="action" :disabled="!undo.length" @click="move(undo, redo)">撤销</button>
          <button class="action" :disabled="!redo.length" @click="move(redo, undo)">重做</button>
          <span v-if="dirty" class="aw-check">未保存</span>
          <button
            class="action ag-push"
            :disabled="!dirty || s.busy || !!conflict"
            @click="act('saveArticle')"
          >
            保存稿件
          </button>
          <button
            class="action solid"
            :disabled="
              dirty || s.busy || !!candidate || !!conflict || current.parts.some((x) => x.pending)
            "
            @click="reviewRevision"
          >
            定稿
          </button>
        </div>
        <details v-if="article.outline.points">
          <summary>写作要点</summary>
          {{ article.outline.points }}
        </details>
        <div v-for="(part, i) in current.parts" :key="part.id" class="stack">
          <div class="fields">
            <b>{{ i + 1 }} · {{ part.heading }}</b>
            <template v-if="part.reference"
              ><span class="ag-tag">{{
                part.pending || (!readonly && text[i] !== part.text) ? '待核对' : '有依据'
              }}</span>
              <button
                v-if="part.pending && !readonly"
                class="text-action"
                :disabled="dirty || s.busy || !!conflict"
                @click="act('confirmSource', part.id)"
              >
                已核对依据
              </button></template
            >
          </div>
          <p v-if="readonly" class="aw-text">{{ part.text }}</p>
          <textarea
            v-else
            :aria-label="'正文 ' + (i + 1)"
            class="field"
            :disabled="s.busy"
            :value="text[i]"
            @input="update(i, ($event.target as HTMLTextAreaElement).value)"
          />
          <details v-if="part.pending && article.editions[current.n - 2]">
            <summary>对照上一版正文</summary>
            <p class="aw-text">
              {{ article.editions[current.n - 2].parts.find((x) => x.id === part.id)?.text }}
            </p>
          </details>
          <Evidence v-if="part.reference && article.source" :source="article.source" />
        </div>
      </div>
      <div v-if="!readonly" class="aw-card stack" ref="compare">
        <div class="fields">
          <b>改写</b>
          <select aria-label="段落范围" class="field" v-model="request.target">
            <option value="">全文</option>
            <option v-for="(part, i) in latest.parts" :key="part.id" :value="part.id">
              第 {{ i + 1 }} 段 · {{ part.heading }}
            </option>
          </select>
          <select aria-label="改写方式" class="field" v-model="request.mode">
            <option>压缩</option>
            <option>调整语气</option>
          </select>
          <label><input type="checkbox" v-model="request.timeout" />模拟超时</label>
          <button
            class="action ag-push"
            :disabled="!!conflict || dirty || s.busy || !!article.due"
            @click="act('rewrite')"
          >
            {{ candidate ? '重新生成' : '生成候选' }}
          </button>
        </div>
        <small v-if="dirty">保存手稿后可生成新候选。</small>
        <template v-if="candidate">
          <div class="fields">
            <b>{{ candidate.state }} · 基于 v{{ candidate.base }}</b>
            <span class="aw-check" v-if="invalid">候选已过期，请重新生成</span>
            <button class="action ag-push" :disabled="s.busy" @click="act('reject')">
              {{ article.due ? '停止改写' : '拒绝' }}
            </button>
            <button
              v-if="candidate.state === '待采纳'"
              class="action solid"
              :disabled="!!invalid || s.busy"
              @click="act('accept')"
            >
              采纳
            </button>
          </div>
          <template v-for="(after, i) in candidate.after" :key="after.id">
            <div v-if="!candidate.target || candidate.target === after.id" class="ag-pairs">
              <div class="aw-text">
                <small>原文 · {{ after.heading }}</small
                >{{ candidate.before[i].text }}
              </div>
              <div class="aw-text aw-diff">
                <small
                  >{{ candidate.before[i].text === after.text ? '无变化' : '候选' }} ·
                  {{ after.text.length - candidate.before[i].text.length }} 字</small
                >{{ after.text }}
              </div>
            </div></template
          >
        </template>
      </div>
    </template>
    <ConfirmBox
      v-if="dialog === 'outline'"
      title="核对写作大纲"
      accept="生成初稿"
      @close="dialog = ''"
      @confirm="act('compose')"
    >
      <div class="stack">
        <b>{{ form.title }}</b>
        <p>{{ form.sections.join(' → ') }}</p>
        <p>{{ options.find((x) => x.key === form.sourceKey)?.label || '无资料写作' }}</p>
      </div></ConfirmBox
    >
    <ConfirmBox
      v-if="dialog === 'reload'"
      title="放弃当前手稿并重载？"
      accept="确认重载"
      @close="dialog = ''"
      @confirm="
        () => {
          dialog = ''
          load()
        }
      "
      >未保存的编辑将被清除。</ConfirmBox
    >
    <ConfirmBox
      v-if="confirmation"
      :title="confirmation.op === 'restore' ? '恢复历史稿？' : '确认定稿？'"
      :accept="confirmation.op === 'restore' ? '确认恢复' : '确认定稿'"
      @close="confirmation = undefined"
      @confirm="submit(confirmation)"
      >{{
        confirmation.op === 'restore'
          ? '将恢复 v' + confirmation.n
          : '将定稿 v' + confirmation.revision
      }}，保存为新修订，原有历史保持不变。</ConfirmBox
    >
  </div>
</template>
