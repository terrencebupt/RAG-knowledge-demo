<script setup lang="ts">
import { ref, computed, nextTick, watch } from 'vue'
import { useRouter } from 'vue-router'
import {
  Undo2,
  Redo2,
  ArrowUp,
  ArrowDown,
  Trash2,
  GripVertical,
  Plus,
  Columns3,
  ChevronRight,
  Check,
  PanelsTopLeft,
} from 'lucide-vue-next'
import { grids, layouts } from '../../domain/knowledge'
import {
  boardRow,
  kinds,
  tile,
  allTiles,
  boardIssue,
  normalize,
  changes,
  type Kind,
} from '../../domain/workbench'
import { profile } from '../../app/navigation'
import { useSession } from '../../application/session'
import { useDirtyGuard } from '../../ui/useDirtyGuard'
import ConfirmBox from '../../ui/ConfirmBox.vue'
import BoardBlock from './BoardBlock.vue'
import { useBoard } from './board'
const s = useSession(),
  router = useRouter(),
  tools = useBoard()
const base = ref(s.data!.board)
const initial = () => ({ rows: structuredClone(s.data!.board.rows), adopt: [] as string[] })
const draft = ref(initial()),
  original = ref(JSON.stringify(draft.value))
const rows = computed(() => draft.value.rows),
  items = computed(() => allTiles(rows.value))
const undo = ref<string[]>([]),
  redo = ref<string[]>([])
const r = ref(-1),
  c = ref(0),
  i = ref(-1),
  modal = ref(''),
  message = ref(''),
  published = ref(false)
const position = computed(() => rows.value[r.value]),
  column = computed(() => position.value?.columns[c.value]),
  selected = computed(() => column.value?.[i.value])
const current = computed(() => selected.value ?? position.value)
const previous = computed(() => allTiles(base.value.rows).find((w) => w.id === selected.value?.id))
const mismatch = computed(
  () =>
    previous.value &&
    selected.value?.limit === previous.value.limit &&
    previous.value.limit !== previous.value.shown,
)
const output = computed(() => normalize(rows.value, base.value.rows, draft.value.adopt))
const summary = computed(() => changes(base.value.rows, output.value))
const error = computed(() => boardIssue(rows.value))
const snapshot = computed(() => JSON.stringify(draft.value))
const dirty = computed(() => !published.value && original.value !== snapshot.value)
const conflict = computed(() => base.value.revision !== s.data!.board.revision)
const { confirming, decide } = useDirtyGuard(dirty, () => {})
const name = computed(() => s.data?.displayName || profile[s.role].name)
const title = ref<HTMLInputElement>(),
  number = ref<HTMLInputElement>()
const canvas = ref<HTMLElement>()
let field = ''
function select(row: number, col = 0, n = -1, reveal = false) {
  r.value = row
  c.value = col
  i.value = n
  field = ''
  if (reveal)
    void nextTick(() =>
      canvas.value?.querySelector('.chosen')?.scrollIntoView({ block: 'nearest' }),
    )
}
function locate(id: string) {
  for (const [a, row] of rows.value.entries()) {
    if (row.id === id) {
      select(a, 0, -1, true)
      return
    }
    for (const [b, col] of row.columns.entries()) {
      const n = col.findIndex((x) => x.id === id)
      if (n !== -1) {
        select(a, b, n, true)
        return
      }
    }
  }
  select(-1)
}
function before(key = '') {
  if (!key || field !== key) undo.value.push(snapshot.value)
  redo.value = []
  field = key
  message.value = ''
}
function moveHistory(from: string[], to: string[]) {
  if (!from.length) return
  const id = current.value?.id
  to.push(snapshot.value)
  draft.value = JSON.parse(from.pop()!)
  locate(id ?? '')
  message.value = ''
}
function append(style: number) {
  before()
  rows.value.push(boardRow(style))
  select(rows.value.length - 1, 0, -1, true)
}
function add(kind: Kind, row = r.value, col = c.value) {
  const old = items.value.find((w) => w.kind === kind)
  if (old) {
    locate(old.id)
    return
  }
  before()
  if (!rows.value.length) rows.value.push(boardRow(0))
  if (!rows.value[row]?.columns[col]) {
    row = 0
    col = 0
  }
  const list = rows.value[row].columns[col]
  list.push(tile(kind))
  select(row, col, list.length - 1, true)
}
function relocate(a: number, b: number) {
  if (!selected.value || !rows.value[a]?.columns[b] || (a === r.value && b === c.value)) return
  before()
  const [w] = column.value.splice(i.value, 1)
  rows.value[a].columns[b].push(w)
  select(a, b, rows.value[a].columns[b].length - 1, true)
}
function destination(e: Event) {
  const [a, b] = (e.target as HTMLSelectElement).value.split('-').map(Number)
  relocate(a, b)
}
function move(by: number) {
  before()
  if (selected.value) {
    const [w] = column.value.splice(i.value, 1)
    column.value.splice(i.value + by, 0, w)
    select(r.value, c.value, i.value + by, true)
  } else {
    const [row] = rows.value.splice(r.value, 1)
    rows.value.splice(r.value + by, 0, row)
    select(r.value + by, 0, -1, true)
  }
}
const drag = ref<Kind>(),
  dragId = ref('')
