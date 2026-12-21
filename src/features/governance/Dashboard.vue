<script setup lang="ts">
import { ref, computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  LibraryBig,
  Activity,
  ShieldCheck,
  ClipboardList,
  ArrowUpRight,
  ChartNoAxesCombined,
} from 'lucide-vue-next'
import { dashboard, display, grades, percent, observe } from '../../domain/governance'
import { roles } from '../../domain/model'
import { useSession } from '../../application/session'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
import Pager from './Pager.vue'
import Trend from './Trend.vue'
import './governance.css'
const s = useSession(),
  router = useRouter(),
  route = useRoute(),
  q = Object.fromEntries(
    Object.entries(route.query).filter(([, v]) => typeof v === 'string'),
  ) as Record<string, string>
const period = q.period || '本月',
  group = q.group || '可见知识库',
  drawer = q.drawer || '',
  type = q.type
const range =
  q.start && q.end && q.start <= q.end && Date.parse(q.end) - Date.parse(q.start) < 366 * 86400000
    ? { start: q.start, end: q.end }
    : observe(period)
const start = ref(range.start),
  end = ref(range.end),
  error = ref('')
const data = computed(() => dashboard(s.data?.governance ?? [], group, range.start, range.end))
const show = ref(false)
const refreshFailed = ref(false)
const colors = ['#2467e9', '#21ae92', '#f5ae37', '#f28346', '#ea5d71', '#c9d0df']
const bands = computed(() =>
  grades.map((g, i) => ({
    g,
    color: colors[i],
    n: data.value.rows.filter((r) => r.grade === g).length,
  })),
)
const cards = computed(() => {
  const d = data.value
  return [
    {
      icon: LibraryBig,
      label: '知识库总数',
      value: d.rows.length,
      sub: '已评分 ' + d.scored.length + ' 个',
      action: '全部知识库',
    },
    {
      icon: Activity,
      label: '平均健康评分',
      value: d.avg === null ? '未评分' : display(d.avg),
      sub: '各库等权平均',
      action: '最健康',
    },
    {
      icon: ShieldCheck,
      label: '健康库占比',
      value: percent(d.healthy, d.scored.length),
      sub: '健康库 ' + d.healthy + ' 个',
      action: '健康库',
    },
    {
      icon: ClipboardList,
      label: '待处理问题',
      value: d.issues.length,
      sub: '含待验收问题',
      action: '待处理问题',
    },
  ]
})
const common = { group, period, start: q.start, end: q.end }
function open(name: string, g?: string, t?: string) {
  router.replace({ query: { ...common, drawer: name, grade: g, type: t } })
}
function changePeriod(value: string) {
  if (
    value === '自定义' &&
    (!start.value ||
      !end.value ||
      start.value > end.value ||
      Date.parse(end.value) - Date.parse(start.value) >= 366 * 86400000)
  ) {
    error.value = '请选择首尾有序且不超过 366 天的区间'
    return
  }
  router.replace({
    query: {
      group,
      period: value,
      ...(value === '自定义' ? { start: start.value, end: end.value } : {}),
    },
  })
}
function choose(event: Event) {
  router.replace({ query: { ...common, group: (event.target as HTMLSelectElement).value } })
}
const search = ref(q.search ?? ''),
  status = ref(
    q.status ??
      (drawer === '全部知识库' || drawer === '待处理问题'
        ? '全部'
        : q.grade === '未评分'
          ? '未评分'
          : '已评分'),
  ),
  level = ref(q.grade === '未评分' ? '' : (q.grade ?? '')),
  order = ref(q.order ?? (drawer === '需关注' ? '升序' : '降序'))
