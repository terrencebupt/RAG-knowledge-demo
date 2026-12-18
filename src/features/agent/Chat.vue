<script setup lang="ts">
import { computed, ref, nextTick, watch, onMounted, onBeforeUnmount } from 'vue'
import {
  ArrowUp,
  Plus,
  ThumbsUp,
  ThumbsDown,
  Copy,
  Bot,
  MessageCircle,
  ArrowLeft,
  BookOpen,
  Square,
  Settings2,
} from 'lucide-vue-next'
import { categories, expand, official, type Config, type Turn } from '../../domain/agents'
import type { AgentView } from '../../application/agentAnswers'
import { readAgentTurns } from '../../application/service'
import { useSession } from '../../application/session'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
import { send, editPath, clipboard } from './shared'
const p = defineProps<{ app: AgentView; channel: Turn['channel']; debug?: Config }>()
const s = useSession(),
  id = p.app.id
const key =
  'chat.' +
  JSON.stringify([
    s.data!.context.epoch,
    s.data!.context.session,
    s.role,
    id,
    p.channel,
    history.state.aisEntry,
  ])
const thread = ref(sessionStorage.getItem(key) ?? crypto.randomUUID()),
  input = ref(''),
  box = ref<HTMLElement>(),
  fault = ref('正常'),
  busy = ref(false)
const config = computed(() => p.debug ?? p.app.display!)
const all = computed(() => p.app.turns.filter((t) => t.user === s.role && t.channel === p.channel))
const threads = computed(() =>
  [...new Set(all.value.map((t) => t.thread).reverse())].map((k) =>
    all.value.find((t) => t.thread === k)!,
  ),
)
const turns = computed(() => all.value.filter((t) => t.thread === thread.value))
const current = computed(() => turns.value.find((t) => t.state === '等待中'))
function remember() {
  sessionStorage.setItem(key, thread.value)
}
function change(k: string = crypto.randomUUID()) {
  recent.value = false
  thread.value = k
  input.value = ''
  remember()
  bottom()
}
function bottom() {
  nextTick(() => box.value?.scrollTo(0, box.value.scrollHeight))
}
const recent = ref(false)
const cacheKey = key + '.back'
onMounted(() => {
  const back = sessionStorage.getItem(cacheKey)
  if (back) {
    const state = JSON.parse(back)
    sessionStorage.removeItem(cacheKey)
    input.value = state.input
    box.value?.scrollTo(0, state.scroll)
  } else bottom()
})
onBeforeUnmount(() => {
  if (box.value)
    sessionStorage.setItem(
      cacheKey,
      JSON.stringify({ input: input.value, scroll: box.value.scrollTop }),
    )
})
watch(() => turns.value.map((t) => t.id + t.state).join(), bottom)
async function submit() {
  if (!input.value.trim() || busy.value || current.value) return
  busy.value = true
  const submitting = thread.value,
    question = input.value
  remember()
  if (
    await send({
      id,
      op: 'send',
      turn: crypto.randomUUID(),
      thread: thread.value,
      question: input.value,
      channel: p.channel,
      debug: p.debug,
      fault: fault.value === '正常' ? '' : fault.value,
    })
  ) {
    if (thread.value === submitting && input.value === question) input.value = ''
  }
  busy.value = false
}
async function copyAnswer(t: Turn) {
  const ctx = s.data?.context
  if (!ctx || s.blocked) return
  try {
    const rows = await readAgentTurns(ctx, id, 'copy')
    const row = rows.find(
      (x) =>
        x.id === t.id &&
        x.answerId === t.answerId &&
        x.thread === thread.value &&
        x.channel === p.channel,
    )
    if (
      !box.value ||
      s.blocked ||
      ctx.role !== s.role ||
      ctx.epoch !== s.data?.context.epoch ||
      ctx.session !== s.data?.context.session
    )
      return
    if (row && row.answer === t.answer) return clipboard(row.answer)
  } catch {
    // 读取失败时不能退回复制旧文本。
  }
  await s.refresh(true)
  s.notify('回答或权限已变化，请重新确认', true)
}
const simulated = ref<Record<string, string>>({})
function enter(e: KeyboardEvent) {
  if (!e.shiftKey && !e.isComposing) {
    e.preventDefault()
    if (!e.repeat) void submit()
  }
}
const selected = ref(''),
  revision = ref(0),
  note = ref(''),
  reasons = ref<string[]>([]),
  failed = ref(false),
  error = ref('')
