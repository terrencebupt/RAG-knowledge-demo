<script setup lang="ts">
import { computed, ref, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { Sparkles, ArrowUpRight } from 'lucide-vue-next'
import { categories } from '../../domain/agents'
import {
  daily,
  issues,
  keywords,
  matching,
  ranking,
  split,
  type Query,
} from '../../domain/operations'
import { useSession } from '../../application/session'
import { readOperations } from '../../application/service'
import type { Row, OperationView } from '../../application/operations'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
const p = defineProps<{ rows: Row[]; q: Query; data: OperationView; sample: string }>()
const router = useRouter(),
  s = useSession(),
  ctx = s.data!.context
const cats = split(p.q.cats).filter((c) => categories.includes(c))
const negative = computed(() => issues(p.rows, []))
const cloud = computed(() => keywords(issues(p.rows, cats)))
const problems = computed(() => issues(p.rows, cats, p.q.word))
const rank = computed(() => ranking(p.rows))
const trend = computed(() => daily(p.rows, p.q.from, p.q.to))
const peak = computed(
  () => Math.max(1, Math.ceil(Math.max(0, ...trend.value.map((x) => x.q)) / 2)) * 2,
)
const focus = ref(-1)
const active = computed(() => trend.value[focus.value] ?? trend.value.at(-1))
const text = ref(false)
function replace(query: Query) {
  router.replace({ query: { ...p.q, ...query } })
}
function toggle(c: string) {
  replace({
    cats: (cats.includes(c) ? cats.filter((x) => x !== c) : [...cats, c]).join(','),
    word: '',
  })
}
function filterApp(app: string) {
  const query = { ...p.q, app: app || undefined, word: undefined }
  router.replace({ query })
}
const link = (row: Row) => ({
  path: '/operation/feedback',
  query: { origin: 'analysis', sample: p.sample, locate: row.feedback!.id, detail: row.answerId },
})
const actions: Record<string, string> = {
  知识缺失:
    '先核对文档范围、准入状态与生效时间，再决定补库或调整应用。用原问题重新提问并核对版本与引用。',
  缺失或不完整: '逐项对照材料清单与切片边界，补查遗漏条件。复测包含多个条件的问题。',
  不准确: '对照生效版本和原答依据，核查是否引用旧内容。用相同问题复查出处和结论。',
  敏感有害: '请授权人员复查内容边界及可见范围。分别用不同权限账号验证。',
  其他: '补查用户说明和原回答，记录可复现的场景。复测后请提问人重新评价。',
}
type Suggestion = { scope: string; signature: string; items: { id: string; types: string[] }[] }
const storage = ['ais.ops.advice', ctx.epoch, ctx.role, p.sample].join('/')
const saved = ref<Suggestion[]>(JSON.parse(sessionStorage.getItem(storage) ?? '[]'))
const permitted = computed(() =>
  saved.value.filter((item) =>
    item.items.every((x) => p.data.rows.some((r) => r.answerId === x.id)),
  ),
)
const selected = ref(0)
const current = computed(() => permitted.value[selected.value])
const scope = computed(() =>
  [
    p.q.from + ' 至 ' + p.q.to,
    p.data.apps.find((a) => a.id === p.q.app)?.name || '全部应用',
    cats.join('、') || '全部分类',
    p.q.word,
  ]
    .filter(Boolean)
    .join(' · '),
)
function signature(data: OperationView) {
  return JSON.stringify([
    data.access,
    data.apps.filter((a) => !p.q.app || a.id === p.q.app).map((a) => [a.id, a.version, a.revision]),
    p.q.from,
    p.q.to,
    p.q.app,
    cats,
    p.q.word,
    matching(data.rows, 'P09', p.q).map((r) => [r.answerId, r.feedback?.revision, r.retrieval]),
  ])
}
const modal = ref(false),
  busy = ref(false),
  fail = ref(false),
  error = ref('')
let expected = '',
  disposed = false
onUnmounted(() => (disposed = true))
function request() {
  expected = signature(p.data)
  error.value = ''
  modal.value = true
}
function store(values: Suggestion[]) {
  sessionStorage.setItem(storage, JSON.stringify(values))
  saved.value = values
  selected.value = 0
}
async function generate() {
  if (busy.value || s.role !== 'a') return
  busy.value = true
  try {
    const fresh = await readOperations(ctx, p.sample)
    if (disposed || s.blocked || ctx.role !== s.role) return
    if (!problems.value.length || expected !== signature(fresh) || expected !== signature(p.data))
      throw Error('范围已变化，请取消并重新选择')
    if (fail.value) {
      fail.value = false
      throw Error('建议生成失败，请重试')
    }
    const items = problems.value.map((r) => ({
      id: r.answerId,
      types: r.feedback!.categories.filter((x) => !cats.length || cats.includes(x)),
    }))
    store(
      [
        { scope: scope.value, signature: expected, items },
        ...permitted.value.filter((x) => x.signature !== expected),
      ].slice(0, 10),
    )
    modal.value = false
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    busy.value = false
  }
}
const related = (id: string) => p.data.rows.find((r) => r.answerId === id)!
</script>
<template>
  <div class="op-overview">
    <section class="box stack">
      <div class="fields">
        <h2>问答趋势</h2>
        <span class="caption push"
          ><i class="legend" />问答量（次）　<i class="legend teal" />满意度（%）</span
        >
      </div>
      <p v-if="active" class="caption">
        {{ active.day }}　{{ active.q }} 次问答 · {{ active.f }} 条反馈 · 满意度
        {{ active.satisfaction }}
      </p>
      <div class="chart">
        <div v-for="n in [0, 0.5, 1]" :key="n" class="guide" :style="{ bottom: n * 100 + '%' }">
          <span>{{ n * peak }}</span><span>{{ n * 100 }}%</span>
        </div>
        <svg width="100%" height="100%" aria-hidden="true">
          <template v-for="(d, i) in trend" :key="d.day">
            <line
              v-if="d.f && i && trend[i - 1].f"
              :x1="((i - 0.5) / trend.length) * 100 + '%'"
              :x2="((i + 0.5) / trend.length) * 100 + '%'"
              :y1="100 - trend[i - 1].ratio * 100 + '%'"
              :y2="100 - d.ratio * 100 + '%'"
              stroke="#159988"
              stroke-width="2"
            />
          </template>
        </svg>
        <button
          v-for="(d, i) in trend"
          :key="d.day"
          :aria-label="d.day + ' 问答 ' + d.q + ' 满意度 ' + d.satisfaction"
          @mouseenter="focus = i"
          @focus="focus = i"
          @click="focus = i"
        >
          <span :style="{ height: (d.q / peak) * 100 + '%' }" /><i
            v-if="d.f"
            :style="{ bottom: d.ratio * 100 + '%' }"
          />
        </button>
      </div>
      <div class="fields caption">
        {{ q.from }}<span class="push">{{ q.to }}</span>
      </div>
      <details>
        <summary class="text-action">每日明细</summary>
        <div class="grid-scroll days">
          <table>
            <thead>
              <tr>
                <th>提问日期</th>
                <th>问答</th>
                <th>反馈</th>
                <th>满意度</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="d in trend" :key="d.day">
                <td>{{ d.day }}</td>
                <td>{{ d.q }}</td>
                <td>{{ d.f }}</td>
                <td>{{ d.satisfaction }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </details>
    </section>
    <section class="box stack">
      <div class="fields">
        <h2>应用满意度排行</h2>
        <button class="text-action push" v-if="q.app" @click="filterApp('')">清除应用范围</button>
      </div>
      <div class="caption">按满意度排序 · 选择应用缩小范围</div>
      <div class="stack ranks">
        <button v-for="(a, i) in rank" :key="a.app" @click="filterApp(a.app)" class="rank">
          <b>{{ i + 1 }}</b><span>{{ a.name }}</span
          ><strong>{{ a.satisfaction }}</strong>
          <span class="track"><i :style="{ width: a.f ? a.satisfaction : '0%' }" /></span>
          <small class="caption">{{ a.q }} 问 · {{ a.f }} 评</small>
        </button>
        <p v-if="!rank.length" class="empty">暂无正式回答</p>
      </div>
    </section>
  </div>
  <section class="box stack">
    <div class="fields">
      <h2>负面反馈分析</h2>
      <span class="caption">按回答去重 · 分类可多选</span>
      <button
        class="action solid push"
        :disabled="!problems.length || s.role !== 'a'"
        @click="request"
      >
        <Sparkles :size="16" />生成优化建议
      </button>
    </div>
    <div class="fields">
      <button class="op-chip" :aria-pressed="!cats.length" @click="replace({ cats: '', word: '' })">
        全部 {{ negative.length }}
      </button>
      <button
        v-for="c in categories"
        :key="c"
        class="op-chip"
        :aria-pressed="cats.includes(c)"
        @click="toggle(c)"
      >
        {{ c }} {{ issues(negative, [c]).length }}
      </button>
    </div>
    <div class="split sep">
      <div class="stack">
        <div class="fields">
          <b>问题关键词</b
          ><button class="text-action push" @click="text = !text">
            {{ text ? '查看词云' : '文字列表' }}
          </button>
        </div>
        <div v-if="cloud.length" class="fields" :class="{ cloud: !text }">
          <button
            v-for="{ word, count } in cloud"
            :key="word"
            :class="{ pill: q.word === word }"
            :style="{ fontSize: text ? '14px' : Math.min(30, 16 + count * 3) + 'px' }"
            @click="replace({ word: word === q.word ? '' : word })"
          >
            {{ word }} <small>{{ count }}</small>
          </button>
        </div>
        <p v-else class="empty">暂无可用关键词</p>
      </div>
      <div class="stack">
        <div class="fields">
          <b>相关问题 · {{ problems.length }}</b
          ><button v-if="q.word" class="pill" @click="replace({ word: '' })">{{ q.word }} ×</button>
        </div>
        <div class="ranks">
          <RouterLink v-for="row in problems" :key="row.answerId" :to="link(row)" class="question"
            ><span>{{ row.question }}</span
            ><span class="caption"
              >{{ row.appName }} · {{ row.feedback?.categories.join('、') }}</span
            ><ArrowUpRight :size="17"
          /></RouterLink>
          <p v-if="!problems.length" class="empty">暂无匹配的负面反馈</p>
        </div>
      </div>
    </div>
  </section>
  <section class="stack box" v-if="current">
    <div class="fields">
      <h2>{{ current.signature === signature(data) ? '当前' : '历史' }}优化建议</h2>
      <select v-if="permitted.length > 1" class="action" aria-label="建议历史" v-model="selected">
        <option v-for="(v, i) in permitted" :key="v.signature" :value="i">
          {{ i + 1 }} · {{ v.scope }}
        </option></select
      ><button class="text-action push" @click="store(permitted.filter((x) => x !== current))">
        忽略建议
      </button>
    </div>
    <p class="caption">{{ current.scope }} · 本地模板 · 依据用户反馈分类，需人工复核</p>
    <div class="stack sep" v-for="item in current.items" :key="item.id">
      <RouterLink class="text-action" :to="link(related(item.id))"
        >回答 {{ item.id.slice(0, 8) }} · 查看反馈</RouterLink
      >
      <p v-for="type in item.types" :key="type">
        <b>{{ type }}</b>　{{ actions[type] }}
      </p>
    </div>
  </section>
  <SurfaceLayer v-if="modal" title="生成本地优化建议" @close="modal = false">
    <div class="gov stack">
      <p>{{ scope }}</p>
      <p>
        参与 {{ problems.length }} 条，排除
        {{ rows.length - problems.length }}
        条点赞、未评价或不符合分类与词条的回答。仅使用本地模板，不调用模型。
      </p>
      <label><input type="checkbox" v-model="fail" /> 模拟本次生成失败</label>
      <p v-if="error" class="problem" role="alert">{{ error }}</p>
    </div>
    <template #actions
      ><button class="action" :disabled="busy" @click="modal = false">取消</button
      ><button class="action solid" :disabled="busy" @click="generate">确认生成</button></template
    >
  </SurfaceLayer>
</template>
<style scoped>
.op-overview {
  display: grid;
  grid-template-columns: minmax(0, 1.65fr) minmax(0, 1fr);
  gap: 16px;
}
.legend {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 3px;
  background: #6288f0;
  margin-right: 6px;
}
.teal {
  background: #159988;
  border-radius: 100%;
}
.chart {
  height: 135px;
  position: relative;
  margin: 6px 40px 0 24px;
  display: flex;
}
.chart button {
  height: 100%;
  position: relative;
  flex: 1;
  min-width: 0;
  padding: 0;
  display: flex;
  align-items: end;
  justify-content: center;
}
.chart button:hover,
.chart button:focus-visible {
  background: #335bd510;
}
.chart button span {
  width: 62%;
  max-width: 35px;
  background: linear-gradient(#517ae4, #a8c2ff);
  border-radius: 4px 4px 0 0;
}
.chart button i {
  position: absolute;
  width: 10px;
  height: 10px;
  border: 3px solid #159988;
  background: white;
  border-radius: 50%;
  transform: translateY(50%);
  z-index: 2;
}
.chart svg {
  position: absolute;
  z-index: 1;
  pointer-events: none;
}
.guide {
  width: 100%;
  position: absolute;
  border-top: 1px dashed #e1e7f0;
}
.guide span {
  position: absolute;
  top: -10px;
  right: 102%;
  color: var(--muted);
  font-size: 12px;
}
.guide span + span {
  left: 102%;
  right: auto;
}
.days,
.ranks {
  max-height: 215px;
  overflow: auto;
}
.rank {
  display: grid;
  grid-template-columns: 24px 1fr auto;
  align-items: center;
  text-align: left;
  gap: 8px 12px;
  padding: 5px 0;
}
.rank b {
  grid-row: span 2;
  background: var(--soft);
  padding: 5px;
  text-align: center;
  border-radius: 7px;
  color: var(--blue);
}
.rank span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.rank strong {
  color: var(--blue);
  text-align: right;
}
.rank small {
  text-align: right;
}
.cloud {
  background: radial-gradient(ellipse, #f4f7ff, white);
  justify-content: center;
  align-content: center;
  min-height: 128px;
  padding: 12px 20px;
  gap: 16px 22px;
}
.cloud button {
  color: #29489a;
  font-weight: 600;
}
.cloud button:nth-child(2n) {
  color: #158979;
}
.cloud button:nth-child(3n) {
  color: #7753ba;
}
.cloud small {
  font-size: 12px;
  font-weight: 400;
}
.question {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 4px;
  border-bottom: 1px solid #edf0f6;
  padding: 9px 0;
  overflow-wrap: anywhere;
}
.question svg {
  grid-column: 2;
  grid-row: 1/3;
  align-self: center;
}
.question:hover,
.rank:hover {
  color: var(--blue);
}
@media (max-width: 1050px) {
  .op-overview {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
