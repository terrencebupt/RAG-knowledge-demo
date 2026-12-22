<script setup lang="ts">
import { computed, ref, onBeforeUnmount, onMounted, nextTick, watch } from 'vue'
import { useRoute } from 'vue-router'
import { FileText, Library, Search, ChevronRight, ChevronLeft, CalendarDays } from 'lucide-vue-next'
import { useSession } from '../../application/session'
import { modules } from '../../app/navigation'
import { tableHistory } from '../../app/pageHistory'
import { dateRange, inScope, quickDates, type Entry } from '../../domain/workbench'
import StatePanel from '../../ui/StatePanel.vue'
import BoardLayers from './BoardLayers.vue'
import { useBoard, person } from './board'
const route = useRoute(),
  s = useSession(),
  tools = useBoard(),
  { data } = tools
const index = Number(route.meta.module),
  group = modules[index],
  path = route.path
const filter = String(route.query[group.param] ?? Object.keys(group.options)[0])
const valid = computed(() => index < 2 || path === tools.path(index))
const tasks = index === 0,
  focus = index === 1,
  doc = focus && filter === 'doc',
  recent = index === 2,
  feed = index === 3
const names = tasks
  ? ['任务标题', '发起人', '当前处理人', '状态', '更新时间']
  : focus
    ? doc
      ? ['文档名称', '所属知识库', '关注时间', '操作']
      : ['知识库名称', '创建人', '关注时间', '操作']
    : recent
      ? ['页面名称', '创建者', '更新时间', '访问时间']
      : ['名称', '所属知识库', '操作', '用户', '操作时间']
const placeholder = tasks ? '搜索任务标题或描述' : focus && !doc ? '搜索知识库名称' : '搜索文档名称'
const empty = tasks
  ? '暂无待办任务'
  : focus
    ? doc
      ? '暂无关注文档'
      : '暂无关注知识库'
    : recent
      ? '暂无最近访问'
      : '暂无动态'
const cache = tableHistory('module-' + index),
  saved = cache.saved
const applied = ref({ term: saved?.term ?? '', from: saved?.from ?? '', to: saved?.to ?? '' }),
  draft = ref({ ...applied.value })
const page = ref(saved?.page ?? 1),
  size = ref(saved?.size ?? 24),
  jump = ref(String(page.value)),
  error = ref(''),
  scroll = ref<HTMLElement>(),
  heading = ref<HTMLElement>()
const results = computed(() => {
  if (!valid.value) return []
  const source = tasks
    ? data.value.todos.filter((i) => inScope(i.task!, s.role, filter))
    : focus
      ? doc
        ? data.value.watching
        : data.value.followed
      : recent
        ? data.value.recent.filter((d) => filter === 'all' || (filter === 'me') === d.item?.mine)
        : data.value.events
  const { term, from, to } = applied.value
  return source.filter(
    (row) =>
      [row.title, row.task?.detail ?? ''].some((v) =>
        v.toLowerCase().includes(term.toLowerCase()),
      ) &&
      (!from || (row.at.slice(0, 10) >= from && row.at.slice(0, 10) <= to)),
  )
})
const pages = computed(() => Math.max(1, Math.ceil(results.value.length / size.value)))
const shown = computed(() =>
  results.value.slice((page.value - 1) * size.value, page.value * size.value),
)
watch(pages, (n) => (page.value = Math.min(n, page.value)), { immediate: true })
watch(page, (n) => (jump.value = String(n)))
const datePick = ref<HTMLElement>()
function range(label: string) {
  const [from, to] = dateRange(label)
  draft.value.from = from
  draft.value.to = to
  datePick.value?.hidePopover()
}
function top() {
  heading.value?.closest('main')?.scrollTo(0, 0)
}
function go(n: number) {
  if (!Number.isInteger(n) || n < 1 || n > pages.value) {
    error.value = '请输入 1 至 ' + pages.value + ' 的页码'
  } else {
    page.value = n
    error.value = ''
    top()
  }
  jump.value = String(page.value)
}
function submit() {
  const { term, from, to } = draft.value
  if (!!from !== !!to || from > to) {
    error.value = '请填写完整日期，开始日期不能晚于结束日期'
    return
  }
  applied.value = { term: term.trim(), from, to }
  go(1)
}
function reset() {
  draft.value = { term: '', from: '', to: '' }
  submit()
}
let focusKey = '',
  resetPage = false
