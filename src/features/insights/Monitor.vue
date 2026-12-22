<script setup lang="ts">
import { computed, ref, watch, reactive } from 'vue'
import { useRoute } from 'vue-router'
import { Timer, TriangleAlert, Boxes, Waypoints, ListFilter, RefreshCw } from 'lucide-vue-next'
import {
  types,
  behaviors,
  states,
  modelGroups,
  modelReport,
  details,
  totals,
  detailSheet,
  type Entry,
  type Usage,
  type Filters,
} from '../../domain/consumption'
import { period } from '../../domain/assets'
import { readUsage } from '../../application/service'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
import Pager from '../governance/Pager.vue'
import { useReport } from './useReport'
import Export from './Export.vue'
import Calls from './Calls.vue'
const { data, group, change, load, last, busy, failure, readFresh } = useReport(
  readUsage,
  modelGroups,
)
const route = useRoute()
const category = ref('全部'),
  label = ref('近 7 天'),
  start = ref(''),
  end = ref(''),
  from = ref(''),
  to = ref(''),
  error = ref('')
const code = ref(''),
  appliedCode = ref(''),
  ascending = ref(false),
  byCode = ref(false)
const clear = (): Filters => ({ name: '', behavior: '', status: '', message: '' })
const applied = ref({
  ...clear(),
  message: typeof route.query.message === 'string' ? route.query.message : '',
})
const draft = ref({ ...applied.value }),
  advanced = ref(false)
const summary = reactive({ page: 1, failed: false, fail: false }),
  detail = reactive({ page: 1, failed: false, fail: false })
