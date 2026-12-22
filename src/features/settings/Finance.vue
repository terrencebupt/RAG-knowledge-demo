<script setup lang="ts">
import { computed, ref } from 'vue'
import { useSettings, listing } from './shared'
import { packageState, summary, uniqueBills, type Bill } from '../../domain/billing'
import { currency } from '../../domain/consumption'
import Pagination from '../admin/Pagination.vue'
const { office, can, manage, section } = useSettings()
const demo = ref('2026-12-16T12:00'),
  empty = ref(false),
  failed = ref(false),
  month = ref('2026-12'),
  replay = ref(false)
const data = computed(() =>
  uniqueBills(
    replay.value ? [...office.value.overview, ...office.value.overview] : office.value.overview,
  ).filter((x) => x.at.startsWith(month.value) && x.at <= '2026-12-16T12:00'),
)
function group(rows: Bill[], key: (b: Bill) => string) {
  const groups = new Map<string, Bill[]>()
  for (const b of rows) {
    const name = key(b)
    if (!groups.has(name)) groups.set(name, [])
    groups.get(name)!.push(b)
  }
  return Array.from(groups, ([name, items]) => ({ name, ...summary(items) })).sort((a, b) =>
    a.name.localeCompare(b.name),
  )
}
const panels = computed(() => [
  { name: '本月消费', ...summary(data.value) },
  {
    name: '昨日消费 · 12 月 15 日',
    ...summary(data.value.filter((v) => v.at.startsWith('2026-12-15'))),
  },
])
const groups = computed(() => [
  { name: '月度消费趋势', rows: group(data.value, (b) => b.at.slice(0, 10)) },
  { name: '模型分布', rows: group(data.value, (b) => b.model) },
])
const { page, size, visible, list, term, search } = listing(
  () =>
    uniqueBills(replay.value ? [...office.value.bills, ...office.value.bills] : office.value.bills),
  (x) => x.model,
)
const orders = [
  {
    id: 'DEMO-01',
    name: '模型体验包',
    price: '29.00',
    start: '2026-12-16T12:00',
    end: '2026-12-17T12:00',
  },
  {
    id: 'DEMO-02',
    name: '存储体验包',
    price: '10.00',
    start: '2026-12-16T12:00',
    end: '2026-12-15T12:00',
  },
]
</script>
<template>
  <div class="ad-empty" v-if="section === 'package' ? !office.orders : !office.finance">
    无金额查看权限 · 资料暂不可访问
  </div>
  <template v-else-if="section === 'package'">
    <div class="fields">
      演示时间<input
        class="field"
        type="datetime-local"
        v-model="demo"
        aria-label="演示时间"
      /><label><input type="checkbox" v-model="empty" /> 空数据</label>
    </div>
    <p class="hint">仅展示虚构订单，订单价格不计入模型费用。不提供购买、付款或续订。</p>
    <div class="ad-grid pane">
      <table>
        <thead>
          <tr>
            <th
              v-for="v in ['订单号', '类型', '价格（元）', '状态', '开始时间', '结束时间']"
              :key="v"
            >
              {{ v }}
            </th>
          </tr>
        </thead>
        <tbody v-if="!empty">
          <tr v-for="o in orders" :key="o.id">
            <td>{{ o.id }}</td>
            <td>{{ o.name }}</td>
            <td>{{ o.price }}</td>
            <td>{{ packageState(o.start, o.end, demo) }}</td>
            <td>{{ o.start }}</td>
            <td>{{ o.end }}</td>
          </tr>
        </tbody>
      </table>
      <div class="ad-empty" v-if="empty">暂无资源包</div>
    </div></template
  >
  <template v-else>
    <div class="fields">
      <span class="caption">虚构账单 · 上海时间 2026-12-16 12:00 · 按入账时间统计</span>
      <button class="text-action push" @click="replay = true">重放计费事件</button
      ><button
        v-if="section === 'fee' && can('修改')"
        class="action"
        :disabled="office.extra || !office.bills.some((b) => b.id === 'BILL-5')"
        @click="manage({ page: 'fee', action: '补录' })"
      >
        {{ office.extra ? '已补录' : 'J04 次日补录 0.02 元' }}
      </button>
    </div>
    <p v-if="replay" class="hint">已按事件编号去重，费用不重复累计。</p>
    <template v-if="section === 'overview'"
      ><div class="fields">
        <select class="field" v-model="month" aria-label="账单月" :disabled="failed">
          <option>2026-12</option>
          <option>2026-11</option></select
        ><button class="text-action" @click="failed = !failed">
          {{ failed ? '重试' : '模拟取数失败' }}</button
        ><span class="field-error" v-if="failed">读取失败，保留上次有效结果</span>
      </div>
      <div class="columns">
        <section class="form-panel stack" v-for="v in panels" :key="v.name">
          <h2>{{ v.name }}</h2>
          <div class="fields">
            <strong class="amount">¥ {{ v.amount }}</strong
            ><span class="caption">{{ v.tokens }} Token</span>
          </div>
        </section>
      </div>
      <div class="columns">
        <section class="tile stack" v-for="g in groups" :key="g.name">
          <h2>{{ g.name }}</h2>
          <div class="stack" v-for="x in g.rows" :key="x.name">
            <div class="fields">
              {{ x.name }} <span class="push">{{ x.tokens }} Token　¥ {{ x.amount }}</span>
            </div>
            <progress :max="Number(panels[0].amount)" :value="Number(x.amount)" />
          </div>
          <p v-if="!g.rows.length" class="ad-empty">本月暂无账单</p>
        </section>
      </div></template
    >
    <template v-else
      ><div class="fields">
        <input
          placeholder="调用模型名称"
          class="field"
          v-model="term"
          @keydown.enter="search()"
        /><button class="action solid" @click="search()">查询</button
        ><button class="action" @click="search(true)">重置</button
        ><b class="push">合计 {{ summary(list).amount }} 元</b>
      </div>
      <div class="ad-grid pane">
        <table>
          <thead>
            <tr>
              <th
                v-for="v in [
                  '消息 ID',
                  '计费时间',
                  '调用模型',
                  '总 Token',
                  '总费用（元）',
                  '事件',
                  '关联调用',
                ]"
                :key="v"
              >
                {{ v }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="x in visible" :key="x.id">
              <td>{{ x.message }}</td>
              <td>{{ x.at.replace('T', ' ') }}</td>
              <td>{{ x.model }}</td>
              <td>{{ x.tokens ?? '未提供' }}</td>
              <td>{{ currency(x.cents) }}</td>
              <td>{{ x.id }}</td>
              <td>{{ x.call ?? '暂无关联记录' }}</td>
            </tr>
          </tbody>
        </table>
        <div class="ad-empty" v-if="!list.length">暂无匹配记录</div>
      </div>
      <Pagination v-model="page" v-model:size="size" :count="list.length" />
      <p class="hint">请求时间与入账时间可能跨日。失败且未计费的调用不产生账单。</p></template
    >
  </template>
</template>
<style scoped>
.amount {
  color: var(--accent);
  font-size: 32px;
  font-variant-numeric: tabular-nums;
}
.tile progress {
  width: 100%;
  height: 10px;
  accent-color: var(--accent);
}
</style>