function filters() {
  return {
    ...common,
    drawer,
    type,
    search: search.value,
    status: status.value,
    grade: level.value,
    order: order.value,
  }
}
function filter() {
  router.replace({ query: filters() })
}
function reset() {
  search.value = level.value = ''
  order.value = drawer === '需关注' ? '升序' : '降序'
  status.value = ['全部知识库', '待处理问题'].includes(drawer) ? '全部' : '已评分'
  filter()
}
const applied = filters()
const ranking = computed(() =>
  data.value.rows
    .map((r) => ({ ...r, count: r.active.filter((i) => !type || i.type === type).length }))
    .filter(
      (r) =>
        (drawer !== '待处理问题' || r.count > 0) &&
        (drawer !== '健康库' || (r.score ?? 0) >= 80) &&
        (applied.status === '全部' ||
          (applied.status === '已评分') === (r.score !== null && r.grade !== '待核')) &&
        (!applied.grade || r.grade === applied.grade) &&
        (r.name + ' ' + r.id).toLowerCase().includes(applied.search.trim().toLowerCase()),
    )
    .sort(
      (a, b) =>
        Number(a.score === null) - Number(b.score === null) ||
        ((a.score ?? 0) - (b.score ?? 0)) * (applied.order === '升序' ? 1 : -1) ||
        a.id.localeCompare(b.id),
    ),
)
const contribution = drawer === '治理贡献',
  total = computed(() => (contribution ? data.value.people.length : ranking.value.length))
