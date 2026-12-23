<script setup lang="ts">
import { computed, ref, watch, nextTick } from 'vue'
import {
  Search,
  PanelLeftClose,
  PanelLeftOpen,
  Send,
  SlidersHorizontal,
  Bot,
  ChevronDown,
  Trash2,
} from 'lucide-vue-next'
import { retrieve } from '../../application/service'
import { useSession } from '../../application/session'
import type { LibraryView } from '../../domain/knowledge'
const props = defineProps<{ library: LibraryView }>()
const s = useSession()
const templates = {
  原文摘录: '从 ${context} 中摘录能回答 ${question} 的原文。',
  注明来源: '根据 ${context} 回答 ${question}，注明文档名称和页码。',
}
const editor = ref<HTMLTextAreaElement>(),
  params = ref(true),
  tab = ref('检索调试'),
  qa = computed(() => tab.value === '问答调试')
const catalog = computed(() => s.data!.catalog)
const defaults = () => ({
  limit: 20,
  weight: 0.5,
  context: 15,
  near: 0,
  aggregate: false,
  rerank: false,
  rank: '页码优先',
  model: catalog.value.llm[0] ?? '',
  template: '原文摘录',
  prompt: templates.原文摘录,
  deep: false,
})
const settings = ref(defaults()),
  timeout = ref(false),
  query = ref(''),
  issue = ref(''),
  busy = ref(false),
  notice = ref('')
const storageKey = computed(() =>
  [
    'ais.debug',
    s.data!.context.epoch,
    s.role,
    props.library.id,
    s.data!.knowledge.accessRevision,
  ].join('.'),
)
function load() {
  settings.value = defaults()
  try {
    const stored = sessionStorage.getItem(storageKey.value)
    if (stored) settings.value = { ...defaults(), ...JSON.parse(stored) }
  } catch {
    notice.value = '无法读取上次的配置，已使用默认参数。'
  }
}
load()
type Results = Awaited<ReturnType<typeof retrieve>>
const last = ref<Results>(),
  turns = ref<
    {
      q: string
      rows: Results
      withSource: boolean
      model: string
      preview: string
      deep: boolean
    }[]
  >([])
