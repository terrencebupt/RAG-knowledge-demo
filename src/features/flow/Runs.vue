<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ArrowLeft, Activity, CircleCheck, CircleX } from 'lucide-vue-next'
import { week } from '../../domain/pipeline'
import { allows } from '../../domain/flowAccess'
import { filtered, releaseOf, runLabel, duration, running } from '../../domain/execution'
import { useStudio } from './studio'
import Pager from '../knowledge/Pager.vue'
import RunDetail from './RunDetail.vue'
const route = useRoute(),
  { studio, s } = useStudio()
function defaults(flow = '') {
  const { start, last } = week([])
  return { from: flow ? '' : start, to: flow ? '' : last, term: '', state: '全部结果', flow }
}
const criteria = ref(defaults(String(route.query.flow ?? ''))),
  query = ref({ ...criteria.value }),
  page = ref(1),
  id = ref(''),
  error = ref('')
const failed = ref(false)
function retryQuery() {
  failed.value = false
  submit()
}
const flows = computed(() => studio.value.flows.filter((f) => allows(f, s.role, 'logs')))
const rows = computed(() => filtered(studio.value, query.value))
const selected = computed(() => studio.value.jobs.find((j) => j.id === id.value))
const metrics = computed(() => [
  { label: '累计运行', value: rows.value.length, icon: Activity, tone: 'pending' },
  {
    label: '运行成功',
    value: rows.value.filter((j) => j.state === '运行成功').length,
    icon: CircleCheck,
    tone: 'on',
  },
  {
    label: '运行失败',
    value: rows.value.filter((j) => j.state === '运行失败').length,
    icon: CircleX,
    tone: 'bad',
  },
])
function submit() {
  if (failed.value) return
  const { from, to } = criteria.value
  if (from && to && from > to) {
    error.value = '结束日期不能早于开始日期'
    return
  }
  error.value = ''
  page.value = 1
  query.value = { ...criteria.value }
}
function reset() {
  failed.value = false
  criteria.value = defaults()
  submit()
}
watch(
  () => route.query.job,
  (v) => {
    if (!v) return
    id.value = String(v)
    const job = selected.value
    if (job) {
      criteria.value = defaults(job.flow)
      submit()
      page.value = Math.floor(rows.value.indexOf(job) / 20) + 1
    } else error.value = '该运行已不可访问'
  },
  { immediate: true },
)
</script>
<template>
  <div class="pipeline">
    <div class="panel-page stack">
      <div class="line">
        <RouterLink to="/flow" class="icon-btn" aria-label="返回流程"><ArrowLeft /></RouterLink>
        <h1>运行日志</h1>
        <span class="badge">本地模拟</span
        ><small class="caption push">按创建时间统计 · 北京时间</small
        ><button v-if="s.role === 'a'" class="plain caption" @click="failed = true">
          模拟加载失败
        </button>
      </div>
      <div class="run-stats">
        <div v-for="m in metrics" :key="m.label" class="box line">
          <span class="badge" :class="m.tone"><component :is="m.icon" :size="20" /></span
          >{{ m.label }}<strong class="push">{{ m.value }}</strong>
        </div>
      </div>
      <form class="fields filters" @submit.prevent="submit">
        <label class="label"
          >开始日期<input type="date" class="field" v-model="criteria.from"
        /></label>
        <label class="label"
          >结束日期<input type="date" class="field" v-model="criteria.to"
        /></label>
        <label class="label"
          >流程名称<input class="field" placeholder="输入名称关键词" v-model="criteria.term"
        /></label>
        <label v-if="criteria.flow" class="label"
          >选择流程<select class="field" v-model="criteria.flow">
            <option value="">全部流程</option>
            <option v-for="f in flows" :value="f.id" :key="f.id">{{ f.draft.name }}</option>
          </select></label
        >
        <label class="label"
          >运行结果<select class="field" aria-label="运行结果" v-model="criteria.state">
            <option
              v-for="v in ['全部结果', '运行成功', '运行失败', '等待中', '运行中', '已取消']"
              :key="v"
            >
              {{ v }}
            </option>
          </select></label
        >
        <button class="action primary">查询</button
        ><button type="button" class="action" @click="reset">重置</button>
      </form>
      <div v-if="failed" class="soft line">
        日志加载失败，已保留上次查询条件。<button class="text-action" @click="retryQuery">
          重新加载
        </button>
      </div>
      <p v-if="error" class="danger">{{ error }}</p>
      <table>
        <thead>
          <tr>
            <th
              v-for="col in ['运行结果', '流程名称', '运行时间', '耗时', '版本', '操作']"
              :key="col"
            >
              {{ col }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="j in rows.slice((page - 1) * 20, page * 20)" :key="j.id">
            <td>
              <span
                class="badge"
                :class="{
                  on: j.state === '运行成功',
                  bad: j.state === '运行失败',
                  pending: !!j.exec && running(j),
                }"
                >{{ runLabel(j) }}</span
              >
            </td>
            <td>
              {{ releaseOf(studio, j)?.graph.name }}
              <small v-if="j.exec?.retryOf" class="badge">关联运行</small>
            </td>
            <td>{{ j.at.replace('T', ' ') }}</td>
            <td>
              {{
                duration(
                  j.exec?.started && j.exec.ended ? j.exec.ended - j.exec.started : undefined,
                )
              }}
            </td>
            <td>p{{ j.n }}</td>
            <td>
              <button class="text-action" @click="id = j.id">
                {{ !j.exec && j.key && j.state === '等待中' ? '交付样例' : '查看详情' }}
              </button>
            </td>
          </tr>
        </tbody>
      </table>
      <p v-if="!rows.length" class="caption soft">暂无符合条件的记录</p>
      <Pager v-model="page" :total="rows.length" :size="20" />
      <RunDetail
        v-if="selected"
        :key="selected.id"
        :job="selected"
        @view="id = $event"
        @close="id = ''"
      />
    </div>
  </div>
</template>
<style scoped>
.run-stats {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 14px;
}
.run-stats .badge {
  padding: 10px;
  border-radius: 12px;
}
.run-stats strong {
  font-size: 25px;
  font-variant-numeric: tabular-nums;
}
.filters {
  align-items: flex-end;
  flex-wrap: wrap;
  padding: 6px 0;
}
.filters label {
  flex: 1;
  min-width: 118px;
}
.filters input[type='date'] {
  min-width: 143px;
}
tbody tr:hover {
  background: #f8faff;
}
td:nth-child(2) {
  max-width: 240px;
}
</style>