const page = computed(() => Math.max(1, Math.min(Number(q.page) || 1, Math.ceil(total.value / 10))))
const url = (id: string, issues = false) => ({
  path: '/knowledge/' + id + '/health' + (issues ? '/issues' : ''),
  query: { type },
})
const top = computed(() => [
  data.value.scored.slice(0, 5),
  data.value.scored
    .slice()
    .sort((a, b) => a.score! - b.score! || a.id.localeCompare(b.id))
    .slice(0, 5),
])
</script>
<template>
  <div class="gov dashboard stack">
    <div class="fields filters">
      <h1>知识健康分析</h1>
      <button class="text-action" @click="show = !show">评分说明</button>
      <select class="field push" aria-label="统计范围" :value="group" @change="choose">
        <option
          v-for="v in [
            '可见知识库',
            '评分组',
            '仅 C',
            '仅 D',
            '边界组',
            '历史快照',
            '未评分有问题',
          ]"
          :key="v"
        >
          {{ v }}
        </option>
      </select>
      <button class="action" @click="s.refresh()">刷新</button>
    </div>
    <div v-if="show" class="hint">
      四项维度按各库生效权重加权，原始分用于分级。优秀 ≥90，良好 ≥80，一般 ≥60，较差 ≥40，危险
      &lt;40。未评分不参与均值。缺少可比的上月末快照，暂不展示环比。<button
        class="text-action"
        @click="refreshFailed = true"
      >
        模拟趋势读取失败
      </button>
    </div>
    <p v-if="group !== '可见知识库'" class="caption">
      治理演示 · {{ group }}　{{
        group === '历史快照' ? '维度按 2026-12-14 快照展示' : '独立样例不写入本库记录'
      }}
    </p>
    <div class="cards">
      <button v-for="c in cards" :key="c.label" class="box stat" @click="open(c.action)">
        <span class="fields"
          ><span class="symbol"><component :is="c.icon" :size="18" /></span>{{ c.label
          }}<ArrowUpRight class="push" :size="16" color="#929bac"
        /></span>
        <strong class="metric">{{ c.value }}</strong><span class="caption">{{ c.sub }}</span>
      </button>
    </div>
    <div class="overview">
      <section class="box stack">
        <div class="fields">
          <h2>评分等级分布</h2>
          <span class="caption push"
            >覆盖率 {{ percent(data.scored.length, data.rows.length) }}</span
          >
        </div>
        <div class="distribution">
          <div
            class="wheel"
            :style="{
              background: data.rows.length
                ? 'conic-gradient(' +
                  bands
                    .map(
                      (b, i) =>
                        b.color +
                        ' ' +
                        (100 * bands.slice(0, i).reduce((n, x) => n + x.n, 0)) / data.rows.length +
                        '% ' +
                        (100 * bands.slice(0, i + 1).reduce((n, x) => n + x.n, 0)) /
                          data.rows.length +
                        '%',
                    )
                    .join(',') +
                  ')'
                : '#edf0f6',
            }"
          >
            <div>
              <strong class="metric">{{ data.rows.length }}</strong><span class="caption"
                >知识库</span
              >
            </div>
          </div>
          <div class="legend">
            <button v-for="b in bands" :key="b.g" @click="open('等级分布', b.g)">
              <i :style="{ background: b.color }" />{{ b.g }} <b>{{ b.n }}</b>
            </button>
          </div>
        </div>
      </section>
      <section class="box stack">
        <div class="fields">
          <h2>四维健康评分</h2>
          <span class="caption push">已评分 {{ data.scored.length }} / {{ data.rows.length }}</span>
        </div>
        <div class="dimensions">
          <details v-for="d in data.dims" :key="d.name">
            <summary>
              <span class="fields"
                >{{ d.name }}<strong class="push">{{ display(d.value) }}</strong></span
              >
              <div class="track"><i :style="{ width: (d.value ?? 0) + '%' }" /></div>
              <span class="caption"
                >参与 {{ d.count }} · 缺失 {{ d.missing }} · 待更新 {{ d.updating }}</span
              >
            </summary>
            <p class="caption">最高 {{ d.high || '—' }}　最低 {{ d.low || '—' }}</p>
          </details>
        </div>
      </section>
    </div>
    <section class="box stack">
      <div class="fields filters">
        <ChartNoAxesCombined :size="18" color="#335bd5" />
        <h2>健康评分趋势</h2>
        <span class="push" />
        <button
          class="action"
          v-for="v in ['本周', '本月', '本季度', '近半年']"
          :key="v"
          :class="{ solid: period === v }"
          @click="changePeriod(v)"
        >
          {{ v }}
        </button>
        <input aria-label="起始日" type="date" class="field" v-model="start" />至<input
          aria-label="结束日"
          type="date"
          class="field"
          v-model="end"
        /><button class="action" @click="changePeriod('自定义')">查询</button>
      </div>
      <p v-if="error" class="problem">{{ error }}</p>
      <p v-if="refreshFailed" class="empty">
        趋势读取失败 <button class="text-action" @click="refreshFailed = false">重试</button>
      </p>
      <Trend
        v-else
        :history="data.rows.map((r) => r.history)"
        :start="range.start"
        :end="range.end"
      />
      <p class="caption">
        按每日各库最后一次评分汇总，缺失日期留空。观察期间仅影响趋势与治理贡献。
      </p>
    </section>
    <div class="split">
      <section v-for="(name, k) in ['最健康', '需关注']" :key="name" class="box stack">
        <div class="fields">
          <h2>{{ name }}</h2>
          <button class="text-action push" @click="open(name)">查看全部排行</button>
        </div>
        <div v-for="(r, i) in top[k]" :key="r.id" class="fields">
          <span class="pill">{{ i + 1 }}</span><span v-if="r.sample">{{ r.name }}</span
          ><RouterLink v-else :to="url(r.id)">{{ r.name }}</RouterLink
          ><span class="caption push">{{ r.grade }}</span
          ><strong>{{ display(r.score) }}</strong>
        </div>
        <p v-if="!top[k].length" class="empty">暂无已评分知识库</p>
      </section>
    </div>
    <div class="split">
      <section class="box stack">
        <h2>问题分布</h2>
        <button
          class="fields"
          v-for="t in data.types"
          :key="t.type"
          @click="open('待处理问题', undefined, t.type)"
        >
          {{ t.type }}
          <span class="track" style="flex: 1"
            ><i :style="{ width: percent(t.count, data.issues.length) }" /></span
          >{{ t.count }}
        </button>
        <p v-if="!data.types.length" class="empty">暂无待处理问题</p>
      </section>
      <section class="box stack">
        <div class="fields">
          <h2>治理贡献</h2>
          <button class="text-action push" @click="open('治理贡献')">完整贡献榜</button>
        </div>
        <p v-for="[r, n] in data.people.slice(0, 5)" :key="r" class="fields">
          {{ roles[r] }}<strong class="push">{{ n }} 次处置</strong>
        </p>
        <p v-if="!data.people.length" class="empty">此期间暂无可归属的完成处置</p>
      </section>
    </div>
    <SurfaceLayer
      v-if="drawer"
      mode="drawer"
      :title="drawer + '排行' + (type ? ' · ' + type : '')"
      :width="contribution ? 896 : 1024"
      @close="router.replace({ query: common })"
    >
      <div class="gov stack">
        <template v-if="contribution"
          ><p>{{ range.start }} — {{ range.end }}</p>
          <p
            v-for="[r, n] in data.people.slice((page - 1) * 10, page * 10)"
            :key="r"
            class="fields"
          >
            {{ roles[r] }}<strong class="push">{{ n }} 次处置</strong>
          </p>
          <p v-if="!total" class="empty">此期间暂无可归属的完成处置</p>
        </template>
        <template v-else>
          <form class="fields filters" @submit.prevent="filter">
            <input class="field" v-model="search" placeholder="知识库名称或编码" />
            <select class="field" aria-label="评分状态" v-model="status" @change="level = ''">
              <option>全部</option>
              <option>已评分</option>
              <option>未评分</option>
            </select>
            <select class="field" aria-label="等级" v-model="level" :disabled="status === '未评分'">
              <option value="">全部等级</option>
              <option v-for="g in grades.slice(0, 5)" :key="g">{{ g }}</option>
            </select>
            <select class="field" aria-label="排序" v-model="order">
              <option>降序</option>
              <option>升序</option>
            </select>
            <button class="action solid">查询</button
            ><button class="action" type="button" @click="reset">重置</button>
          </form>
          <div class="grid-scroll">
            <table>
              <thead>
                <tr>
                  <th>知识库</th>
                  <th>健康评分</th>
                  <th>等级</th>
                  <th>文档数</th>
                  <th>待处理数</th>
                  <th>评分计算时间</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="r in ranking.slice((page - 1) * 10, page * 10)" :key="r.id">
                  <td>
                    <span v-if="r.sample">{{ r.name }}</span><RouterLink
                      v-else
                      class="text-action"
                      :to="url(r.id)"
                      >{{ r.name }}</RouterLink
                    >
                  </td>
                  <td>{{ display(r.score) }} {{ r.dirty || r.pending ? '· 待更新' : '' }}</td>
                  <td>{{ r.grade }}</td>
                  <td>{{ r.docs }}</td>
                  <td>
                    <span v-if="r.sample">{{ r.count }}</span><RouterLink
                      v-else
                      class="text-action"
                      :to="url(r.id, true)"
                      >{{ r.count }}</RouterLink
                    >
                  </td>
                  <td>{{ r.current.at.replace('T', ' ') || '—' }}</td>
                </tr>
              </tbody>
            </table>
            <p class="empty" v-if="!total">暂无数据</p>
          </div>
        </template>
        <Pager
          :size="10"
          :total="total"
          :page="page"
          @change="router.replace({ query: { ...applied, page: String($event) } })"
        />
      </div>
    </SurfaceLayer>
  </div>