let serial = 0
function stop() {
  serial++
  busy.value = false
  issue.value = query.value = notice.value = ''
}
function resetCurrent() {
  stop()
  if (qa.value) turns.value = []
  else {
    last.value = undefined
    settings.value = defaults()
  }
}
watch(
  () => [s.data?.knowledge.accessRevision, s.data?.boundary, props.library.id].join('/'),
  () => {
    stop()
    last.value = undefined
    turns.value = []
    timeout.value = false
    load()
  },
)
watch(tab, stop)
function validate() {
  const c = settings.value
  if (!Number.isInteger(c.limit) || c.limit < 1 || c.limit > 200)
    return '召回量须为正整数，范围 1 到 200'
  if (!Number.isFinite(c.weight) || c.weight < 0 || c.weight > 1) return '混合权重须在 0 到 1 之间'
  if (c.rerank && c.rank !== '页码优先' && !catalog.value.rank.includes(c.rank))
    return '重排模型不可用，请重新选择'
  if (!qa.value) return ''
  if (!Number.isInteger(c.context) || c.context < 1 || c.context > c.limit)
    return '上下文须为正整数且不能大于召回量'
  if (!Number.isInteger(c.near) || c.near < 0 || c.near > 5) return '邻近片数须为 0 到 5 的整数'
  if (!catalog.value.llm.includes(c.model)) return '请选择可用的回答模型'
  if (!c.prompt.trim()) return '请编写 Prompt'
  return ''
}
function publish() {
  notice.value = ''
  issue.value = validate()
  if (issue.value) return
  try {
    sessionStorage.setItem(storageKey.value, JSON.stringify(settings.value))
    notice.value = '已发布到当前标签的本库调试，刷新后可继续使用。'
  } catch {
    issue.value = '保存失败，请检查浏览器存储权限。'
  }
}
function choose() {
  const c = settings.value
  const preset =
    c.template === '原文摘录' || c.template === '注明来源'
      ? templates[c.template]
      : catalog.value.prompts.find((t) => t.id === c.template)?.text
  if (preset !== undefined)
    c.prompt = preset
      .replaceAll('{{上下文}}', '${context}')
      .replaceAll('{{用户问题}}', '${question}')
}
async function insert(token: string) {
  const e = editor.value!
  const start = e.selectionStart,
    c = settings.value
  c.prompt = c.prompt.slice(0, start) + token + c.prompt.slice(e.selectionEnd)
  await nextTick()
  e.focus()
  e.setSelectionRange(start + token.length, start + token.length)
}
async function run() {
  if (busy.value) return
  const q = query.value.trim(),
    c = { ...settings.value },
    answer = qa.value
  notice.value = ''
  if (!answer) last.value = undefined
  issue.value = !q ? '请输入问题' : validate()
  if (!issue.value && answer && timeout.value) issue.value = '模拟超时，请关闭超时后重试'
  if (issue.value) return
  busy.value = true
  const id = ++serial
  try {
    const hits = await retrieve(
      s.data!.context,
      props.library.id,
      q,
      c.limit,
      c.weight,
      answer ? c.near : 0,
    )
    if (id !== serial) return
    if (c.rerank && c.rank === '页码优先') hits.sort((a, b) => a.page - b.page)
    const ranked = c.aggregate
      ? hits.filter((r, i) => hits.findIndex((t) => t.id === r.id) === i)
      : hits
    if (answer) {
      const rows = ranked.slice(0, c.context)
      const preview = c.prompt.replace(/\$\{(question|context)\}/g, (_, k) =>
        k === 'question'
          ? q
          : rows.map((r) => ('contextText' in r && r.contextText) || r.text).join('\n'),
      )
      turns.value.unshift({
        q,
        rows,
        model: c.model,
        deep: c.deep,
        preview,
        withSource: c.template === '注明来源',
      })
      query.value = ''
    } else last.value = ranked
  } catch (e) {
    if (id === serial) issue.value = (e as Error).message
  } finally {
    if (id === serial) busy.value = false
  }
}
const numeric = computed(
  () =>
    [
      ...(qa.value
        ? [
            {
              key: 'context',
              label: '上下文数量',
              name: '上下文',
              min: 1,
              max: 200,
              step: 1,
            } as const,
          ]
        : []),
      { key: 'limit', label: '召回数量', name: '召回量', min: 1, max: 200, step: 1 },
      { key: 'weight', label: '混合检索权重', name: '混合权重', min: 0, max: 1, step: 0.01 },
    ] as const,
)
const results = computed(() =>
  qa.value
    ? turns.value
    : last.value
      ? [{ q: '', rows: last.value, model: '', deep: false, preview: '', withSource: false }]
      : [],
)
</script>
<template>
  <div class="debug">
    <header>
      <button
        v-for="label in ['检索调试', '问答调试']"
        :key="label"
        :aria-pressed="tab === label"
        @click="tab = label"
      >
        {{ label }}
      </button>
    </header>
    <div class="work">
      <aside v-show="params">
        <div class="line">
          <h2>{{ tab }}</h2>
          <button class="icon-btn" aria-label="收起参数面板" @click="params = false">
            <PanelLeftClose />
          </button>
        </div>
        <p class="caption">
          {{
            qa
              ? '基于当前知识库预览模型回答，并核对引用依据。'
              : '每次只检索当前知识库，不引用上一次提问或结果。'
          }}
        </p>
        <details open>
          <summary>
            <SlidersHorizontal :size="16" />检索参数<ChevronDown class="push" :size="16" /><small
              >调整检索范围和排序，检查知识库命中效果</small
            >
          </summary>
          <div class="controls">
            <div v-for="row in numeric" :key="row.key">
              <div>{{ row.label }}</div>
              <div class="line">
                <input
                  type="range"
                  :aria-label="
                    { limit: '调节候选条数', weight: '调节融合比例', context: '调节参考条数' }[
                      row.key
                    ]
                  "
                  :min="row.min"
                  :max="row.max"
                  :step="row.step"
                  v-model.number="settings[row.key]"
                />
                <input
                  type="number"
                  class="field"
                  :aria-label="row.name"
                  :min="row.min"
                  :max="row.max"
                  :step="row.step"
                  v-model.number="settings[row.key]"
                />
              </div>
            </div>
            <label><input type="checkbox" v-model="settings.aggregate" /> 文档聚合排序</label>
            <label><input type="checkbox" v-model="settings.rerank" /> 重排模型</label>
            <select
              v-if="settings.rerank"
              v-model="settings.rank"
              class="field"
              aria-label="选择重排模型"
            >
              <option>页码优先</option>
              <option v-for="v in catalog.rank" :key="v">{{ v }}</option>
            </select>
            <small v-if="settings.rerank">{{
              settings.rank === '页码优先'
                ? '按页码升序排列命中切片。'
                : '按样例分值排序，不调用外部重排服务。'
            }}</small>
          </div>
        </details>
        <template v-if="qa">
          <details open>
            <summary>
              <Bot :size="17" />模型回答参数<ChevronDown class="push" :size="16" /><small
                >选择本地模型样例并查看提示词展开效果</small
              >
            </summary>
            <div class="controls">
              <label
                >选择模型<select class="field" v-model="settings.model">
                  <option
                    v-if="!catalog.llm.includes(settings.model)"
                    disabled
                    :value="settings.model"
                  >
                    请重新选择模型
                  </option>
                  <option v-for="v in catalog.llm" :key="v">{{ v }}</option>
                </select></label
              >
              <template v-if="library.type === '通用知识库'">
                <div>
                  拼接邻近文本片数量
                  <div class="line">
                    <input
                      type="range"
                      aria-label="调节相邻文本片数量"
                      min="0"
                      max="5"
                      v-model.number="settings.near"
                    /><input
                      type="number"
                      class="field"
                      aria-label="邻近片数"
                      min="0"
                      max="5"
                      v-model.number="settings.near"
                    />
                  </div>
                </div>
              </template>
              <label
                >Prompt 模板<select v-model="settings.template" class="field" @change="choose">
                  <option v-for="(_, k) in templates" :key="k">{{ k }}</option>
                  <option v-for="t in catalog.prompts" :value="t.id" :key="t.id">
                    {{ t.title }} · v{{ t.version }}
                  </option>
                </select></label
              >
              <label for="debug-prompt">编写 Prompt</label>
              <div class="fields">
                <span class="caption">插入</span
                ><button
                  v-for="token in ['${context}', '${question}']"
                  :key="token"
                  class="text-action"
                  @click="insert(token)"
                >
                  {{ token }}
                </button>
              </div>
              <textarea
                class="field"
                ref="editor"
                id="debug-prompt"
                v-model="settings.prompt"
                rows="6"
              />
              <label><input type="checkbox" v-model="timeout" /> 模拟超时</label>
            </div>
          </details>
          <button class="action primary publish" @click="publish">发布配置</button>
          <p class="caption">仅保存本标签、本库的调试配置，不改变正式应用。</p>
        </template>
      </aside>
      <section class="console">
        <button v-if="!params" class="plain" @click="params = true">
          <PanelLeftOpen :size="16" />展开参数面板
        </button>
        <div v-if="qa && !turns.length" class="hello">
          <Bot :size="30" />
          <h2>你好，我是知识问答助手</h2>
          <p>调整左侧参数，提问后查看回答与对应的知识切片。</p>
        </div>
        <form @submit.prevent="run">
          <textarea
            class="field"
            v-model="query"
            aria-label="问题"
            :placeholder="qa ? '输入问题，按 Enter 发送' : '输入想要检索的内容'"
            maxlength="512"
            @keydown.enter.exact="
              (e) => {
                if (!e.isComposing) {
                  e.preventDefault()
                  run()
                }
              }
            "
          />
          <div class="line">
            <small>{{ query.length }}/512</small>
            <label v-if="qa"><input type="checkbox" v-model="settings.deep" /> 深度思考</label>
            <button type="button" class="plain push" @click="resetCurrent">
              <Trash2 v-if="qa" :size="15" />{{ qa ? '清空对话' : '重置' }}
            </button>
            <button class="action primary" :disabled="busy">
              <component :is="qa ? Send : Search" />{{ qa ? '发送' : '检索' }}
            </button>
          </div>
        </form>
        <p v-if="issue" role="alert" class="field-error">{{ issue }}</p>
        <p role="status" v-if="notice">{{ notice }}</p>
        <div class="fields">
          <span class="caption">试一试</span
          ><button class="text-action" @click="query = '本次归档要交什么？'">
            本次归档要交什么？
          </button>
        </div>
        <p class="caption">本地样例 · 模型和分值为模拟值，仅预览提示词与证据，不写入正式记录。</p>
        <div class="stack result" v-for="(result, j) in results" :key="j">
          <template v-if="result.q"
            ><strong>{{ result.q }}</strong>
            <p>
              {{
                result.rows.length
                  ? '样例回答　' +
                    (result.withSource ? '《' + result.rows[0].title + '》 · ' : '') +
                    result.rows[0].text
                  : '暂无可用证据，请补充问题。'
              }}
            </p>
            <details>
              <summary>{{ result.model }} · Prompt 预览</summary>
              <p>{{ result.preview }}</p>
            </details>
            <p class="caption" v-if="result.deep">
              深度思考模拟 · {{ new Set(result.rows.map((r) => r.id)).size }} 份资料可供核对，{{
                result.rows.length ? '请对照下方版本和命中原文。' : '建议补充问题中的关键词。'
              }}
            </p></template
          >
          <span class="caption">命中 {{ result.rows.length }} 条</span>
          <section v-for="r in result.rows" :key="r.id + '-' + r.ordinal" class="section stack">
            <div class="fields">
              <strong v-if="library.type === '数据库直连'">模型 · {{ r.title }}　开放字段</strong>
              <RouterLink
                v-else
                class="text-action"
                :to="{
                  path: '/knowledge/' + library.id + '/' + r.id + (r.qa ? '/qa' : '/preview'),
                  query: {
                    v: r.version,
                    page: r.page,
                    row: library.type === '结构化知识库' ? r.ordinal : undefined,
                  },
                }"
                >{{ r.title }}</RouterLink
              >
              <span class="caption">{{
                library.type === '通用知识库'
                  ? 'v' + r.version + ' · 切片 #' + r.ordinal + ' · 第 ' + r.page + ' 页'
                  : '记录 #' + r.ordinal
              }}</span>
              <span class="tag push">样例分值 {{ r.score.toFixed(2) }}</span>
            </div>
            <p>{{ r.text }}</p>
            <details v-if="'contextText' in r && r.contextText && r.contextText !== r.text">
              <summary>含邻近文本的上下文</summary>
              <p>{{ r.contextText }}</p>
            </details>
          </section>
        </div>
      </section>
    </div>
  </div>
