<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Activity, Files, LibraryBig, Quote, RefreshCw } from 'lucide-vue-next'
import { assetGroups, staff, growth, type Assets } from '../../domain/assets'
import { days, date } from '../../domain/operations'
import { roles } from '../../domain/model'
import { readAssets } from '../../application/service'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
import { useReport } from './useReport'
import Trend from './Trend.vue'
import Export from './Export.vue'
const { data, group, load, change, busy, failure, fail, last, readFresh, ctx, key } = useReport(
  readAssets,
  assetGroups,
)
const groups = ctx.role === 'a' ? assetGroups : assetGroups.slice(0, 1)
const saved = JSON.parse(sessionStorage.getItem(key) ?? '{}')
if (groups.includes(saved.group) && saved.group !== group.value) change(saved.group)
const kind = ref<string>(saved.kind ?? '创建'),
  period = ref<string>(saved.period ?? '全年'),
  org = ref<string>(saved.org ?? '')
const from = ref<string>(saved.from ?? ''),
  to = ref<string>(saved.to ?? ''),
  start = ref(from.value),
  end = ref(to.value)
const error = ref(''),
  preview = ref('')
watch(
  data,
  (d) => {
    if (!d || from.value) return
    const range = days(d.now, 30)
    start.value = from.value = range.from
    end.value = to.value = range.to
  },
  { immediate: true },
)
watch([group, kind, period, org, from, to], () =>
  sessionStorage.setItem(
    key,
    JSON.stringify({
      group: group.value,
      kind: kind.value,
      period: period.value,
      org: org.value,
      from: from.value,
      to: to.value,
    }),
  ),
)
function select(e: Event) {
  from.value = to.value = error.value = ''
  org.value = ''
  change((e.target as HTMLSelectElement).value)
}
const cards = computed(() => {
  const d = data.value!
  return [
    ['知识库总数', d.stock[0], LibraryBig, '含空库'],
    ['文档总数', d.stock[1], Files, '按文档去重'],
    ['活跃文档', d.active, Activity, '近 30 天'],
    ['知识引用率', d.rate, Quote, d.cited + ' / ' + d.live + ' 篇生效文档'],
  ] as const
})
function query() {
  if (
    !start.value ||
    !end.value ||
    start.value > end.value ||
    end.value > date(data.value!.now) ||
    Date.parse(end.value) - Date.parse(start.value) >= 366 * 86400000
  ) {
    error.value = '请选择不晚于统计日的有效日期，开始日期不能晚于结束日期，最多 366 天'
    return
  }
  error.value = ''
  from.value = start.value
  to.value = end.value
}
const employees = (d: Assets) => staff(d, kind.value, period.value, org.value)
const result = computed(() => employees(data.value!))
const trend = computed(() => result.value.trend.map((x) => ({ key: x.key, values: [x.value] })))
const points = computed(() =>
  growth(data.value!, from.value, to.value).map((r) => ({
    ...r,
    tip: r.counts[0]
      ? r.counts
          .map(
            (v, i) =>
              (i ? '文档' : '知识库') +
              ' 期初 ' +
              v!.start +
              '，新增 ' +
              v!.added +
              '，恢复 ' +
              v!.restored +
              '，移出 ' +
              v!.lost +
              '，期末 ' +
              v!.end +
              '，净变化 ' +
              v!.net,
          )
          .join('　')
      : '暂无完整历史，缺失时段以 — 显示',
  })),
)
const sheet = (d: Assets) => [
  ['匿名编号', '机构', '次数', '涉及文档数', '首次行为时间', '最后行为时间'],
  ...employees(d).people.map((x) => [
    'EMP-' + String(Object.keys(roles).indexOf(x.actor) + 1).padStart(3, '0'),
    x.org,
    String(x.count),
    String(x.documents),
    x.first.replace('T', ' '),
    x.last.replace('T', ' '),
  ]),
]
const signature = (d: Assets) =>
  JSON.stringify([ctx.role, d.scope, group.value, kind.value, period.value, org.value, sheet(d)])
