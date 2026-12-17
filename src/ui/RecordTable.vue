<script setup lang="ts">
import { tableHistory } from '../app/pageHistory'
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { ChevronLeft, ChevronRight, ArrowUpDown, Search } from 'lucide-vue-next'
import StatePanel from './StatePanel.vue'
export type RecordItem = {
  id: string
  name: string
  category: string
  status: string
  detail: string
  path?: string
  disabled?: boolean
  date?: string
}
const props = withDefaults(
  defineProps<{
    items: RecordItem[]
    tableId?: string
    label?: string
    pageSize?: number
    selectable?: boolean
    pending?: boolean
    error?: string
    empty?: string
  }>(),
  { label: '名称', pageSize: 10 },
)
const emit = defineEmits<{ open: [item: RecordItem]; retry: [] }>()
const filter = ref(''),
  applied = ref(''),
  start = ref(''),
  end = ref(''),
  from = ref(''),
  to = ref('')
const issue = ref(''),
  page = ref(1),
  size = ref(props.pageSize),
  jump = ref('1'),
  sort = ref(0)
const selected = ref<string[]>([])
const historyEntry = tableHistory(props.tableId ?? 'main'),
  saved = historyEntry.saved
const table = ref<HTMLElement>(),
  endField = ref<HTMLInputElement>()
