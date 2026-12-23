<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  Folder,
  FileText,
  MessageSquare,
  ChevronRight,
  ChevronDown,
  Search,
  Settings2,
  RefreshCw,
  Plus,
  Columns3,
} from 'lucide-vue-next'
import {
  ancestors,
  itemPath,
  processes,
  type LibraryView,
  type ItemView,
} from '../../domain/knowledge'
import { useSession } from '../../application/session'
import { tableHistory } from '../../app/pageHistory'
import { sizeOf, sizeText, periodText } from '../../domain/documents'
import ConfirmBox from '../../ui/ConfirmBox.vue'
import { stale } from '../../domain/advanced'
import CreateMenu from './CreateMenu.vue'
import CreateTable from './CreateTable.vue'
import RowImport from './RowImport.vue'
import ComposeDialog from './ComposeDialog.vue'
import BulkMenu from './BulkMenu.vue'
import ImportDialog from './ImportDialog.vue'
import QaDialog from './QaDialog.vue'
import TaskControl from './TaskControl.vue'
import { change, documentAction } from './library'
import MoreMenu from './MoreMenu.vue'
import Pager from './Pager.vue'
import Lifecycle from './Lifecycle.vue'
import AccessWindow from './AccessWindow.vue'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
import StatePanel from '../../ui/StatePanel.vue'
const props = defineProps<{ library: LibraryView }>()
const s = useSession(),
  route = useRoute(),
  router = useRouter()
const parent = String(route.params.folder ?? '0'),
  trash = route.path.endsWith('/recycle')
const mode = ref('')
function choose(label: string) {
  if (label === '创建文件夹') openDialog('新建文件夹')
  else mode.value = label
}
function purge(id: string) {
  target.value = id
  mode.value = '彻底移除'
}
async function confirmPurge() {
  if (
    current.value &&
    (await documentAction(props.library, { op: 'purge', item: current.value.id }))
  )
    mode.value = ''
}
function finish() {
  mode.value = ''
  reset()
}
const path = computed(() => ancestors(props.library, parent) ?? [])
const dir = computed(() => props.library.items.find((i) => i.id === parent))
const writable = computed(
  () =>
    !trash &&
    props.library.type === '通用知识库' &&
    (dir.value?.access ?? props.library.level) >= 4,
)
const root = '/knowledge/' + props.library.id
const cache = tableHistory('folder'),
  saved = cache.saved
const defaults = () => ({
  term: '',
  editor: '',
  status: '使用中',
  process: '全部',
  start: '',
  end: '',
  created: '',
  createdEnd: '',
  updated: '',
  updatedEnd: '',
})
const committed = ref<ReturnType<typeof defaults>>(saved ? JSON.parse(saved.term) : defaults())
const draft = ref({ ...committed.value }),
  advanced = ref(false),
  issue = ref(''),
  page = ref(saved?.page ?? 1),
  sort = ref(saved?.sort ?? 0),
  selected = ref<string[]>([])
