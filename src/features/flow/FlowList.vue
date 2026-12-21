<script setup lang="ts">
import { ref, computed, onBeforeUnmount, onMounted, nextTick } from 'vue'
import {
  Workflow,
  Activity,
  ListChecks,
  ChartNoAxesCombined,
  Settings2,
  Plus,
  Search,
  Layers,
  Play,
  FilePenLine,
  Pause,
  UserRound,
  ArrowUpRight,
  ChevronRight,
} from 'lucide-vue-next'
import { useRouter, useRoute } from 'vue-router'
import { tableHistory } from '../../app/pageHistory'
import { current, status, changed, titles, week, type Flow } from '../../domain/pipeline'
import { allows } from '../../domain/flowAccess'
import { useStudio, icons, person, runPath } from './studio'
import Pager from '../knowledge/Pager.vue'
import ConfirmBox from '../../ui/ConfirmBox.vue'
import Trigger from './Trigger.vue'
const route = useRoute()
const { s, studio, admin, act } = useStudio(),
  router = useRouter(),
  cache = tableHistory('flows'),
  old = cache.saved
const filters = ['全部', '运行中', '草稿', '已停用', '我创建的'],
  symbols = [Layers, Play, FilePenLine, Pause, UserRound]
const tab = ref(old?.sort ?? 0),
  page = ref(old?.page ?? 1)
const applied = ref({ term: old?.term ?? '', from: old?.from ?? '', to: old?.to ?? '' }),
  form = ref({ ...applied.value })
const error = ref(''),
  pending = ref<Flow>(),
  trigger = ref<string>(),
  focus = ref(old?.focus)
const selected = computed(() =>
  studio.value.flows.find((f) => f.id === trigger.value && allows(f, s.role, 'run')),
)
const flows = computed(() => studio.value.flows),
  stats = computed(() => week(studio.value.jobs))