</script>
<template>
  <section class="ops gov insights stack">
    <header class="fields filters">
      <h1>知识资产分析</h1>
      <span v-if="last" class="caption">最近统计 {{ last }} · 北京时间</span>
      <span class="push caption" v-if="group !== '本地记录'">独立样例 · 2026-12-15</span>
      <select class="field" aria-label="数据范围" :value="group" @change="select">
        <option v-for="v in groups" :key="v">{{ v }}</option>
      </select>
      <button class="action" :disabled="busy" @click="load(true)">
        <RefreshCw :size="15" />{{ busy ? '刷新中' : '刷新统计' }}
      </button>
    </header>
    <div class="hint" v-if="failure" role="alert">
      {{ failure }}<button class="text-action" @click="load(true)">重试</button>
    </div>
    <template v-if="data">
      <div class="cards op-cards">
        <div class="box" v-for="([title, value, icon, hint], i) in cards" :key="title">
          <component :is="icon" :size="36" />
          <p>{{ title }}</p>
          <div class="metric">{{ value }}</div>
          <span class="caption">{{ hint }}</span>
          <p v-if="data.comparisons" class="caption">
            较上月末
            {{
              data.comparisons[i] === null
                ? '—'
                : (data.comparisons[i]! > 0 ? '+' : '') +
                  String(data.comparisons[i]) +
                  (i === 3 ? ' 个百分点' : '')
            }}
          </p>
        </div>
      </div>
      <div class="fields caption">
        {{ data.comparisons ? '上月末对照 · 同一授权范围' : '上月末对照 · 暂无可比历史'
        }}<span class="push">热门榜按近 30 天成功访问次数排序 · 前 10 名</span>
      </div>
      <div class="split">
        <section class="box stack">
          <h2>热门知识库</h2>
          <div class="grid-scroll panel">
            <table>
              <thead>
                <tr>
                  <th>排名</th>
                  <th>库名称</th>
                  <th>访问量</th>
                  <th>活跃文档</th>
                  <th>创建者</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(l, i) in data.libs" :key="l.id">
                  <td>
                    <span class="index">{{ i + 1 }}</span>
                  </td>
                  <td>
                    <RouterLink class="text-action" v-if="l.path" :to="l.path">{{
                      l.name
                    }}</RouterLink><span v-else>{{ l.name }}</span>
                  </td>
                  <td>{{ l.views }}</td>
                  <td>{{ l.active }}</td>
                  <td>{{ l.owner }}</td>
                </tr>
              </tbody>
            </table>
            <p v-if="!data.libs.length" class="empty">暂无可见知识库</p>
          </div>
        </section>
        <section class="box stack">
          <h2>热门文档</h2>
          <div class="grid-scroll panel">
            <table>
              <thead>
                <tr>
                  <th>文档名称</th>
                  <th>所属库</th>
                  <th>浏览</th>
                  <th>点赞</th>
                  <th>收藏</th>
                  <th>关注</th>
                  <th>引用</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="d in data.docs" :key="d.lib + '/' + d.id">
                  <td>
                    <RouterLink v-if="d.path" class="text-action" :to="d.path">{{
                      d.name
                    }}</RouterLink><button v-else class="text-action" @click="preview = d.name">
                      {{ d.name }}
                    </button>
                  </td>
                  <td>{{ d.library }}</td>
                  <td>{{ d.views }}</td>
                  <td>{{ d.likes }}</td>
                  <td>{{ d.stars }}</td>
                  <td>{{ d.watching }}</td>
                  <td>{{ d.count }}</td>
                </tr>
              </tbody>
            </table>
            <p class="empty" v-if="!data.docs.length">暂无生效文档</p>
          </div>
        </section>
      </div>
      <div class="box stack">
        <div class="fields filters">
          <h2>员工知识消费</h2>
          <div class="segment">
            <button
              v-for="v in ['创建', '查看']"
              :key="v"
              :aria-pressed="kind === v"
              @click="kind = v"
            >
              {{ v }}人数
            </button>
          </div>
          <select class="field" v-model="org" aria-label="机构">
            <option value="">全部机构</option>
            <option v-for="o in new Set(data.events.map((e) => e.org))" :key="o">{{ o }}</option>
          </select>
          <div class="segment push">
            <button
              v-for="t in ['今日', '本周', '本月', '全年']"
              :key="t"
              :aria-pressed="period === t"
              @click="period = t"
            >
              {{ t }}
            </button>
          </div>
          <Export
            v-if="ctx.role === 'a'"
            name="人员明细"
            :range="
              [
                group,
                org || '全部机构',
                kind + '人数',
                result.range.from + ' 至 ' + result.range.to,
              ].join(' · ')
            "
            :criteria="
              JSON.stringify({ group, org, kind, period, range: result.range, order: '次数倒序' })
            "
            :sheet="sheet(data)"
            :resources="group === '本地记录' ? result.keys : ['A', 'B']"
            :signature="signature(data)"
            :verify="async () => signature(await readFresh())"
          />
        </div>
        <div class="trends sep">
          <div class="stack">
            <div class="fields">
              <b>员工{{ kind }}人数趋势</b
              ><span class="caption push"
                >{{ period }}去重 {{ result.people.length }} 人 · {{ result.total }} 次</span
              >
            </div>
            <Trend :rows="trend" :labels="[kind + '人数']" />
          </div>
          <div class="stack">
            <b>员工{{ kind }}文档数量排名</b>
            <div class="grid-scroll panel">
              <table>
                <thead>
                  <tr>
                    <th>排名</th>
                    <th>员工</th>
                    <th>机构</th>
                    <th>次数</th>
                    <th>涉及文档</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(x, i) in result.people" :key="x.actor">
                    <td>
                      <span class="index">{{ i + 1 }}</span>
                    </td>
                    <td>{{ roles[x.actor] }}</td>
                    <td>{{ x.org }}</td>
                    <td>{{ x.count }}</td>
                    <td>{{ x.documents }}</td>
                  </tr>
                </tbody>
              </table>
              <p v-if="!result.people.length" class="empty">当前周期暂无{{ kind }}记录</p>
            </div>
          </div>
        </div>
      </div>
      <section class="box stack">
        <form class="fields filters" @submit.prevent="query">
          <h2>知识资产增长趋势</h2>
          <span class="push caption">日末存量</span>
          <input class="field" type="date" aria-label="增长开始日期" v-model="start" />至<input
            class="field"
            type="date"
            aria-label="增长结束日期"
            v-model="end"
          /><button class="action solid">查询</button>
        </form>
        <p v-if="error" role="alert" class="problem">{{ error }}</p>
        <Trend :rows="points" :labels="['知识库', '文档']" />
      </section>
    </template>
    <p v-else-if="busy" class="box empty">正在读取可见知识资产…</p>
    <label class="caption"><input type="checkbox" v-model="fail" /> 模拟本次刷新失败</label>
    <SurfaceLayer v-if="preview" :title="preview" @close="preview = ''"
      ><p>只读统计样例 · v1</p>
      <p>
        {{
          preview.endsWith('Y')
            ? '培训记录按部门归档。'
            : preview.endsWith('Z')
              ? '新员工入职后完成材料核验。'
              : '培训课程按月归档。'
        }}
      </p></SurfaceLayer
    >
  </section>
</template>