const columnNames = [
  '创建时间',
  '更新时间',
  '生效时间',
  '创建者',
  '修改人',
  '文件大小',
  '继承状态',
  '关注',
  '阅读',
  '评论',
  '点赞',
  '收藏',
]
const key = 'ais.columns.' + s.data!.context.epoch + '.' + s.role + '.' + props.library.type
function columnChoices() {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (
      Array.isArray(stored) &&
      stored.every((n) => Number.isInteger(n) && n >= 0 && n < columnNames.length)
    )
      return stored as number[]
  } catch {
    /* 偏好损坏不影响目录读取 */
  }
  return [0, 1, 2, 3, 4, 5]
}
const columns = ref(columnChoices())
watch(columns, (value) => localStorage.setItem(key, JSON.stringify(value)), { deep: true })
const ranges = [
  ['生效时间', 'start', 'end'],
  ['创建时间', 'created', 'createdEnd'],
  ['更新时间', 'updated', 'updatedEnd'],
] as const
const rows = computed(() => {
  const q = committed.value
  const range = (value: string, from: string, to: string) =>
    (!from || value >= from) && (!to || value <= to)
  const list = props.library.items.filter(
    (i) =>
      (trash
        ? i.state === '已删除'
        : i.parent === parent &&
          i.state !== '已删除' &&
          (q.status === '全部' || i.state === q.status)) &&
      [i.name, ...(i.versions?.at(-1)?.similar ?? [])].some((t) =>
        t.toLowerCase().includes(q.term.toLowerCase()),
      ) &&
      (!q.editor || [i.author, i.editor].some((n) => n.includes(q.editor))) &&
      (q.process === '全部' || q.process === i.process) &&
      range(i.created, q.created, q.createdEnd) &&
      range(i.updated, q.updated, q.updatedEnd) &&
      (!q.start || !i.end || i.end >= q.start) &&
      (!q.end || !i.start || i.start.slice(0, 10) <= q.end),
  )
  if (sort.value) {
    const field = Math.abs(sort.value) === 1 ? 'created' : 'updated'
    list.sort((a, b) => sort.value * a[field].localeCompare(b[field]))
  }
  return list
})
function selectPage(mode: 'invert' | 'folder' | 'file' | 'qa' | 'table') {
  selected.value = shown.value
    .filter((i) => (mode === 'invert' ? !selected.value.includes(i.id) : i.kind === mode))
    .map((i) => i.id)
}
const shown = computed(() => rows.value.slice((page.value - 1) * 10, page.value * 10))
const target = ref(''),
  name = ref(''),
  dialog = ref(''),
  revision = ref(0)