function drop(a: number, b: number) {
  if (drag.value) add(drag.value, a, b)
  else if (dragId.value) {
    locate(dragId.value)
    relocate(a, b)
  }
  drag.value = undefined
  dragId.value = ''
}
function remove() {
  if (!selected.value && position.value.columns.flat().length && modal.value !== '删除布局') {
    modal.value = '删除布局'
    return
  }
  before()
  const removed = selected.value
    ? [column.value.splice(i.value, 1)[0]]
    : rows.value.splice(r.value, 1)[0].columns.flat()
  draft.value.adopt = draft.value.adopt.filter((id) => !removed.some((w) => w.id === id))
  modal.value = ''
  select(i.value >= 0 ? r.value : -1)
}
function input(key: 'title' | 'limit', e: Event) {
  before(key)
  const value = (e.target as HTMLInputElement).value
  if (key === 'title') selected.value.title = value
  else selected.value.limit = value === '' ? 0 : Number(value)
}
function adopt() {
  before()
  const id = selected.value.id
  draft.value.adopt = draft.value.adopt.includes(id)
    ? draft.value.adopt.filter((a) => a !== id)
    : [...draft.value.adopt, id]
}
function setType(e: Event) {
  before()
  selected.value.defaultType = (e.target as HTMLSelectElement).value === 'space' ? 'space' : 'doc'
}
function exit() {
  router.replace('/workbench')
}
function request() {
  if (error.value) {
    locate(error.value.id)
    message.value = error.value.message
    void nextTick(() => (message.value.includes('标题') ? title.value : number.value)?.focus())
  } else if (!summary.value.length) message.value = '没有需要发布的更改'
  else modal.value = '发布工作台'
}
async function publish() {
  if (s.busy) return
  const ok = await s.act({
    kind: 'board',
    command: {
      op: 'publish',
      revision: base.value.revision,
      rows: rows.value,
      adopt: draft.value.adopt,
    },
  })
  modal.value = ''
  if (ok) {
    published.value = true
    exit()
  } else message.value = s.notice
}
function reload() {
  base.value = s.data!.board
  draft.value = initial()
  original.value = snapshot.value
  undo.value = []
  redo.value = []
  message.value = modal.value = ''
  select(-1)
}
function confirm() {
  if (modal.value === '删除布局') remove()
  else if (modal.value === '重新载入') reload()
  else void publish()
}
watch(conflict, () => {
  if (conflict.value && !s.busy) message.value = '工作台版本冲突，请重新载入核对'
})
</script>
<template>
  <div class="board-editor">
    <header>
      <PanelsTopLeft :size="18" />
      <h1>展示配置</h1>
      <span class="caption">{{ name }}的工作台</span>
      <div class="actions">
        <button class="action" :disabled="!undo.length" @click="moveHistory(undo, redo)">
          <Undo2 />撤销
        </button>
        <button class="action" :disabled="!redo.length" @click="moveHistory(redo, undo)">
          <Redo2 />重做
        </button>
        <button class="action" :disabled="s.busy" @click="exit">取消</button>
        <button class="action solid" :disabled="!dirty || s.busy" @click="request">发布</button>
      </div>
    </header>
    <div class="work">
      <aside class="palette">
        <h3>布局</h3>
        <button v-for="(label, j) in layouts" :key="j" class="tool" @click="append(j)">
          <span class="icon" :style="{ gridTemplateColumns: grids[j] }"
            ><i v-for="n in grids[j].split(' ').length" :key="n" /></span
          >{{ label }}<Plus :size="14" />
        </button>
        <h3>业务组件</h3>
        <button
          v-for="k in kinds"
          :key="k"
          class="tool"
          :aria-label="'添加' + k"
          draggable="true"
          @dragstart="drag = k"
          @dragend="drag = undefined"
          @click="add(k)"
        >
          <GripVertical :size="14" />{{ k
          }}<span v-if="items.some((w) => w.kind === k)" class="count">1</span
          ><Plus v-else :size="14" />
        </button>
        <h3>大纲　{{ rows.length + items.length }}</h3>
        <div class="outline" v-for="(row, a) in rows" :key="row.id">
          <button :class="{ active: r === a && !selected }" @click="select(a, 0, -1, true)">
            <ChevronRight :size="14" />{{ layouts[row.style] }} {{ a + 1 }}
          </button>
          <template v-for="(col, b) in row.columns" :key="b">
            <button
              v-for="(w, n) in col"
              :key="w.id"
              :class="{ active: w.id === selected?.id }"
              @click="select(a, b, n, true)"
            >
              {{ w.title || w.kind }}
            </button>
          </template>
        </div>
      </aside>
      <main class="canvas" ref="canvas">
        <div v-if="!rows.length" class="placeholder">添加布局或业务组件开始配置</div>
        <section
          v-for="(row, a) in rows"
          :key="row.id"
          class="canvas-row"
          :style="{ gridTemplateColumns: grids[row.style] }"
        >
          <div
            v-for="(col, b) in row.columns"
            :key="b"
            class="slot"
            :class="{ chosen: r === a && c === b && !selected }"
            @dragover.prevent
            @drop.stop.prevent="drop(a, b)"
            @click.self="select(a, b)"
          >
            <button class="column-name" @click="select(a, b)">
              <Columns3 :size="13" /> {{ layouts[row.style] }} {{ a + 1 }} · 第 {{ b + 1 }} 列
            </button>
            <div
              v-for="(w, n) in col"
              :key="w.id"
              class="component"
              :class="{ chosen: w.id === selected?.id }"
              @click="select(a, b, n)"
              tabindex="0"
              role="button"
              :aria-label="'选择' + w.kind"
              draggable="true"
              @dragstart="dragId = w.id"
              @dragend="dragId = ''"
              @keydown.enter="select(a, b, n)"
            >
              <div inert><BoardBlock :tools="tools" :tile="w" preview /></div>
            </div>
            <button v-if="!col.length" class="drop" @click="select(a, b)">
              选择此列或拖入组件
            </button>
          </div>
        </section>
      </main>
      <aside class="properties stack">
        <h3>属性配置</h3>
        <div class="placeholder" v-if="!current">选择画布元素后编辑配置</div>
        <template v-else>
          <strong>{{ selected?.kind ?? layouts[position.style] }}</strong>
          <template v-if="selected">
            <label
              >标题<input
                class="field"
                ref="title"
                :value="selected.title"
                @input="input('title', $event)"
                @blur="field = ''"
            /></label>
            <label v-if="selected.kind === '我的关注'"
              >默认显示<select class="field" :value="selected.defaultType" @change="setType">
                <option value="space">知识库</option>
                <option value="doc">文档</option>
              </select></label
            >
            <label v-if="selected.kind !== '快捷入口'"
              >显示数量<input
                class="field"
                ref="number"
                type="number"
                :value="selected.limit"
                @input="input('limit', $event)"
                @blur="field = ''"
            /></label>
            <div class="note" v-if="mismatch">
              <p>当前主屏最多显示 {{ previous?.shown }} 条</p>
              <label class="fields"
                ><input
                  type="checkbox"
                  :checked="draft.adopt.includes(selected.id)"
                  @change="adopt"
                />
                发布时采用此数量</label
              >
            </div>
            <label
              >所在列<select class="field" :value="r + '-' + c" @change="destination">
                <optgroup
                  v-for="(row, a) in rows"
                  :label="layouts[row.style] + ' ' + (a + 1)"
                  :key="row.id"
                >
                  <option v-for="(_, b) in row.columns" :key="b" :value="a + '-' + b">
                    布局 {{ a + 1 }} · 第 {{ b + 1 }} 列
                  </option>
                </optgroup>
              </select></label
            >
          </template>
          <div class="fields">
            <button class="action" :disabled="(selected ? i : r) <= 0" @click="move(-1)">
              <ArrowUp />上移
            </button>
            <button
              class="action"
              :disabled="selected ? i >= column.length - 1 : r >= rows.length - 1"
              @click="move(1)"
            >
              <ArrowDown />下移
            </button>
          </div>
          <button class="action danger" @click="remove">
            <Trash2 />删除{{ selected ? '组件' : '布局' }}
          </button>
        </template>
        <p class="field-error" v-if="message || error" role="alert">
          {{ message || error?.message }}
        </p>
        <button v-if="conflict" class="action" @click="modal = '重新载入'">重新载入核对</button>
      </aside>
    </div>
    <ConfirmBox
      v-if="modal"
      :title="modal"
      :accept="modal === '发布工作台' ? '确认发布' : modal === '删除布局' ? '确认删除' : '重新载入'"
      @close="!s.busy && (modal = '')"
      @confirm="confirm"
    >
      <p v-if="modal === '删除布局'">
        该布局包含 {{ position.columns.flat().length }} 个组件，将一起移除。可撤销此操作。
      </p>
      <p v-else-if="modal === '重新载入'">放弃当前草稿并载入最新发布版本？</p>
      <div v-else class="stack">
        <strong>仅更新{{ name }}的工作台</strong>
        <p class="fields" v-for="text in summary" :key="text"><Check :size="14" />{{ text }}</p>
      </div></ConfirmBox
    >
    <ConfirmBox
      v-if="confirming"
      title="放弃工作台更改"
      cancel="继续编辑"
      accept="放弃更改"
      @close="decide(false)"
      @confirm="decide(true)"
      >离开后，尚未发布的布局和组件修改将丢失。</ConfirmBox
    >
  </div>