function negative(t: Turn) {
  selected.value = t.id
  revision.value = t.feedback?.revision ?? 0
  note.value = t.feedback?.note ?? ''
  reasons.value = [...(t.feedback?.categories ?? [])]
  error.value = ''
}
async function rate(turn: string, positive: boolean, rev: number) {
  if (!positive && failed.value) {
    failed.value = false
    error.value = '保存失败，已保留输入，请重试'
    return
  }
  if (
    await send({
      id,
      op: 'rate',
      turn,
      positive,
      revision: rev,
      note: note.value,
      categories: reasons.value,
    })
  )
    selected.value = ''
  else error.value = s.notice
}
</script>
<template>
  <div class="ag ag-chat" :class="{ debug }" :style="{ '--tone': config.color }">
    <aside v-if="!debug" class="ag-side" :class="{ recent }">
      <button class="ag-mobile" @click="recent = false">关闭会话栏</button>
      <RouterLink to="/agent" class="fields"><ArrowLeft :size="16" />智能体</RouterLink>
      <button class="ag-new" @click="change()"><Plus :size="16" />新会话</button>
      <h4>最近会话</h4>
      <button
        v-for="t in threads"
        :key="t.thread"
        :class="{ selected: t.thread === thread }"
        @click="change(t.thread)"
      >
        <MessageCircle :size="15" /><span>{{ t.question }}</span>
      </button>
    </aside>
    <section class="ag-conversation">
      <header class="fields">
        <button v-if="!debug" class="ag-mobile" @click="recent = true">最近会话</button>
        <strong>{{ config.title || config.name }}</strong><span class="ag-tag">{{
          debug ? '调试' : 'a' + app.version + ' · ' + channel
        }}</span
        ><small>本地模拟</small>
        <RouterLink class="text-action ag-push" v-if="app.edit && !debug" :to="editPath(id)"
          ><Settings2 :size="16" />编辑应用</RouterLink
        >
        <button class="action ag-mobile-new" @click="change()">
          {{ debug ? '清空会话' : '新会话' }}
        </button>
      </header>
      <div ref="box" class="ag-messages">
        <div v-if="!turns.length" class="ag-welcome stack">
          <img v-if="config.avatar" :src="config.avatar" alt="" class="ag-glyph" /><span
            v-else
            class="ag-glyph"
            ><Bot :size="30"
          /></span>
          <h2>{{ config.welcome || config.name }}</h2>
          <p class="muted">{{ config.description }}</p>
          <div class="fields">
            <button v-for="q in config.questions" :key="q" class="action" @click="input = q">
              {{ q }}
            </button>
          </div>
          <div class="fields" v-if="!debug">
            <template v-for="(x, i) in config.links" :key="i"
              ><button v-if="x.type === '预设问题'" class="text-action" @click="input = x.target">
                {{ x.title }}</button
              ><RouterLink v-else class="text-action" :to="x.target">{{
                x.title
              }}</RouterLink></template
            >
          </div>
        </div>
        <article v-for="(t, i) in turns" :key="t.id" class="ag-turn stack">
          <small v-if="i && turns[i - 1].version !== t.version"
            >应用版本已更新至 a{{ t.version }}</small
          >
          <p class="ag-question">{{ t.question }}</p>
          <div class="fields">
            <Bot :size="18" /><b>{{ t.appName }}</b
            ><small>{{ debug ? '调试' : 'a' + t.version }} · 第 {{ i + 1 }} 轮</small>
          </div>
          <template v-if="t.state === '已完成'">
            <p>{{ t.answer }}</p>
            <RouterLink
              v-for="source in t.sources"
              :key="source.path"
              :to="source.path"
              class="ag-cite"
              ><BookOpen :size="16" /> {{ source.scope }} / {{ source.title }} · v{{ source.v }} ·
              第 {{ source.page }} 页 · 切片 {{ source.index + 1
              }}<small>{{ source.quote }}</small></RouterLink
            >
            <details v-if="t.debug">
              <summary>
                检索候选 {{ t.candidates.length }} → 实际上下文 {{ t.context.length }} → 回答引用
                {{ t.sources.length }}
              </summary>
              <p>
                {{ t.debug.model }} · 创造性 {{ t.debug.creativity }} · 多样性
                {{ t.debug.diversity }} · {{ t.debug.rag ? 'RAG 开启' : 'RAG 关闭' }}
              </p>
              <p>
                {{
                  expand(
                    t.debug.prompt,
                    t.question,
                    t.context.map((x) => x.quote).join(' '),
                    t.time,
                  )
                }}
              </p>
              <p v-for="x in t.candidates" :key="x.path + x.index">
                {{ x.title }} v{{ x.v }} 第 {{ x.page }} 页 · {{ x.score.toFixed(2) }} ·
                {{
                  t.context.some((y) => y.path === x.path && y.index === x.index)
                    ? '纳入上下文'
                    : '超过上下文数量'
                }}
              </p>
            </details>
            <div class="fields">
              <button class="icon-btn" aria-label="复制回答" @click="copyAnswer(t)">
                <Copy />
              </button>
              <template v-if="official(t)">
                <button
                  class="icon-btn"
                  aria-label="点赞"
                  :aria-pressed="t.feedback?.positive === true"
                  @click="rate(t.id, true, t.feedback?.revision ?? 0)"
                >
                  <ThumbsUp />
                </button>
                <button
                  class="icon-btn"
                  aria-label="点踩"
                  :aria-pressed="t.feedback?.positive === false"
                  @click="negative(t)"
                >
                  <ThumbsDown />
                </button>
                <small v-if="t.feedback">{{
                  t.feedback.positive ? '已赞' : t.feedback.status
                }}</small>
              </template>
              <template v-else>
                <button
                  v-for="label in ['赞', '踩']"
                  :key="label"
                  class="text-action"
                  @click="simulated[t.id] = label"
                >
                  模拟{{ label }}
                </button>
                <small
                  >{{
                    simulated[t.id] ? '已模拟' + simulated[t.id] + '，' : ''
                  }}不计入正式反馈</small
                >
              </template>
            </div>
          </template>
          <p v-else-if="t.state === '等待中'">正在检索并生成回答…</p>
          <div v-else-if="t.state === '失败'" class="fields">
            本次回答未完成 · {{ t.fault
            }}<button
              class="text-action"
              @click="send({ id, op: 'retry', turn: t.id, attempt: t.attempt })"
            >
              原题重试</button
            ><button class="text-action" @click="input = t.question">编辑问题</button>
          </div>
          <p v-else>已停止</p>
        </article>
      </div>
      <footer class="ag-compose">
        <div>
          <textarea
            v-model="input"
            aria-label="提问"
            rows="2"
            :placeholder="turns.length ? config.placeholder : config.first"
            @keydown.enter="enter"
          />
          <div class="fields">
            <select v-model="fault" aria-label="模拟场景">
              <option>正常</option>
              <option>模型超时</option>
              <option>检索故障</option></select
            ><small>Shift + 回车换行</small>
            <button
              v-if="current"
              class="icon-btn ag-push"
              aria-label="停止生成"
              @click="send({ id, op: 'stop', turn: current.id, attempt: current.attempt })"
            >
              <Square />
            </button>
            <button
              v-else
              class="icon-btn ag-push"
              aria-label="发送"
              :disabled="!input.trim() || busy || s.busy"
              @click="submit"
            >
              <ArrowUp />
            </button>
          </div>
        </div>
        <small>{{ config.brand }} {{ config.hint }} {{ config.signature }}</small>
      </footer>
    </section>
    <SurfaceLayer v-if="selected" title="反馈原因" @close="selected = ''">
      <div class="stack">
        <label v-for="reason in categories" :key="reason"
          ><input type="checkbox" :value="reason" v-model="reasons" />{{ reason }}</label
        >
        <textarea class="field" placeholder="补充说明" v-model="note" /><label
          ><input type="checkbox" v-model="failed" />模拟本次保存失败</label
        >
        <p role="alert" v-if="error">{{ error }}</p>
      </div>
      <template #actions
        ><button class="action" @click="selected = ''">取消</button
        ><button class="action solid" :disabled="s.busy" @click="rate(selected, false, revision)">
          提交反馈
        </button></template
      >
    </SurfaceLayer>
  </div>
</template>