const current = computed(() => props.library.items.find((i) => i.id === target.value))
const lifecycle = ref<'archive' | 'delete' | 'restore'>()
const focused = ref<string>()
watch([page, committed, sort], () => (selected.value = []))
watch(shown, (items) => {
  selected.value = selected.value.filter((id) => items.some((i) => i.id === id))
})
function submit() {
  for (const [label, from, to] of ranges)
    if (draft.value[from] && draft.value[to] && draft.value[from] > draft.value[to]) {
      issue.value = label + '结束日期不能早于开始日期'
      advanced.value = true
      return
    }
  issue.value = ''
  committed.value = {
    ...draft.value,
    term: draft.value.term.trim(),
    editor: draft.value.editor.trim(),
  }
  page.value = 1
}
function reset() {
  draft.value = defaults()
  sort.value = 0
  submit()
}
function order(index: number) {
  sort.value = sort.value === -index ? index : -index
  page.value = 1
}
function openDialog(text: string, item?: ItemView) {
  target.value = item?.id ?? ''
  name.value = item?.name ?? ''
  revision.value = props.library.revision
  dialog.value = text
}
function setLife(op: NonNullable<typeof lifecycle.value>, item: ItemView) {
  target.value = item.id
  lifecycle.value = op
}
async function save() {
  if (
    await change(
      props.library,
      dialog.value === '新建文件夹'
        ? { op: 'folder', name: name.value, key: crypto.randomUUID(), parent }
        : { op: 'rename', item: target.value, name: name.value },
      revision.value,
    )
  )
    dialog.value = ''
}
async function refresh() {
  await s.refresh()
  if (!s.blocked) s.notify('处理状态已刷新')
}
function go(i: ItemView) {
  if (i.state !== '使用中') return
  focused.value = i.id
  router.push(itemPath(props.library.id, i))
}
function values(i: ItemView) {
  return [
    i.created,
    i.updated,
    periodText(i),
    i.author,
    i.editor,
    i.kind === 'folder' ? '—' : sizeText(sizeOf(i)),
    Object.keys(i.grants).length ? '单独设置' : '继承',
    Number(!!i.marks?.[s.role]?.watching),
    i.views,
    0,
    0,
    Number(!!i.marks?.[s.role]?.favorite),
  ]
}
onMounted(async () => {
  if (history.state.create) {
    choose(history.state.create)
    history.replaceState({ ...history.state, create: null }, '')
  }
  if (writable.value && history.state.upload) {
    mode.value = '上传文件'
    history.replaceState({ ...history.state, upload: false }, '')
  }
  if (writable.value && history.state.newFolder) {
    history.replaceState({ ...history.state, newFolder: false }, '')
    openDialog('新建文件夹')
  }
  page.value = Math.max(1, Math.min(page.value, Math.ceil(rows.value.length / 10)))
  await nextTick()
  if (saved?.focus)
    document
      .querySelector<HTMLElement>('[data-kb-row="' + CSS.escape(saved.focus) + '"]')
      ?.focus({ preventScroll: true })
})
onBeforeUnmount(() =>
  cache.save({
    term: JSON.stringify(committed.value),
    from: '',
    to: '',
    size: 10,
    page: page.value,
    sort: sort.value,
    focus: focused.value,
  }),
)
</script>
<template>
  <div class="inner stack">
    <div class="fields">
      <h1 v-if="trash">回收区</h1>
      <template v-else
        ><RouterLink :to="root + '/0/folder'">全部</RouterLink>
        <template v-for="f in path" :key="f.id"
          ><ChevronRight :size="14" /><RouterLink :to="itemPath(library.id, f)">{{
            f.name
          }}</RouterLink></template
        >
      </template>
    </div>
    <form class="stack" @submit.prevent="submit">
      <div class="fields">
        <input
          class="field"
          style="width: 215px"
          type="search"
          placeholder="文档名称"
          :aria-label="library.sample ? '搜索名称' : '文档名称'"
          v-model="draft.term"
        />
        <button class="action"><Search />查询</button>
        <button
          v-if="!trash"
          type="button"
          class="action"
          :aria-expanded="advanced"
          @click="advanced = !advanced"
        >
          <Settings2 />高级筛选
        </button>
        <button type="button" class="plain" @click="reset">重置</button>
        <button
          v-if="!trash && library.level >= 4 && library.type === '结构化知识库'"
          type="button"
          class="action primary push"
          @click="choose('创建结构表')"
        >
          <Plus />创建结构表
        </button>
        <div v-if="writable" class="fields push">
          <CreateMenu @choose="choose" />
          <button v-if="writable" class="action" type="button" @click="openDialog('新建文件夹')">
            <Plus />新建文件夹
          </button>
          <template v-if="writable"
            ><button
              v-for="label in ['新建 QA 对', '上传文件夹', '上传文件']"
              :key="label"
              type="button"
              class="action"
              :class="{ primary: label === '上传文件' }"
              @click="mode = label"
            >
              {{ label }}
            </button></template
          >
        </div>
        <button type="button" class="icon-btn" aria-label="表头设置" popovertarget="columns">
          <Columns3 />
        </button>
        <div popover="auto" id="columns">
          <label v-for="(c, i) in columnNames" :key="c"
            ><input type="checkbox" :value="i" v-model="columns" /> {{ c }}</label
          >
        </div>
      </div>
      <div v-if="advanced" class="subtle stack">
        <div class="fields">
          <input
            class="field"
            style="width: 180px"
            v-model="draft.editor"
            placeholder="编辑者"
            aria-label="编辑者"
          />
          <label
            >可用状态
            <select v-model="draft.status" class="field" aria-label="可用状态">
              <option>全部</option>
              <option>使用中</option>
              <option>已归档</option>
            </select></label
          >
          <label
            >处理状态
            <select v-model="draft.process" class="field" aria-label="处理状态">
              <option v-for="v in processes" :key="v">{{ v }}</option>
            </select></label
          >
        </div>
        <div class="fields" v-for="[label, from, to] in ranges" :key="from">
          {{ label
          }}<input
            class="field"
            type="date"
            :aria-label="label + '开始'"
            v-model="draft[from]"
          />至<input class="field" type="date" :aria-label="label + '结束'" v-model="draft[to]" />
        </div>
      </div>
      <p v-if="issue" class="field-error" role="alert">{{ issue }}</p>
    </form>
    <div class="fields caption" v-if="!trash && library.type === '通用知识库'">
      <BulkMenu
        :library="library"
        :items="shown.filter((i) => selected.includes(i.id))"
        @clear="selected = []"
      />
      <button class="plain" @click="selected = shown.map((i) => i.id)">全选</button
      ><button v-if="library.type === '通用知识库'" class="plain" @click="selectPage('qa')">
        只选 QA 对
      </button>
      <template v-if="selected.length">
        已选 {{ selected.length }} 项
        <button class="text-action" @click="selected = []">取消选择</button></template
      >
    </div>
    <div class="folder-table">
      <table>
        <thead>
          <tr>
            <th>
              <input
                type="checkbox"
                aria-label="全选本页"
                :disabled="!shown.length"
                :checked="shown.length > 0 && shown.length === selected.length"
                :indeterminate="!!selected.length && selected.length < shown.length"
                @change="selected = selected.length === shown.length ? [] : shown.map((i) => i.id)"
              />
              <MoreMenu v-if="shown.length" label="选择范围" text>
                <template #trigger><ChevronDown /></template>
                <button @click="selected = shown.map((i) => i.id)">全选本页</button>
                <button @click="selectPage('invert')">反选本页</button>
                <button @click="selectPage('folder')">只选文件夹</button>
                <template v-if="library.type === '通用知识库'">
                  <button @click="selectPage('file')">只选文档</button>
                  <button @click="selectPage('qa')">只选 QA 对</button>
                </template>
                <button v-else @click="selectPage('table')">只选结构表</button>
              </MoreMenu>
            </th>
            <th>名称</th>
            <th>
              处理状态<button class="icon-btn" aria-label="刷新处理状态" @click="refresh">
                <RefreshCw />
              </button>
            </th>
            <th v-if="library.type !== '结构化知识库'">准入状态</th>
            <template v-for="(v, index) in columnNames" :key="v"
              ><th v-if="columns.includes(index)">
                <button v-if="index < 2" @click="order(index + 1)">
                  {{ v }} {{ Math.abs(sort) === index + 1 ? (sort > 0 ? '↑' : '↓') : '↕' }}</button
                ><template v-else>{{ v }}</template>
              </th></template
            >
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="i in shown" :key="i.id">
            <td>
              <input
                v-model="selected"
                type="checkbox"
                :value="i.id"
                :aria-label="'选择 ' + i.name"
              />
            </td>
            <td>
              <button
                class="plain"
                :disabled="i.state !== '使用中'"
                :data-kb-row="i.id"
                :title="i.name"
                @click="go(i)"
              >
                <component
                  :is="i.kind === 'folder' ? Folder : i.kind === 'qa' ? MessageSquare : FileText"
                  :size="16"
                /><span class="cut">{{ i.name }}</span></button
              ><small v-if="i.state === '已归档'"> 已归档</small>
            </td>
            <td>
              <TaskControl :item="i" :library="library" /><small
                class="field-error"
                v-if="stale(library, i)"
                >需重新处理</small
              >
            </td>
            <td v-if="library.type !== '结构化知识库'">
              <span class="tag-small">{{
                i.kind === 'folder' ? '—' : (i.versions?.at(-1)?.admission ?? '免准入')
              }}</span>
            </td>
            <template v-for="(value, index) in values(i)" :key="index"
              ><td v-if="columns.includes(index)">{{ value }}</td></template
            >
            <td>
              <button
                class="text-action"
                v-if="i.state !== '使用中' && i.access >= 5"
                @click="setLife('restore', i)"
              >
                恢复
              </button>
              <button
                v-if="trash && i.kind !== 'folder' && i.access >= 5"
                class="text-action danger"
                @click="purge(i.id)"
              >
                彻底移除
              </button>
              <MoreMenu v-else-if="i.access >= 4 && i.state === '使用中'" :label="i.name"
                ><button @click="openDialog('重命名', i)">重命名</button>
                <template v-if="i.access >= 5"
                  ><button @click="openDialog('权限', i)">权限</button
                  ><button @click="setLife('archive', i)">归档</button
                  ><button class="danger" @click="setLife('delete', i)">删除</button></template
                > </MoreMenu
              ><span v-else-if="i.state === '使用中'">—</span>
            </td>
          </tr>
        </tbody>
      </table>
      <StatePanel v-if="!rows.length" :text="trash ? '回收区为空' : '暂无匹配的目录项'" />
    </div>
    <Pager v-model="page" :size="10" :total="rows.length" />
    <CreateTable
      v-if="mode === '创建结构表' && library.level >= 4"
      :library="library"
      @done="finish"
      @close="mode = ''"
    />
    <RowImport
      v-if="mode === '批量导入 QA 对' && writable"
      :library="library"
      :parent="parent"
      @close="finish"
    />
    <ComposeDialog
      v-if="
        writable &&
        ['创建空白文档', '模板创建文档', '创建在线 Excel', '网页', '导入为在线文档'].includes(mode)
      "
      :library="library"
      :mode="mode"
      :parent="parent"
      @close="mode = ''"
      @done="finish"
    />
    <ImportDialog
      v-if="writable && mode.startsWith('上传')"
      :folder="mode === '上传文件夹'"
      :library="library"
      :parent="parent"
      @close="mode = ''"
      @done="finish"
    />
    <QaDialog
      v-if="writable && mode === '新建 QA 对'"
      :library="library"
      :parent="parent"
      @close="mode = ''"
      @done="router.push(root + '/' + $event + '/qa')"
    />
    <ConfirmBox
      v-if="mode === '彻底移除' && current"
      title="彻底移除"
      accept="确认移除"
      @close="mode = ''"
      @confirm="confirmPurge"
      >永久移除「{{ current.name }}」及其全部版本，无法恢复。</ConfirmBox
    >
    <AccessWindow
      v-if="dialog === '权限' && current && current.access >= 5"
      :library="library"
      :target="current"
      @close="dialog = ''"
    />
    <SurfaceLayer v-if="dialog && dialog !== '权限'" :title="dialog" @close="dialog = ''">
      <form class="stack" @submit.prevent="save">
        <input class="field" aria-label="名称" data-first placeholder="请输入名称" v-model="name" />
        <p v-if="s.error" class="field-error" role="alert">{{ s.notice }}</p>
        <button class="action solid" :disabled="s.busy">保存</button>
      </form>
    </SurfaceLayer>
    <Lifecycle
      v-if="lifecycle && current"
      :item="current"
      :library="library"
      :op="lifecycle"
      @close="lifecycle = undefined"
    />
  </div>
