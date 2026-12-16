<script setup lang="ts">
import { computed, ref } from 'vue'
import { steps, edges, validate, type Step } from '../domain/flow'
import { Plus, Minus, Undo2, GripVertical, ArrowDown, Trash2, Workflow } from 'lucide-vue-next'
import { useSession } from '../application/session'
const session = useSession()
const nodes = ref<Step[]>(structuredClone(steps)),
  history = ref<{ nodes: Step[]; loop: boolean; focus: number }[]>([])
const board = ref<HTMLElement>()
const focus = ref(4),
  scale = ref(1),
  offset = ref(22),
  x = ref(0),
  loop = ref(false)
const links = computed(() => edges(nodes.value, loop.value))
const error = computed(() => validate(nodes.value, links.value))
const active = computed(() => nodes.value.find((n) => n.id === focus.value)!)
let counter = 14
function pos(id: number) {
  const i = nodes.value.findIndex((n) => n.id === id),
    b = nodes.value.findIndex((n) => n.id === 8)
  return { x: id === 7 ? -152 : id === 8 ? 152 : 0, y: (i - (i >= b ? 1 : 0)) * 122 }
}
function line([from, to]: [number, number]) {
  const a = pos(from),
    b = pos(to),
    mid = (a.y + 72 + b.y) / 2
  return `M ${a.x} ${a.y + 72} C ${a.x} ${mid} ${b.x} ${mid} ${b.x} ${b.y}`
}
function jump(id: number) {
  focus.value = id
  offset.value = 140 - pos(id).y * scale.value
  x.value = 0
}
function zoom(d: number) {
  const n = Math.min(1.6, Math.max(0.4, scale.value + d))
  const center = (board.value?.clientHeight ?? 500) / 2
  offset.value = center - ((center - offset.value) * n) / scale.value
  x.value *= n / scale.value
  scale.value = n
}
let drag: { x: number; y: number } | null = null
function down(e: PointerEvent) {
  if ((e.target as Element).closest('button')) return
  ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
  drag = { x: e.clientX - x.value, y: e.clientY - offset.value }
}
function before() {
  history.value.push({
    nodes: JSON.parse(JSON.stringify(nodes.value)),
    loop: loop.value,
    focus: focus.value,
  })
}
function undo() {
  const prev = history.value.pop()
  if (prev) {
    nodes.value = prev.nodes
    loop.value = prev.loop
    jump(prev.focus)
  }
}
const fixed = [1, 6, 7, 8, 13]
function edit(op: string) {
  before()
  const i = nodes.value.indexOf(active.value)
  if (op === 'insert') {
    const n = { id: counter++, name: '文本处理' }
    nodes.value.splice(i + 1, 0, n)
    jump(n.id)
  }
  if (op === 'move') {
    const [node] = nodes.value.splice(i, 1)
    nodes.value.splice(i + 1, 0, node)
    jump(node.id)
  }
  if (op === 'delete') {
    nodes.value.splice(i, 1)
    jump(nodes.value[i - 1].id)
  }
  if (op === 'cycle') loop.value = true
  if (op === 'cross') {
    nodes.value.find((n) => n.id === 7)!.output = 'JSON'
    nodes.value.find((n) => n.id === 9)!.ref = [7, 'JSON']
    jump(9)
  }
}
</script>
<template>
  <div class="heading">
    <div>
      <h1>资料入库</h1>
      <p>流程画布　/　{{ nodes.length }} 个节点　·　临时验证草稿</p>
    </div>
    <div class="row">
      <button @click="undo" :disabled="!history.length"><Undo2 />撤销</button
      ><button
        class="primary"
        :disabled="!!error || session.role !== 'a'"
        @click="session.notify('校验通过，模拟发布可用')"
      >
        发布检查
      </button>
    </div>
  </div>
  <div v-if="session.role === 'a'" class="grid flow">
    <div
      class="board"
      ref="board"
      @pointerdown="down"
      @pointermove="drag && ((x = $event.clientX - drag.x), (offset = $event.clientY - drag.y))"
      @pointerup="drag = null"
      @pointercancel="drag = null"
      @wheel.prevent="offset -= $event.deltaY"
    >
      <div
        class="world"
        :style="{ transform: 'translate(' + x + 'px,' + offset + 'px) scale(' + scale + ')' }"
      >
        <svg width="1" height="1" style="overflow: visible; position: absolute">
          <path
            v-for="e in links"
            :key="e.join()"
            :d="line(e)"
            fill="none"
            stroke="#91aacd"
            stroke-width="2"
          />
        </svg>
        <button
          v-for="n in nodes"
          :key="n.id"
          class="node"
          :data-node="n.id"
          :class="{ selected: focus === n.id }"
          :style="{ left: pos(n.id).x - 119 + 'px', top: pos(n.id).y + 'px' }"
          @click="focus = n.id"
        >
          <Workflow /><span
            >{{ n.name
            }}<small>{{
              n.ref ? '引用 #' + n.ref.join(' · ') : n.output || '节点 ' + n.id
            }}</small></span
          ><GripVertical />
        </button>
      </div>
      <div class="zoom row">
        <button aria-label="缩小" @click="zoom(-0.2)"><Minus /></button
        >{{ Math.round(scale * 100) }}%<button aria-label="放大" @click="zoom(0.2)">
          <Plus />
        </button>
      </div>
      <div class="map">
        <button
          v-for="n in nodes"
          :key="n.id"
          :class="{ current: focus === n.id }"
          :style="{
            left: 38 + pos(n.id).x * 0.15 + 'px',
            top: 9 + pos(n.id).y * Math.min(0.11, 166 / pos(13).y) + 'px',
          }"
          :aria-label="'定位节点 ' + n.id"
          @click="jump(n.id)"
        ></button>
      </div>
    </div>
    <div class="stack">
      <section>
        <h2>
          {{ active.name }} <small>#{{ focus }}</small>
        </h2>
        <p>输入来源　{{ active.ref ? '节点 ' + active.ref.join(' · ') : '当前路径' }}</p>
        <div class="row wrap">
          <button :disabled="[6, 7, 13].includes(focus)" @click="edit('insert')">
            <Plus />插入
          </button>
          <button
            :disabled="
              fixed.includes(focus) || [6, 13].includes(nodes[nodes.indexOf(active) + 1]?.id)
            "
            @click="edit('move')"
          >
            <ArrowDown />下移
          </button>
          <button :disabled="fixed.includes(focus)" @click="edit('delete')"><Trash2 />删除</button>
        </div>
      </section>
      <section>
        <h2>引用校验</h2>
        <div class="result" v-for="n in nodes.filter((item) => item.ref)" :key="n.id">
          <button class="link" @click="jump(n.id)">#{{ n.id }} ← #{{ n.ref?.join(' · ') }}</button>
        </div>
        <p :class="{ invalid: error }" data-testid="validation">
          {{ error || '节点与上游引用正常' }}
        </p>
        <div class="row wrap">
          <button @click="edit('cycle')">添加循环</button
          ><button :disabled="!nodes.some((n) => n.id === 9)" @click="edit('cross')">
            跨分支引用
          </button>
        </div>
      </section>
    </div>
  </div>
  <section v-else>请切换至维护者查看画布。</section>
</template>