let focus: string | undefined
if (saved) {
  filter.value = applied.value = saved.term
  start.value = from.value = saved.from
  end.value = to.value = saved.to
  size.value = saved.size
  sort.value = saved.sort
  page.value = saved.page
}
function openRow(row: RecordItem) {
  focus = row.id
  emit('open', row)
}
function toggleSort() {
  sort.value = sort.value === 1 ? -1 : 1
  page.value = 1
}
onMounted(() => {
  page.value = Math.min(page.value, total.value)
  jump.value = String(page.value)
  if (saved?.focus)
    table.value
      ?.querySelector<HTMLElement>('[data-row="' + CSS.escape(saved.focus) + '"]')
      ?.focus({ preventScroll: true })
})
onBeforeUnmount(() =>
  historyEntry.save({
    term: applied.value,
    from: from.value,
    to: to.value,
    page: page.value,
    size: size.value,
    sort: sort.value,
    focus,
  }),
)
const matches = computed(() => {
  const list = props.items.filter(
    (i) =>
      (i.name + ' ' + i.category).toLowerCase().includes(applied.value.toLowerCase()) &&
      (!from.value || (i.date && i.date >= from.value)) &&
      (!to.value || (i.date && i.date <= to.value)),
  )
  return sort.value ? list.sort((a, b) => sort.value * a.name.localeCompare(b.name, 'zh-CN')) : list
})
const total = computed(() => Math.max(1, Math.ceil(matches.value.length / size.value)))
const rows = computed(() =>
  matches.value.slice((page.value - 1) * size.value, page.value * size.value),
)
const available = computed(() => rows.value.filter((i) => !i.disabled).map((i) => i.id))
watch([page, size, applied, sort, from, to], () => {
  jump.value = String(page.value)
  selected.value = []
})
watch(available, (list) => (selected.value = selected.value.filter((id) => list.includes(id))))
watch(total, (n) => (page.value = Math.min(page.value, n)))
function submit() {
  if (start.value && end.value && start.value > end.value) {
    issue.value = '结束时间不能早于开始时间'
    endField.value?.focus()
    return
  }
  issue.value = ''
  page.value = 1
  applied.value = filter.value.trim()
  from.value = start.value
  to.value = end.value
}
function reset() {
  filter.value = ''
  start.value = ''
  end.value = ''
  sort.value = 0
  submit()
}
function go(n: number) {
  if (!Number.isInteger(n) || n < 1 || n > total.value) {
    issue.value = '请输入 1 至 ' + total.value + ' 的整数页码'
    jump.value = String(page.value)
    return
  }
  issue.value = ''
  page.value = n
  jump.value = String(n)
}
const dated = computed(() => props.items.some((item) => !!item.date))
</script>
<template>
  <div ref="table" class="table-block stack">
    <form class="fields" @submit.prevent="submit">
      <input
        v-model="filter"
        class="field"
        type="search"
        :placeholder="'搜索' + label"
        :aria-label="'搜索' + label"
      />
      <template v-if="dated">
        <input v-model="start" aria-label="开始日期" class="field date" type="date" />
        <span class="muted">至</span
        ><input ref="endField" v-model="end" aria-label="结束日期" class="field date" type="date"
      /></template>
      <button class="action solid"><Search />查询</button
      ><button type="button" class="action" @click="reset">重置</button>
      <slot name="batch" :selected="selected" :clear="() => (selected = [])" />
    </form>
    <p v-if="issue" role="alert" class="field-error">{{ issue }}</p>
    <StatePanel v-if="pending" state="loading" text="加载中…" />
    <StatePanel v-else-if="error" state="error" :text="error"
      ><button class="action" @click="emit('retry')">重试</button></StatePanel
    >
    <div v-else class="pane scroll">
      <table>
        <thead>
          <tr>
            <th v-if="selectable">
              <input
                type="checkbox"
                aria-label="全选本页"
                :disabled="!available.length"
                :checked="!!available.length && selected.length === available.length"
                :indeterminate="selected.length > 0 && selected.length < available.length"
                @change="selected = selected.length === available.length ? [] : [...available]"
              />
            </th>
            <th :aria-sort="sort === 1 ? 'ascending' : sort === -1 ? 'descending' : 'none'">
              <button @click="toggleSort">{{ label }} <ArrowUpDown :size="13" /></button>
            </th>
            <th>分类</th>
            <th v-if="dated">日期</th>
            <th>状态</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.id">
            <td v-if="selectable">
              <input
                v-model="selected"
                type="checkbox"
                :aria-label="'选择' + row.name"
                :value="row.id"
                :disabled="row.disabled"
              />
            </td>
            <td>
              <button class="title" :data-row="row.id" :title="row.name" @click="openRow(row)">
                {{ row.name }}
              </button>
            </td>
            <td>{{ row.category }}</td>
            <td v-if="dated">{{ row.date }}</td>
            <td>
              <span class="tag-small">{{ row.status }}</span>
            </td>
            <td>
              <button class="text-action" @click="openRow(row)">
                {{ row.path ? '打开' : '查看' }}
              </button>
            </td>
          </tr>
        </tbody>
      </table>
      <StatePanel
        v-if="!rows.length"
        :text="applied || from || to ? '没有匹配结果' : (empty ?? '暂无数据')"
      />
    </div>
    <footer v-if="matches.length && !pending && !error" class="fields">
      <span class="caption">共 {{ matches.length }} 条</span>
      <select v-model.number="size" class="field" aria-label="每页条数" @change="go(1)">
        <option v-for="n in [pageSize, pageSize * 2, pageSize * 4]" :key="n" :value="n">
          {{ n }} 条/页
        </option>
      </select>
      <button class="icon-btn" aria-label="上一页" :disabled="page === 1" @click="go(page - 1)">
        <ChevronLeft />
      </button>
      <span>{{ page }} / {{ total }}</span>
      <button class="icon-btn" aria-label="下一页" :disabled="page === total" @click="go(page + 1)">
        <ChevronRight />
      </button>
      <input
        v-model="jump"
        class="field jump"
        aria-label="跳转页码"
        @keydown.enter="go(/^\d+$/.test(jump.trim()) ? Number(jump) : 0)"
      />
    </footer>
  </div>
</template>
<style scoped>
.table-block {
  min-width: 0;
}
input.field {
  max-width: 245px;
}
.date {
  width: 150px;
}
.scroll {
  overflow: auto;
}
table {
  border-collapse: collapse;
  width: 100%;
  min-width: 680px;
  white-space: nowrap;
  text-align: left;
}
th,
td {
  padding: 13px 18px;
  border-bottom: 1px solid var(--line);
}
th {
  font-weight: 500;
  color: var(--muted);
  background: var(--aside);
}
th button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
tr:last-child td {
  border: 0;
}
tbody tr:hover {
  background: var(--aside);
}
.title {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  max-width: 320px;
  vertical-align: middle;
}
.title:hover {
  color: var(--accent);
}
footer {
  justify-content: flex-end;
}
select.field {
  width: auto;
}
.jump {
  width: 54px;
}
input[type='checkbox'] {
  accent-color: var(--ink);
}
</style>