</template>
<style scoped>
.board-editor {
  height: 100dvh;
  display: grid;
  grid-template-rows: 62px minmax(0, 1fr);
  min-width: 940px;
}
header {
  display: flex;
  align-items: center;
  gap: 10px;
  border-bottom: 1px solid var(--line);
  padding: 0 20px;
}
h1 {
  font-size: 18px;
  font-weight: 600;
}
header .actions {
  margin-left: auto;
}
.work {
  display: grid;
  grid-template-columns: 220px minmax(0, 1fr) 320px;
}
.work > aside,
.canvas {
  min-height: 0;
  overflow: auto;
}
.palette {
  padding: 14px 12px;
  border-right: 1px solid var(--line);
}
h3 {
  font-size: 15px;
  font-weight: 600;
}
.palette h3 {
  padding: 6px 8px;
}
.palette h3:not(:first-child) {
  border-top: 1px solid var(--line);
  margin-top: 10px;
  padding-top: 14px;
}
.tool,
.outline button {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 8px;
  border-radius: 7px;
  padding: 5px 8px;
  font-size: 13px;
  min-height: 30px;
}
.tool > :last-child {
  margin-left: auto;
  color: var(--muted);
}
.tool:hover,
.outline button:hover {
  background: var(--aside);
}
.icon {
  display: grid;
  width: 17px;
  height: 14px;
  gap: 2px;
}
.icon i {
  background: #d7e3ff;
  border: 1px solid #8fa8d4;
  border-radius: 2px;
}
.count {
  font-size: 12px;
  background: var(--subtle);
  padding: 0 6px;
  border-radius: 6px;
}
.outline button:not(:first-child) {
  padding-left: 30px;
}
.active {
  background: #f0f4ff;
  color: var(--accent);
}
.canvas {
  background: #f6f7fa;
  padding: 16px 20px;
  display: flex;
  flex-direction: column;
  gap: 18px;
}
.canvas-row {
  display: grid;
  gap: 10px;
}
.slot {
  min-width: 0;
  border: 1px dashed #c8d0df;
  padding: 8px;
  border-radius: 10px;
}
.column-name {
  color: var(--muted);
  font-size: 12px;
  padding: 2px 4px 6px;
}
.component {
  background: white;
  border-radius: 10px;
  border: 1px solid var(--line);
  margin-top: 6px;
  cursor: pointer;
}
.component:hover {
  border-color: #95addf;
}
.component [inert] {
  pointer-events: none;
}
.chosen {
  outline: 2px solid #4f76d9;
  outline-offset: 1px;
}
.drop {
  width: 100%;
  min-height: 84px;
  color: var(--muted);
  font-size: 13px;
}
.properties {
  padding: 20px;
  border-left: 1px solid var(--line);
}
.properties label:not(.fields) {
  display: grid;
  gap: 7px;
}
.note {
  border-radius: 10px;
  padding: 12px;
  background: #f1f5ff;
  color: var(--accent);
  font-size: 13px;
}
.note p {
  margin-bottom: 8px;
}
.placeholder {
  margin: auto;
  text-align: center;
  color: var(--muted);
}
.danger {
  color: #b5283e;
}
</style>
