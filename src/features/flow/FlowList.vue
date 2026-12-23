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
import MoreMenu from '../knowledge/MoreMenu.vue'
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
const sorts = ['最近更新', '名称排序', '运行最多']
const sortKey = ref(old?.order ?? 0),
  desc = ref(old?.descending ?? true),
  folder = ref(old?.group ?? '')
const groups = computed(
  () =>
    studio.value.groups ?? [
      ...new Set(flows.value.map((f) => f.group).filter((g): g is string => !!g)),
    ],
)
const creating = ref(false),
  groupName = ref(''),
  moving = ref<Flow>(),
  removing = ref<Flow>()
function changeOrder(i: number) {
  desc.value = sortKey.value === i ? !desc.value : i !== 1
  sortKey.value = i
  page.value = 1
}
function byGroup(name: string) {
  folder.value = name
  page.value = 1
}
async function saveGroup() {
  const f = moving.value
  const ok = f
    ? await act({ op: 'organize', id: f.id, revision: f.revision, group: groupName.value })
    : await act({ op: 'group', name: groupName.value })
  if (ok) {
    moving.value = undefined
    creating.value = false
    if (f && folder.value) byGroup(groupName.value)
  }
}
function organizeClose() {
  moving.value = undefined
  creating.value = false
}
function organize(f?: Flow) {
  groupName.value = f?.group ?? ''
  moving.value = f
  creating.value = !f
}
async function drop() {
  const f = removing.value!
  removing.value = undefined
  if (await act({ op: 'delete', id: f.id, revision: f.revision }))
    page.value = Math.min(page.value, Math.max(1, Math.ceil(rows.value.length / 24)))
}
const mock = ref(false)
function group(i: number) {
  return flows.value.filter(
    (f) => !i || (i === 4 ? (f.creator ?? f.owner) === s.role : status(f) === filters[i]),
  )
}
const logs = computed(() => flows.value.some((f) => allows(f, s.role, 'logs')))
const metrics = computed(() => [
  { title: '流程总数', value: flows.value.length, icon: Workflow, note: '含草稿与已停用流程' },
  {
    title: '运行中流程',
    value: group(1).length,
    icon: Activity,
    note:
      '已发布且启用 · 占比 ' +
      (flows.value.length ? ((group(1).length * 100) / flows.value.length).toFixed(1) + '%' : '—'),
  },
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
        (!folder.value || f.group === folder.value) &&
        f.draft.name.toLowerCase().includes(term.toLowerCase()) &&
        (!from || f.created >= from) &&
        (!to || f.created <= to)
      )
    })
    .sort((a, b) => {
      const order =
        sortKey.value === 1
          ? a.draft.name.localeCompare(b.draft.name, 'zh-CN')
          : sortKey.value === 2
            ? count(a) - count(b)
            : a.saved.localeCompare(b.saved)
      return order * (desc.value ? -1 : 1) || a.id.localeCompare(b.id)
    }),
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
  folder.value = ''
  sortKey.value = 0
  desc.value = true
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
  cache.save({
    ...applied.value,
    size: 24,
    page: page.value,
    sort: tab.value,
    focus: focus.value,
    group: folder.value,
    order: sortKey.value,
    descending: desc.value,
  }),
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
      <span class="caption">通过流程编排灵活组合各节点，统一管理知识加工任务。</span>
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
        <h3 class="caption">状态</h3>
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
        <h3 class="caption">排序</h3>
        <button
          v-for="(label, i) in sorts"
          :key="label"
          class="line"
          :aria-label="label"
          :aria-pressed="sortKey === i"
          @click="changeOrder(i)"
        >
          {{ label }}<span class="push">{{ sortKey === i ? (desc ? '↓' : '↑') : '↕' }}</span>
        </button>
        <h3 class="caption line">
          分组<button v-if="admin" class="push icon-btn" aria-label="新建分组" @click="organize()">
            <Plus :size="15" />
          </button>
        </h3>
        <button
          v-for="name in ['', ...groups]"
          :key="name"
          class="line"
          :aria-label="'分组 ' + (name || '全部')"
          :aria-pressed="folder === name"
          @click="byGroup(name)"
        >
          <span class="cut">{{ name || '全部' }}</span><small class="push">{{
            flows.filter((f) => !name || f.group === name).length
          }}</small>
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
              <MoreMenu v-if="allows(f, s.role, 'edit')" :label="'流程 ' + f.draft.name">
                <button @click="open(f)">编辑</button>
                <template v-if="admin && allows(f, s.role, 'manage')">
                  <button @click="organize(f)">移动分组</button>
                  <button
                    class="danger"
                    :disabled="!!current(f) || !!count(f)"
                    :title="
                      current(f) || count(f) ? '已有版本或运行记录，请使用停用' : '删除未发布草稿'
                    "
                    @click="removing = f"
                  >
                    删除
                  </button>
                </template>
              </MoreMenu>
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
              <p class="summary">
                <span v-if="f.group" class="badge">{{ f.group }}</span>
                {{ f.draft.description || '暂无描述' }}
              </p>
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
    <ConfirmBox
      v-if="moving || creating"
      :title="moving ? '移动分组' : '新建分组'"
      accept="确定"
      @confirm="saveGroup"
      @close="organizeClose"
    >
      <label class="label" v-if="moving"
        >目标分组<select class="field" v-model="groupName">
          <option value="">无分组</option>
          <option v-for="name in groups" :key="name">{{ name }}</option>
        </select></label
      >
      <label class="label" v-else
        >分组名称<input
          class="field"
          maxlength="24"
          v-model.trim="groupName"
          @keydown.enter.prevent="saveGroup"
      /></label>
    </ConfirmBox>
    <ConfirmBox
      v-if="removing"
      title="删除流程"
      accept="确认删除"
      @confirm="drop"
      @close="removing = undefined"
      >将永久删除草稿「{{ removing.draft.name }}」，此操作不可撤销。</ConfirmBox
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
aside h3 {
  padding: 4px 14px 8px;
  font-weight: 500;
}
aside h3:not(:first-child) {
  margin-top: 10px;
  border-top: 1px solid var(--line);
  padding-top: 14px;
}
aside > button {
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