</template>
<style scoped>
.debug {
  height: 100dvh;
  container-type: inline-size;
}
header {
  display: flex;
  border-bottom: 1px solid var(--line);
  height: 48px;
  padding: 6px 8px;
  gap: 4px;
}
header button {
  border-radius: 8px;
  padding: 0 16px;
  color: var(--secondary);
}
header button[aria-pressed='true'] {
  background: var(--tint);
  color: var(--kb-accent);
  font-weight: 600;
}
.work {
  display: flex;
  height: calc(100% - 48px);
}
aside {
  flex: 0 0 min(375px, 43%);
  overflow: auto;
  padding: 12px 18px 20px;
  background: #fafafb;
  border-right: 1px solid var(--line);
}
.caption,
small {
  font-size: 12px;
  line-height: 18px;
  color: var(--muted);
}
details,
form {
  border-radius: 12px;
  border: 1px solid var(--line);
  padding: 14px;
  background: white;
  margin-top: 14px;
}
summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  font-weight: 600;
}
summary small {
  width: 100%;
  font-weight: 400;
}
.controls {
  display: grid;
  gap: 12px;
  grid-template-columns: minmax(0, 1fr);
  margin-top: 16px;
  font-size: 13px;
}
.controls .line {
  margin-top: 4px;
}
input[type='range'] {
  flex: 1;
  min-width: 0;
  height: 24px;
}
input.field {
  width: 80px;
  height: 32px;
}
.controls textarea.field {
  height: 144px;
}
.publish {
  width: 100%;
  margin: 14px 0 6px;
}
.console {
  flex: 1;
  min-width: 0;
  overflow: auto;
  padding: 16px 24px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  overflow-wrap: anywhere;
}
.console > * {
  flex-shrink: 0;
}
.hello {
  margin: 9vh auto 4vh;
  text-align: center;
  color: var(--secondary);
}
.hello h2 {
  margin: 12px 0;
}
form {
  margin: 0;
  padding: 10px 14px;
}
form textarea.field {
  border: 0;
  padding: 2px;
  height: 56px;
  resize: none;
  outline-offset: 1px;
}
.result p {
  white-space: pre-wrap;
  line-height: 1.8;
}
.result details {
  margin: 0;
}
@container (max-width:820px) {
  aside {
    padding-inline: 10px;
  }
  .console {
    padding: 12px;
  }
  .line {
    gap: 6px;
    flex-wrap: wrap;
  }
  .controls {
    gap: 8px;
  }
}
</style>