const dialog = ref<{ label: string; rows: Entry[] }>()
function resetPages() {
  summary.page = detail.page = 1
  summary.failed = detail.failed = false
  dialog.value = undefined
}
function select(e: Event) {
  const v = (e.target as HTMLSelectElement).value
  resetPages()
  label.value = '近 7 天'
  category.value = '全部'
  code.value = appliedCode.value = ''
  applied.value = clear()
  draft.value = clear()
  advanced.value = false
  change(v)
}
function interval(value: string) {
  const range = period(value, data.value!.now)
  start.value = from.value = range.from
  end.value = to.value = range.to
  error.value = ''
  label.value = value
  resetPages()
}
watch(data, (d, old) => {
  dialog.value = undefined
  if (d && !old) interval('近 7 天')
})
function search() {
  if (!start.value || !end.value || start.value > end.value) {
    error.value = '请选择日期，开始日期不能晚于结束日期'
    return
  }
  from.value = start.value
  to.value = end.value
  label.value = '自定义'
  error.value = ''
  resetPages()
}
const report = computed(() => modelReport(data.value!, from.value, to.value, category.value))
const stats = computed(() => report.value.stats)
const cards = computed(() => {
  const d = stats.value
  return [
    [
      '消耗 Token',
      d.tokens,
      Boxes,
      d.known === d.calls ? '已上报总量' : '部分缺失 · 已上报 ' + d.known + ' / ' + d.calls,
    ],
    ['API 调用次数', d.calls, Waypoints, '含失败及在途请求'],
    ['平均耗时', d.ms, Timer, '毫秒 · 有效样本 ' + d.samples + ' 条'],
    ['失败次数', d.failed, TriangleAlert, '失败及超时'],
  ] as const
})
const colors = ['#426ce6', '#25b5a1', '#f5af45', '#8c78da', '#5995bd', '#e88396']
const parts = computed(() => report.value.distribution)
const sum = computed(() => parts.value.reduce((n, x) => n + x.tokens, 0))
const ring = computed(() => {
  let pos = 0
  return sum.value
    ? 'conic-gradient(' +
        parts.value
          .map((x, i) => {
            const start = pos
            pos += (100 * x.tokens) / sum.value
            return colors[i % colors.length] + ' ' + start + '% ' + pos + '%'
          })
          .join(',') +
        ')'
    : '#e8edf6'
})
const top = computed(() => report.value.apps)
const models = computed(() => {
  if (!data.value) return []
  const list = report.value.models.filter((m) =>
    m.id.toLowerCase().includes(appliedCode.value.toLowerCase()),
  )
  return byCode.value ? list.sort((a, b) => a.id.localeCompare(b.id)) : list
})
const list = computed(() =>
  data.value ? details(report.value.rows, applied.value, ascending.value) : [],
)
const subset = computed(() => totals(list.value))
const paginate = <T,>(rows: T[], page: number) => rows.slice((page - 1) * 10, page * 10)
watch(
  models,
  (rows) => (summary.page = Math.max(1, Math.min(summary.page, Math.ceil(rows.length / 10)))),
)
watch(
  list,
  (rows) => (detail.page = Math.max(1, Math.min(detail.page, Math.ceil(rows.length / 10)))),
)
function submit(model: boolean) {
  const state = model ? summary : detail
  if (state.fail) {
    state.fail = false
    state.failed = true
    return
  }
  state.failed = false
  state.page = 1
  if (model) appliedCode.value = code.value.trim()
  else {
    applied.value = {
      ...draft.value,
      name: draft.value.name.trim(),
      message: draft.value.message.trim(),
    }
    advanced.value = false
  }
}
function toggle() {
  draft.value = { ...applied.value, name: draft.value.name }
  advanced.value = !advanced.value
}
function reset(model: boolean) {
  if (model) code.value = ''
  else draft.value = clear()
  submit(model)
}
function sort(model: boolean) {
  if (model) {
    byCode.value = !byCode.value
    summary.page = 1
  } else {
    ascending.value = !ascending.value
    detail.page = 1
  }
}
const badge = computed(
  () =>
    [applied.value.message, applied.value.status, applied.value.behavior].filter(Boolean).length,
)
function signature(d: Usage) {
  const rows = details(
    modelReport(d, from.value, to.value, '全部').rows,
    applied.value,
    ascending.value,
  )
  return JSON.stringify([
    group.value,
    d.amount,
    d.auth,
    d.scope,
    from.value,
    to.value,
    applied.value,
    ascending.value,
    rows,
  ])
}
</script>
<template>
  <section class="gov ops insights stack">
    <header class="fields filters">
      <h1>模型消费分析</h1>
      <span class="caption" v-if="last">最近统计 {{ last }} · 北京时间</span>
      <span v-if="group !== '本地记录'" class="push caption">独立样例 · 2026-12-15</span
      ><span v-else class="push caption">本地未连接外部模型</span>
      <select class="field" :value="group" @change="select" aria-label="数据范围">
        <option v-for="v in modelGroups" :key="v">{{ v }}</option>
      </select>
      <button class="action" :disabled="busy" @click="load(true)">
        <RefreshCw :size="15" />刷新统计
      </button>
    </header>
    <div class="hint" v-if="failure" role="alert">
      {{ failure }}<button class="text-action" @click="load()">重试</button>
    </div>
    <template v-if="data">
      <form class="box fields filters controls" @submit.prevent="search">
        <div class="segment">
          <button
            type="button"
            v-for="t in ['今日', '本周', '本月', '近 7 天', '近 30 天']"
            :key="t"
            :aria-pressed="label === t"
            @click="interval(t)"
          >
            {{ t }}
          </button>
        </div>
        <span class="caption push">请求时间</span>
        <input aria-label="开始日期" type="date" class="field" v-model="start" />至<input
          aria-label="结束日期"
          type="date"
          class="field"
          v-model="end"
        /><button class="action solid">查询</button>
      </form>
      <p v-if="error" role="alert" class="problem">{{ error }}</p>
      <div class="cards op-cards">
        <div class="box" v-for="[title, value, icon, hint] in cards" :key="title">
          <component :is="icon" :size="36" />
          <p>{{ title }}</p>
          <div class="metric">{{ value }}</div>
          <span class="caption">{{ hint }}</span>
        </div>
      </div>
      <div class="split">
        <section class="box stack">
          <div class="fields">
            <h2>模型消费分布</h2>
            <div class="segment push">
              <button
                v-for="t in ['全部', ...types]"
                :key="t"
                :aria-pressed="category === t"
                @click="category = t"
              >
                {{ t }}
              </button>
            </div>
          </div>
          <div class="distribution" v-if="parts.length">
            <div class="donut" :style="{ background: ring }">
              <div>
                <b>{{ sum }}</b><span class="caption">Token</span>
              </div>
            </div>
            <div class="stack legends">
              <button
                class="legend"
                v-for="(x, i) in parts"
                :key="x.id"
                @click="dialog = { label: x.id, rows: x.items }"
              >
                <i :style="{ background: colors[i % colors.length] }" /><span
                  >{{ x.id }}{{ category !== '全部' ? ' · ' + x.items[0].name : '' }}</span
                ><strong>{{ x.share }}</strong>
                <small class="caption"
                  >{{ x.tokens }} Token · {{ x.calls }} 次{{
                    x.known !== x.calls ? ' · 部分缺失' : ''
                  }}</small
                >
              </button>
            </div>
          </div>
          <p class="empty" v-else>当前类别暂无调用</p>
        </section>
        <section class="box stack">
          <div class="fields">
            <h2>高消耗应用 TOP 5</h2>
            <span class="caption push">按 Token 排序</span>
          </div>
          <div class="stack bars" v-if="top.length">
            <button
              class="bar"
              v-for="(x, i) in top"
              :key="x.id"
              @click="dialog = { label: report.names.get(x.id)!, rows: x.items }"
            >
              <span class="index">{{ i + 1 }}</span><span>{{ report.names.get(x.id) }}</span
              ><strong>{{ x.tokens }} Token</strong
              ><span class="track"
                ><i :style="{ width: (100 * x.tokens) / (top[0].tokens || 1) + '%' }" /></span
              ><span class="caption">{{ x.calls }} 次调用</span>
            </button>
          </div>
          <p v-else class="empty">暂无可归属应用</p>
          <button
            v-if="report.unassigned"
            class="text-action sep"
            @click="dialog = { label: '未归属应用', rows: report.unassigned.items }"
          >
            未归属应用 · {{ report.unassigned.tokens }} Token · {{ report.unassigned.calls }} 次调用
          </button>
        </section>
      </div>
      <section class="box stack" aria-label="模型调用统计">
        <form class="fields filters" @submit.prevent="submit(true)">
          <h2>模型调用统计</h2>
          <input
            class="field push search"
            type="search"
            v-model="code"
            placeholder="搜索模型 Code"
          /><button class="action solid">查询</button
          ><button class="action" type="button" @click="reset(true)">重置</button>
        </form>
        <div v-if="summary.failed" class="hint" role="alert">
          统计表读取失败<button class="text-action" @click="submit(true)">重试统计表</button>
        </div>
        <template v-else>
          <div class="grid-scroll">
            <table>
              <thead>
                <tr>
                  <th>
                    <button class="text-action" @click="sort(true)">
                      模型 Code {{ byCode ? '↑' : '' }}
                    </button>
                  </th>
                  <th>模型名称</th>
                  <th>模型类别</th>
                  <th>调用次数</th>
                  <th>失败次数</th>
                  <th>Token</th>
                  <th>平均耗时（ms）</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="m in paginate(models, summary.page)" :key="m.id">
                  <td>
                    <button class="text-action" @click="dialog = { label: m.id, rows: m.items }">
                      {{ m.id }}
                    </button>
                  </td>
                  <td>{{ m.items[0].name }}</td>
                  <td>{{ m.items[0].type }}</td>
                  <td>{{ m.calls }}</td>
                  <td>{{ m.failed }}</td>
                  <td>{{ m.tokens }}{{ m.known !== m.calls ? '（部分缺失）' : '' }}</td>
                  <td>{{ m.ms }}</td>
                </tr>
              </tbody>
            </table>
            <p class="empty" v-if="!models.length">暂无匹配模型</p>
          </div>
          <Pager
            :total="models.length"
            :size="10"
            :page="summary.page"
            @change="summary.page = $event"
          />
        </template>
      </section>
      <section class="box stack" aria-label="调用明细">
        <form class="stack" @submit.prevent="submit(false)">
          <div class="fields filters">
            <h2>调用明细</h2>
            <input
              class="field push search"
              type="search"
              v-model="draft.name"
              placeholder="搜索模型名称"
            />
            <button class="action" type="button" @click="toggle">
              <ListFilter :size="15" />高级搜索{{ badge ? ' (' + badge + ')' : '' }}
            </button>
            <button class="action solid">查询</button
            ><button class="action" type="button" @click="reset(false)">重置</button>
            <Export
              v-if="!detail.failed"
              name="调用明细"
              :range="
                [group, from + ' 至 ' + to, ...Object.values(applied)].filter(Boolean).join(' · ')
              "
              :criteria="JSON.stringify({ group, from, to, applied, ascending })"
              :sheet="detailSheet(list, data.amount)"
              :apps="
                list.flatMap((c) =>
                  c.app && data?.auth.some(([id]) => id === c.app) ? [c.app] : [],
                )
              "
              :signature="signature(data)"
              :verify="async () => signature(await readFresh())"
            />
          </div>
          <div class="fields filters" v-if="advanced">
            <input
              class="field search"
              type="search"
              aria-label="消息 ID"
              v-model="draft.message"
              placeholder="消息 ID"
            />
            <select class="field" aria-label="行为" v-model="draft.behavior">
              <option value="">全部行为</option>
              <option v-for="v in behaviors" :key="v">{{ v }}</option>
            </select>
            <select class="field" aria-label="状态" v-model="draft.status">
              <option value="">全部状态</option>
              <option v-for="v in states" :key="v">{{ v }}</option>
            </select>
            <button type="button" class="text-action" @click="toggle">取消</button>
          </div>
        </form>
        <div v-if="detail.failed" class="hint" role="alert">
          明细表读取失败<button class="text-action" @click="submit(false)">重试明细表</button>
        </div>
        <template v-else>
          <div class="fields caption">
            <span class="pill" v-for="v in Object.values(applied).filter(Boolean)" :key="v">{{
              v
            }}</span>{{ new Set(list.map((c) => c.message)).size }} 个消息 ·
            {{ list.length }} 次调用
            <span v-if="data.amount"
              >合计 {{ subset.amount }} 元{{
                subset.moneyCount !== list.length ? '（部分缺失）' : ''
              }}</span
            >
          </div>
          <Calls
            :rows="paginate(list, detail.page)"
            :amount="data.amount"
            :sortable="true"
            :ascending
            @sort="sort(false)"
            @open="(c) => (dialog = { label: c.id, rows: [c] })"
          />
          <Pager
            :total="list.length"
            :size="10"
            :page="detail.page"
            @change="detail.page = $event"
          />
        </template>
      </section>
      <div class="fields caption">
        <label><input type="checkbox" v-model="summary.fail" /> 模拟下次统计表查询失败</label
        ><label><input type="checkbox" v-model="detail.fail" /> 模拟下次明细表查询失败</label>
      </div>
      <SurfaceLayer
        v-if="dialog"
        mode="drawer"
        :width="940"
        :title="dialog.label + ' · 调用明细'"
        @close="dialog = undefined"
      >
        <div class="gov stack">
          <p>{{ from }} 至 {{ to }} · 共 {{ dialog.rows.length }} 次调用</p>
          <Calls :rows="dialog.rows" :amount="data.amount" />
          <p class="caption" v-if="dialog.rows.some((x) => x.id === 'C5')">
            C5 · 知识库 A 的 X v2 更新样例 · 未归属应用
          </p>
        </div></SurfaceLayer
      >
    </template>
    <p v-else-if="busy" class="box empty">正在读取调用记录…</p>
  </section>