function open(r: Entry, event: MouseEvent) {
  if (feed && (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)) return
  event.preventDefault()
  focusKey = r.event ?? r.key
  resetPage = feed && !applied.value.term && !applied.value.from && !!r.pdf
  tools.open(r)
}
onBeforeUnmount(() => {
  const active = heading.value?.closest('main')
  cache.save({
    ...applied.value,
    task: tools.taskId.value,
    page: resetPage ? 1 : page.value,
    size: size.value,
    sort: 0,
    focus: resetPage ? '' : focusKey,
    top: resetPage ? 0 : active?.scrollTop,
    left: resetPage ? 0 : scroll.value?.scrollLeft,
  })
  if (path === route.path && (tasks || recent))
    cache.transfer({ ...applied.value, page: 1, size: size.value, sort: 0 })
})
onMounted(async () => {
  await nextTick()
  if (tasks && route.query.task === 'Q1' && data.value.todos.some((x) => x.task?.id === 'Q1'))
    tools.taskId.value = 'Q1'
  if (!saved) return
  if (saved.task && tasks) tools.taskId.value = saved.task
  heading.value?.closest('main')?.scrollTo(0, saved.top ?? 0)
  scroll.value?.scrollTo(saved.left ?? 0, 0)
  const target = saved.focus
    ? scroll.value?.querySelector<HTMLElement>('[data-key="' + CSS.escape(saved.focus) + '"]')
    : undefined
  ;(target ?? heading.value)?.focus({ preventScroll: true })
})
</script>
<template>
  <StatePanel v-if="!valid" state="denied" text="此工作台组件已不可用"
    ><RouterLink to="/workbench" class="text-action">返回工作台</RouterLink></StatePanel
  >
  <div class="module stack" v-else>
    <h1 ref="heading" tabindex="-1">{{ group.label }}</h1>
    <form class="fields" @submit.prevent="submit">
      <label class="keyword"
        ><Search :size="15" /><input
          type="search"
          v-model="draft.term"
          :placeholder="placeholder"
          :aria-label="placeholder"
          @keydown.enter="
            (e) => {
              if (e.isComposing) e.preventDefault()
            }
          "
      /></label>
      <template v-if="feed">
        <button type="button" class="action" popovertarget="dates"><CalendarDays />日期范围</button>
        <div ref="datePick" id="dates" popover="auto">
          <button type="button" v-for="label in quickDates" :key="label" @click="range(label)">
            {{ label }}
          </button>
        </div>
        <input type="date" aria-label="开始日期" class="field" v-model="draft.from" />至<input
          type="date"
          class="field"
          aria-label="结束日期"
          v-model="draft.to"
        />
        <button class="action solid">搜索</button
        ><button type="button" class="action" @click="reset">重置</button>
      </template>
    </form>
    <p v-if="error" class="field-error" role="alert">{{ error }}</p>
    <div class="table" ref="scroll">
      <table>
        <thead>
          <tr>
            <th v-for="label in names" :key="label">{{ label }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in shown" :key="r.event ?? r.key" :data-event="r.event">
            <td>
              <component
                :is="feed ? 'a' : 'button'"
                :href="feed ? r.path : undefined"
                class="title"
                :data-key="r.event ?? r.key"
                :title="r.title"
                @click="open(r, $event)"
              >
                <component
                  :is="!r.item && !tasks ? Library : FileText"
                  :size="16"
                  :class="{ pdf: r.pdf }"
                />
                <span>{{ r.title }}</span></component
              ><small class="caption" v-if="recent">{{ r.scope }}</small>
            </td>
            <template v-if="r.task"
              ><td>{{ person(r.author) }}</td>
              <td>{{ person(r.task.assignee) }}</td>
              <td>
                <span class="tag-small">{{ r.task.status }}</span>
              </td>
              <td>{{ r.at }}</td></template
            >
            <template v-else-if="focus"
              ><td>{{ doc ? r.scope : person(r.author) }}</td>
              <td>{{ r.at.slice(0, 19) }}</td>
              <td>
                <button class="text-action" @click="tools.confirm(r)">取消关注</button>
              </td></template
            >
            <template v-else-if="recent"
              ><td>{{ r.author }}</td>
              <td>{{ r.updated }}</td>
              <td>{{ r.at }}</td></template
            >
            <template v-else
              ><td>{{ r.scope }}</td>
              <td>{{ r.action }}</td>
              <td>{{ r.actor }}</td>
              <td>{{ r.at }}</td></template
            >
          </tr>
        </tbody>
      </table>
      <StatePanel v-if="!results.length" :text="empty" />
    </div>
    <div class="fields pager">
      <span>共 {{ results.length }} 条</span>
      <select class="field" aria-label="每页条数" v-model.number="size" @change="go(1)">
        <option v-for="n in [12, 24, 48, 96]" :key="n" :value="n">{{ n }} 条/页</option>
      </select>
      <button class="icon-btn" aria-label="上一页" :disabled="page === 1" @click="go(page - 1)">
        <ChevronLeft /></button
      >{{ page }} / {{ pages }}
      <button class="icon-btn" aria-label="下一页" :disabled="page >= pages" @click="go(page + 1)">
        <ChevronRight />
      </button>
      前往<input
        class="field"
        aria-label="跳转页码"
        v-model="jump"
        @keydown.enter="go(Number(jump))"
      />页
    </div>
    <BoardLayers :tools="tools" />
  </div>
</template>
<style scoped>
.module {
  padding: 26px 24px;
  gap: 20px;
}
h1 {
  font-size: 22px;
  font-weight: 600;
  outline: none;
}
.keyword {
  width: 234px;
  height: 32px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 10px;
  border: 1px solid var(--line);
  color: var(--muted);
}
.keyword:focus-within {
  outline: 2px solid var(--focus);
}
.keyword input {
  border: none;
  outline: none;
  width: 100%;
  min-width: 0;
  color: var(--ink);
}
form:has(#dates) .keyword {
  width: 258px;
}
#dates {
  margin: 0;
  inset: 122px auto auto 575px;
  padding: 6px;
  border: 1px solid var(--line);
  border-radius: 10px;
  box-shadow: 0 6px 16px #14192814;
}
#dates button {
  display: block;
  padding: 7px 19px;
  width: 100%;
  border-radius: 6px;
  text-align: left;
}
#dates button:hover,
tr:hover td {
  background: var(--aside);
}
.field {
  width: auto;
  height: 32px;
}
.table {
  border: 1px solid var(--line);
  border-radius: 12px;
  overflow: auto;
}
table {
  table-layout: fixed;
  width: 100%;
  min-width: 850px;
  border-spacing: 0;
  text-align: left;
  font-size: 13px;
}
th,
td {
  height: 53px;
  padding: 6px 16px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  border-bottom: 1px solid var(--line);
}
th:first-child {
  width: 36%;
}
th:last-child,
th:nth-last-child(2):nth-child(3) {
  width: 180px;
}
th {
  font-weight: 500;
  color: var(--secondary);
  height: 42px;
  background: var(--aside);
}
tr[data-event] td {
  height: 42px;
}
td:has(small) {
  height: 60px;
}
tr:last-child td {
  border-bottom: none;
}
.title {
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: 100%;
  font-size: 14px;
}
.title span {
  overflow: hidden;
  text-overflow: ellipsis;
}
.title svg {
  color: #557ccf;
}
.title .pdf {
  color: #c45151;
}
.title:hover {
  color: var(--accent);
}
small {
  display: block;
  margin: 3px 0 0 24px;
}
.pager {
  justify-content: flex-end;
  color: var(--secondary);
  font-size: 13px;
}
.pager input {
  width: 56px;
  text-align: center;
}
</style>