</template>
<style scoped>
.dashboard {
  max-width: 1232px;
  width: calc(100% - 64px);
  margin: 0 auto;
  padding: clamp(48px, 11.7vh, 92px) 0 52px;
  gap: 20px;
}
.overview {
  display: grid;
  grid-template-columns: 0.9fr 1.1fr;
  gap: 16px;
}
.stat:hover {
  border-color: #a8bbed;
  box-shadow: 0 4px 14px #3f5ea10c;
}
.stat .metric {
  display: block;
  margin: 10px 0 4px;
}
.symbol {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 9px;
  color: #335bd5;
  background: #eef3ff;
}
.stat:nth-child(2) .symbol {
  color: #7656d4;
  background: #f0ecfc;
}
.stat:nth-child(3) .symbol {
  color: #13866d;
  background: #e4f9f2;
}
.stat:last-child .symbol {
  color: #ce701b;
  background: #fff4e1;
}
.distribution {
  display: flex;
  align-items: center;
  gap: 7%;
  flex: 1;
}
.wheel {
  width: 37%;
  max-width: 172px;
  aspect-ratio: 1;
  border-radius: 50%;
  display: grid;
  place-items: center;
}
.wheel div {
  width: 77%;
  height: 77%;
  display: grid;
  place-content: center;
  background: white;
  border-radius: 50%;
  text-align: center;
}
.legend,
.dimensions {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 21px;
  flex: 1;
}
.legend button {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 13px;
}
.legend i {
  width: 8px;
  height: 8px;
  border-radius: 100%;
}
.legend b {
  margin-left: auto;
}
summary {
  list-style: none;
  cursor: pointer;
}
summary .track {
  margin: 11px 0 7px;
}
summary:hover,
.legend button:hover {
  color: var(--blue);
}
@media (max-width: 1240px) {
  .overview {
    grid-template-columns: 1fr 1fr;
  }
  .legend {
    gap: 14px;
  }
  .distribution {
    gap: 4%;
  }
}
@media (max-width: 1040px) {
  .overview {
    grid-template-columns: 1fr;
  }
}
</style>