</template>
<style scoped>
.subtle .field {
  width: 158px;
}
th :deep([aria-label='选择范围']) {
  padding: 0;
  vertical-align: middle;
  border: none;
  background: transparent;
  width: 22px;
  min-height: 22px;
}
.folder-table {
  overflow: auto;
  border: 1px solid var(--line);
  border-radius: 12px;
}
table {
  width: 100%;
  border-spacing: 0;
  text-align: left;
  white-space: nowrap;
  font-size: 13px;
}
td,
th {
  padding: 9px 13px;
  border-bottom: 1px solid var(--line);
}
th {
  background: var(--aside);
  color: var(--muted);
  font-weight: 500;
}
tr:last-child td {
  border: 0;
}
td {
  height: 49px;
  background: white;
}
tr:hover td {
  background: var(--aside);
}
td:last-child,
th:last-child {
  position: sticky;
  right: 0;
  box-shadow: -6px 0 8px -7px #18181b44;
  text-align: center;
}
td:nth-child(2) {
  min-width: 190px;
}
td .cut {
  max-width: 235px;
}
#columns {
  width: 155px;
  margin: 0;
  inset: 110px 32px auto auto;
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 12px;
  box-shadow: 0 4px 16px #1112;
}
#columns label {
  display: block;
  padding: 5px;
}
</style>