</template>
<style scoped>
.distribution {
  display: flex;
  gap: 9%;
  align-items: center;
  justify-content: center;
  padding: 8px 14px;
  flex-wrap: wrap;
}
.donut {
  height: 164px;
  width: 164px;
  display: grid;
  place-items: center;
  border-radius: 50%;
}
.donut div {
  border-radius: 50%;
  background: white;
  width: 120px;
  height: 120px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
}
.donut b {
  font-size: 25px;
}
.legends {
  min-width: 165px;
  flex: 1;
  max-height: 190px;
  overflow: auto;
  gap: 14px;
}
.legend {
  display: grid;
  grid-template-columns: 12px 1fr auto;
  gap: 4px 10px;
  align-items: center;
  text-align: left;
}
.legend i {
  width: 10px;
  height: 10px;
  border-radius: 3px;
}
.legend small {
  grid-column: 2/4;
}
.bars {
  margin-top: 14px;
}
.bar {
  display: grid;
  grid-template-columns: 28px 1fr auto;
  align-items: center;
  gap: 6px 12px;
  text-align: left;
}
.bar .index {
  grid-row: span 2;
}
.bar .caption {
  text-align: right;
}
.bar strong,
.legend strong {
  color: var(--blue);
}
.legend:hover,
.bar:hover {
  color: var(--blue);
}
</style>