const mock = ref(false)
function group(i: number) {
  return flows.value.filter(
    (f) => !i || (i === 4 ? (f.creator ?? f.owner) === s.role : status(f) === filters[i]),
  )
}
const logs = computed(() => flows.value.some((f) => allows(f, s.role, 'logs')))
const metrics = computed(() => [
  { title: '流程总数', value: flows.value.length, icon: Workflow, note: '含草稿与已停用流程' },
  { title: '运行中流程', value: group(1).length, icon: Activity, note: '已发布且启用' },
  {
    title: '近 7 日运行日志',
    value: logs.value ? stats.value.rows.length : '--',
    icon: ListChecks,
    note: logs.value ? '成功 ' + stats.value.ok + '　失败 ' + stats.value.fail : '无日志权限',
  },
  {
    title: '近 7 日成功率',
    value: logs.value ? stats.value.rate : '--',
    icon: ChartNoAxesCombined,
    note: '按已成功和已失败的运行计算',
  },
])
const rows = computed(() =>
  group(tab.value)
    .filter((f) => {
      const { term, from, to } = applied.value
      return (
        f.draft.name.toLowerCase().includes(term.toLowerCase()) &&
        (!from || f.created >= from) &&
        (!to || f.created <= to)
      )
    })
    .sort((a, b) => b.created.localeCompare(a.created) || a.id.localeCompare(b.id)),
)
function query() {
  if (form.value.from && form.value.to && form.value.from > form.value.to) {
    error.value = '结束日期不能早于开始日期'
    return
  }
  applied.value = { ...form.value, term: form.value.term.trim() }
  error.value = ''
  page.value = 1
}
function reset() {
  form.value = { term: '', from: '', to: '' }
  query()
}
function choose(i: number) {
  tab.value = i
  page.value = 1
}
function open(f: Flow) {
  focus.value = f.id
  router.push((allows(f, s.role, 'edit') ? '/flow/add/' : '/flow/view/') + f.id)
}
function count(f: Flow, state?: string) {
  return studio.value.jobs.filter((j) => j.flow === f.id && (!state || j.state === state)).length
}
async function toggle() {
  const f = pending.value!
  pending.value = undefined
  await act({ op: 'toggle', id: f.id, revision: f.revision, enabled: !f.enabled })
}
onBeforeUnmount(() =>
  cache.save({ ...applied.value, size: 24, page: page.value, sort: tab.value, focus: focus.value }),
)
onMounted(async () => {
  if (route.query.trigger) {
    const f = flows.value.find((f) => f.id === route.query.trigger)
    if (f?.enabled && allows(f, s.role, 'run')) trigger.value = f.id
    else s.notify('该流程尚未发布启用或已不可访问', true)
  }
  await nextTick()
  if (focus.value)
    document
      .querySelector<HTMLElement>('[data-flow="' + CSS.escape(focus.value) + '"]')
      ?.focus({ preventScroll: true })
})
</script>
<template>
  <div class="pipeline flow-list">
    <header class="line">
      <h1>知识加工</h1>
      <span class="badge">本地模拟</span>
      <button class="plain caption push" v-if="admin" @click="mock = true">模拟加载失败</button>
    </header>
    <section class="metrics">
      <article class="box" v-for="(m, i) in metrics" :key="m.title">
        <div class="line">
          <span>{{ m.title }}</span><span
            class="symbol push"
            :class="['', 'clean', 'parse', 'write'][i]"
            ><component :is="m.icon"
          /></span>
        </div>
        <strong>{{ m.value }}</strong>
        <div class="line caption">
          {{ m.note
          }}<RouterLink v-if="i === 2 && logs" class="text-action push" :to="runPath + '?week=1'"
            >查看明细<ChevronRight :size="13"
          /></RouterLink>
        </div>
      </article>
    </section>
    <div class="flow-grid">
      <aside>
        <button
          v-for="(f, i) in filters"
          :key="f"
          :aria-pressed="tab === i"
          class="line"
          @click="choose(i)"
        >
          <component :is="symbols[i]" :size="16" />{{ f
          }}<small class="push">{{ group(i).length }}</small>
        </button>
      </aside>
      <div class="stack">
        <form class="fields" @submit.prevent="query">
          <input
            class="field"
            type="search"
            v-model="form.term"
            placeholder="流程名称"
            aria-label="流程名称"
          />
          <input class="field" type="date" v-model="form.from" aria-label="创建开始日期" /><span
            class="caption"
            >至</span
          ><input class="field" type="date" aria-label="创建结束日期" v-model="form.to" />
          <button class="action"><Search />查询</button
          ><button class="action" type="button" @click="reset">重置</button>
          <template v-if="admin"
            ><RouterLink class="action push" to="/flow/operator"><Settings2 />算子配置</RouterLink
            ><RouterLink class="action primary" to="/flow/add/new"
              ><Plus />创建流程</RouterLink
            ></template
          >
        </form>
        <p v-if="error" class="field-error" role="alert">{{ error }}</p>
        <div class="soft line" v-if="mock">
          流程加载失败<button class="action" @click="mock = false">重新加载</button>
        </div>
        <div class="cards" v-else-if="rows.length">
          <article
            v-for="f in rows.slice((page - 1) * 24, page * 24)"
            :key="f.id"
            class="box flow-card stack"
          >
            <div class="line">
              <span class="symbol" :class="f.draft.nodes[0].kind"
                ><component :is="icons[f.draft.nodes[0].kind]" /></span
              ><span class="caption">{{ titles[f.draft.nodes[0].kind] }}</span
              ><span class="badge push" :class="{ on: f.enabled }">{{ status(f) }}</span>
              <button
                v-if="allows(f, s.role, 'publish')"
                role="switch"
                class="switch"
                :aria-checked="f.enabled"
                :aria-label="(f.enabled ? '停用 ' : '启用 ') + f.draft.name"
                :disabled="!current(f)"
                :title="current(f) ? '切换启用状态' : '请先发布流程'"
                @click="pending = f"
              />
            </div>
            <div>
              <div class="line">
                <button
                  class="flow-name cut"
                  :data-flow="f.id"
                  :title="f.draft.name"
                  @click="open(f)"
                >
                  {{ f.draft.name }}</button><span class="badge pending" v-if="changed(f)"
                  >有草稿更改</span
                >
              </div>
              <p class="summary">{{ f.draft.description || '暂无描述' }}</p>
            </div>
            <div class="caption line">
              {{ person(f.creator ?? f.owner) }} · {{ f.created }} 创建<span
                v-if="current(f)"
                class="push"
                >p{{ current(f)?.n }}</span
              >
            </div>
            <footer class="line">
              <RouterLink
                v-if="allows(f, s.role, 'logs')"
                class="text-action"
                :to="runPath + '?flow=' + f.id"
                >运行 {{ count(f) }} 次<ArrowUpRight :size="14"
              /></RouterLink>
              <button
                v-if="f.enabled && allows(f, s.role, 'run')"
                class="text-action push"
                @click="trigger = f.id"
              >
                <Play :size="13" />触发样例</button
              ><button v-else class="text-action push" @click="open(f)">
                {{ allows(f, s.role, 'edit') ? '打开画布' : '查看流程' }}<ChevronRight :size="14" />
              </button>
            </footer>
          </article>
        </div>
        <div v-else class="soft line">
          {{ flows.length ? '没有匹配的流程' : '还没有流程'
          }}<button class="text-action" @click="reset">重置查询</button>
        </div>
        <Pager v-if="rows.length > 24" v-model="page" :size="24" :total="rows.length" />
      </div>
    </div>
    <ConfirmBox
      v-if="pending"
      :title="pending.enabled ? '停用流程' : '启用流程'"
      :accept="pending.enabled ? '确认停用' : '确认启用'"
      @confirm="toggle"
      @close="pending = undefined"
    >
      {{ pending.draft.name }} · p{{ current(pending)?.n }}。{{
        pending.enabled
          ? '运行中 ' +
            count(pending, '运行中') +
            ' 条，等待中 ' +
            count(pending, '等待中') +
            ' 条。已接收的运行保留，停止接收新触发。'
          : '启用后仅接收新触发，不会自动执行。'
      }}</ConfirmBox
    >
    <Trigger v-if="selected" :flow="selected" @close="trigger = undefined" />
  </div>
