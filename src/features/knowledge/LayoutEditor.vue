<script setup lang="ts">
import { ref, computed } from 'vue'
import { useRouter } from 'vue-router'
import { Undo2, Redo2, ArrowUp, ArrowDown, Trash2, Plus } from 'lucide-vue-next'
import { widgets, grids, layouts, widget, type Layout, type Widget } from '../../domain/knowledge'
import { layoutError } from '../../domain/knowledgeCommands'
import { useLibrary, change } from './library'
import ConfirmBox from '../../ui/ConfirmBox.vue'
import { useDirtyGuard } from '../../ui/useDirtyGuard'
const { library, base, s } = useLibrary(),
  router = useRouter()
const revision = library.value!.revision
const initial = JSON.stringify(library.value!.layout)
const rows = ref<Layout[]>(JSON.parse(initial)),
  undo = ref<string[]>([]),
  redo = ref<string[]>([])
const snapshot = computed(() => JSON.stringify(rows.value)),
  published = ref(false),
  dirty = computed(() => !published.value && initial !== snapshot.value)
const { confirming, decide } = useDirtyGuard(dirty, () => {})
const row = ref(0),
  col = ref(0),
  index = ref(-1),
  stage = ref(''),
  error = ref(''),
  removeIndex = ref(-1)
const target = computed(() => rows.value[row.value]?.columns[col.value])
const selected = computed(() => target.value?.[index.value])
function select(r: number, c: number, i = -1) {
  row.value = r
  col.value = c
  index.value = i
}
function before() {
  undo.value.push(snapshot.value)
  redo.value = []
  error.value = ''
}
function historyMove(from: string[], to: string[]) {
  if (!from.length) return
  to.push(snapshot.value)
  rows.value = JSON.parse(from.pop()!)
  select(0, 0)
}
function append(style: number) {
  before()
  rows.value.push({ style, columns: grids[style].split(' ').map(() => []) })
  select(rows.value.length - 1, 0)
}
function add(kind: Widget['kind']) {
  for (const [r, layout] of rows.value.entries()) {
    for (const [c, column] of layout.columns.entries()) {
      const found = column.findIndex((w) => w.kind === kind)
      if (found >= 0) {
        select(r, c, found)
        return
      }
    }
  }
  if (!target.value) return
  before()
  target.value.push(widget(kind))
  index.value = target.value.length - 1
}
function move(delta: number) {
  before()
  const i = index.value
  if (i >= 0) {
    const [w] = target.value.splice(i, 1)
    target.value.splice(i + delta, 0, w)
    index.value += delta
  } else {
    const [r] = rows.value.splice(row.value, 1)
    row.value += delta
    rows.value.splice(row.value, 0, r)
  }
}
function relocate(id: string) {
  const [r, c] = id.split('-').map(Number)
  if (!id) return
  before()
  const [w] = target.value.splice(index.value, 1)
  select(r, c, rows.value[r].columns[c].length)
  target.value.push(w)
}
function remove() {
  if (selected.value) {
    before()
    target.value.splice(index.value, 1)
    index.value = -1
  } else if (rows.value[row.value].columns.flat().length) removeIndex.value = row.value
  else drop()
}
function drop() {
  before()
  rows.value.splice(row.value, 1)
  removeIndex.value = -1
  select(0, 0)
}
function configure(key: 'title' | 'limit', e: Event) {
  const value = (e.target as HTMLInputElement).value
  before()
  if (key === 'limit') selected.value.limit = Number(value)
  else selected.value.title = value
}
function request() {
  error.value = layoutError(rows.value)
  if (!error.value) stage.value = '发布主页'
}
function exit() {
  router.replace(base.value + '/home')
}
async function publish() {
  stage.value = ''
  if (await change(library.value!, { op: 'layout', layout: rows.value }, revision)) {
    published.value = true
    exit()
  } else error.value = s.notice
}
</script>
<template>
  <div class="kb editor">
    <header class="line">
      <h1>配置主页 · {{ library?.name }}</h1>
      <div class="fields">
        <button class="action" :disabled="!undo.length" @click="historyMove(undo, redo)">
          <Undo2 />撤销</button
        ><button class="action" :disabled="!redo.length" @click="historyMove(redo, undo)">
          <Redo2 />重做</button
        ><button class="action" @click="exit">取消</button
        ><button class="action primary" :disabled="!dirty || s.busy" @click="request">发布</button>
      </div>
    </header>
    <div class="workspace">
      <aside class="stack">
        <h2>布局</h2>
        <button class="action" v-for="(v, i) in layouts" :key="i" @click="append(i)">
          <Plus />{{ v }}
        </button>
        <h2>业务组件</h2>
        <button v-for="w in widgets" :key="w" class="action" :disabled="!target" @click="add(w)">
          {{ w }}
        </button>
      </aside>
      <section class="stack canvas">
        <p class="caption">选择一列后添加组件。选中组件可调整顺序和展示数量。</p>
        <div
          class="layout"
          v-for="(r, j) in rows"
          :key="j"
          :style="{ gridTemplateColumns: grids[r.style] }"
        >
          <div
            class="slot"
            v-for="(c, k) in r.columns"
            :key="k"
            :class="{ focus: row === j && col === k }"
            @click="select(j, k)"
          >
            <button class="caption" @click.stop="select(j, k)">
              {{ layouts[r.style] }} · 第 {{ k + 1 }} 列
            </button>
            <button
              v-for="(w, i) in c"
              :key="i"
              class="tile"
              :class="{ focus: row === j && col === k && index === i }"
              @click.stop="select(j, k, i)"
            >
              <strong>{{ w.title }}</strong>
              <p class="caption">
                {{ w.kind }} {{ w.kind === '快捷入口' ? '' : '· ' + w.limit + ' 条' }}
              </p>
            </button>
          </div>
        </div>
      </section>
      <aside class="stack">
        <h2>属性</h2>
        <template v-if="selected">
          <label class="label"
            >组件标题<input
              class="field"
              :value="selected.title"
              @change="configure('title', $event)"
          /></label>
          <label class="label" v-if="selected.kind !== '快捷入口'"
            >展示数量<input
              type="number"
              class="field"
              :value="selected.limit"
              @change="configure('limit', $event)"
          /></label>
          <select
            class="field"
            aria-label="移动到"
            value=""
            @change="relocate(($event.target as HTMLSelectElement).value)"
          >
            <option value="">移动到</option>
            <optgroup v-for="(r, j) in rows" :key="j" :label="'布局 ' + (j + 1)">
              <option v-for="(_, k) in r.columns" :key="k" :value="j + '-' + k">
                第 {{ k + 1 }} 列
              </option>
            </optgroup>
          </select>
        </template>
        <p v-else class="caption">选择画布元素后编辑配置</p>
        <div class="fields" v-if="target">
          <button class="action" :disabled="(selected ? index : row) === 0" @click="move(-1)">
            <ArrowUp />上移</button
          ><button
            class="action"
            :disabled="selected ? index === target.length - 1 : row === rows.length - 1"
            @click="move(1)"
          >
            <ArrowDown />下移</button
          ><button class="action" @click="remove"><Trash2 />移除</button>
        </div>
        <p class="field-error" v-if="error">{{ error }}</p>
      </aside>
    </div>
    <ConfirmBox v-if="stage" :title="stage" accept="确认发布" @confirm="publish" @close="stage = ''"
      >将 {{ rows.length }} 个布局、{{
        rows.flatMap((r) => r.columns.flat()).length
      }}
      个组件发布至「{{ library?.name }}」，所有有权访问的成员可见。</ConfirmBox
    >
    <ConfirmBox
      v-if="confirming"
      title="更改尚未保存"
      accept="放弃更改"
      cancel="继续编辑"
      @close="decide(false)"
      @confirm="decide(true)"
      >是否放弃本次主页配置？</ConfirmBox
    >
    <ConfirmBox
      v-if="removeIndex >= 0"
      title="移除布局"
      accept="确认移除"
      @confirm="drop"
      @close="removeIndex = -1"
      >此布局包含 {{ rows[removeIndex].columns.flat().length }} 个组件。</ConfirmBox
    >
  </div>
</template>
<style scoped>
header {
  height: 70px;
  padding: 0 24px;
  border-bottom: 1px solid var(--line);
}
.workspace {
  display: grid;
  grid-template-columns: 220px minmax(0, 1fr) 320px;
  min-height: calc(100vh - 70px);
}
aside,
.canvas {
  padding: 22px;
}
.canvas {
  background: var(--soft);
}
.layout {
  display: grid;
  gap: 12px;
}
.slot {
  background: white;
  min-width: 0;
  border: 1px dashed var(--line);
  border-radius: 12px;
  padding: 14px;
}
.tile {
  margin-top: 10px;
  min-height: 102px;
  background: var(--soft);
  padding: 16px;
  width: 100%;
  border-radius: 8px;
  text-align: left;
  overflow-wrap: anywhere;
}
.focus {
  outline: 2px solid var(--focus);
}
.tile.focus {
  background: var(--tint);
}
</style>