</template>
<style scoped>
.flow-list {
  padding: 0 24px 36px;
}
.flow-list header {
  height: 84px;
}
.metrics {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
}
.metrics article {
  height: 149px;
  padding: 17px 21px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  background: linear-gradient(118deg, #fff 55%, #f9faff);
}
.metrics strong {
  font: 600 32px/40px system-ui;
  letter-spacing: -0.8px;
  font-variant-numeric: tabular-nums;
}
.flow-grid {
  display: grid;
  grid-template-columns: 196px minmax(0, 1fr);
  gap: 24px;
  margin-top: 32px;
}
aside button {
  padding: 11px 14px;
  width: 100%;
  border-radius: 9px;
  margin-bottom: 4px;
}
aside button:hover {
  background: var(--aside);
}
aside button[aria-pressed='true'] {
  background: var(--wash);
  color: var(--blue);
  font-weight: 500;
}
form .field {
  width: 147px;
  height: 36px;
}
form .field:first-child {
  width: 194px;
}
.cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(310px, 1fr));
  gap: 16px;
  margin-top: 6px;
}
.flow-card {
  transition:
    border-color 0.16s,
    box-shadow 0.16s;
}
.flow-card:hover {
  border-color: #bfcded;
  box-shadow: 0 5px 20px #1c3d7610;
}
.flow-name {
  font-size: 17px;
  font-weight: 600;
  line-height: 24px;
  text-align: left;
}
.flow-name:hover {
  color: var(--blue);
}
.summary {
  color: var(--muted);
  line-height: 22px;
  margin-top: 8px;
  height: 44px;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  overflow-wrap: anywhere;
}
footer {
  border-top: 1px solid var(--line);
  padding-top: 15px;
  font-size: 13px;
}
@media (max-width: 1330px) {
  .cards {
    grid-template-columns: repeat(auto-fill, minmax(278px, 1fr));
  }
  form .field:first-child {
    width: 153px;
  }
}
</style>
