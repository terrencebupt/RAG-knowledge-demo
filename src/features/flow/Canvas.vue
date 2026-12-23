<script setup lang="ts">
import { computed, ref, onMounted, onBeforeUnmount, nextTick } from 'vue'
import {
  Plus,
  Moon,
  Sun,
  Map as MapIcon,
  Minus,
  Scan,
  LocateFixed,
  Ellipsis,
  AlertCircle,
  Check,
  Undo2,
  Redo2,
  GitFork,
} from 'lucide-vue-next'
import { titles, type Graph, type Edge, type Node } from '../../domain/pipeline'
import { order, type Issue } from '../../domain/graph'
import { icons } from './studio'
const p = defineProps<{
  graph: Graph
  active: string
  panel: boolean
  issues: Issue[]
  readonly: boolean
  undo: boolean
  redo: boolean
}>()
const emit = defineEmits<{
  select: [id: string]
  configure: []
  menu: [id: string]
  insert: [edge: Edge]
  links: []
  undo: []
  redo: []
}>()
const dark = ref(false),
  mapVisible = ref(true)
const board = ref<HTMLDivElement>(),
  scale = ref(1),
  x = ref(0),
  y = ref(42),
  width = ref(800),
  height = ref(660)
const layout = computed(() => {
  const loc = new Map<string, { x: number; y: number }>()
  const { sorted } = order(p.graph)
  const levels = new Map<number, string[]>()
  for (const n of sorted) {
    const level = Math.max(
      0,
      ...p.graph.edges.filter((e) => e.to === n.id).map((e) => loc.get(e.from)!.y + 170),
    )
    loc.set(n.id, { x: 0, y: level })
    levels.set(level, [...(levels.get(level) ?? []), n.id])
  }
  for (const [top, ids] of levels)
    ids.forEach((id, i) => loc.set(id, { x: (i - (ids.length - 1) / 2) * 364, y: top }))
  p.graph.nodes.forEach((n, i) => {
    if (!loc.has(n.id)) loc.set(n.id, { x: 0, y: i * 170 })
  })
  return loc
})
const pos = (id: string) => layout.value.get(id) ?? { x: 0, y: 0 }
const bounds = computed(() => ({
  h: Math.max(...[...layout.value.values()].map((a) => a.y)) + 102,
  w: Math.max(...[...layout.value.values()].map((a) => Math.abs(a.x))) * 2 + 326,
}))
const mini = computed(() => Math.min(90 / bounds.value.w, 144 / bounds.value.h))
const area = computed(() => Math.max(320, width.value - (p.panel ? 482 : 0)))
// 窄画布保留小地图所需的左侧空间；缩放到全图或放大到无法容纳时仍以画布中心定位。
const origin = computed(() => {
  const center = area.value / 2
  const margin = center - (bounds.value.w * scale.value) / 2
  const mapRight = 20 + 112
  const shift = Math.max(0, Math.min(mapRight + 12 - margin, margin - 12))
  return center + shift + x.value
})
const paths = computed(() =>
  p.graph.edges.map((edge) => {
    const a = pos(edge.from),
      b = pos(edge.to),
      mid = (a.y + 102 + b.y) / 2
    return {
      edge,
      x: (a.x + b.x) / 2,
      y: mid,
      d: `M ${a.x} ${a.y + 102} C ${a.x} ${mid} ${b.x} ${mid} ${b.x} ${b.y}`,
    }
  }),
)
function zoom(d: number) {
  const next = Math.round(Math.max(0.2, Math.min(1.6, scale.value + d)) * 100) / 100
  x.value *= next / scale.value
  y.value = height.value / 2 + ((y.value - height.value / 2) * next) / scale.value
  scale.value = next
}
function fit() {
  scale.value = Math.min(
    1,
    (height.value - 56) / bounds.value.h,
    (area.value - 60) / bounds.value.w,
  )
  x.value = 0
  y.value = 28
}
function focus(id: string) {
  if (scale.value < 0.46) scale.value = 0.8
  const a = pos(id)
  x.value = -a.x * scale.value
  y.value = height.value * 0.38 - a.y * scale.value
  nextTick(() =>
    board.value
      ?.querySelector<HTMLElement>('[data-node="' + CSS.escape(id) + '"]')
      ?.focus({ preventScroll: true }),
  )
}
function jump(id: string) {
  emit('select', id)
  focus(id)
}
function select(n: Node) {
  const id = n.id
  emit('select', id)
  if (!p.readonly && (n.kind === 'blank' || n.kind === 'start')) emit('configure')
  const a = pos(id)
  if (Math.abs(x.value + a.x * scale.value) > area.value / 2 - 170) focus(id)
}
let drag: { x: number; y: number } | undefined
function start(e: PointerEvent) {
  if ((e.target as HTMLElement).closest('button,.step,.mini,.tools') || e.button) return
  board.value!.setPointerCapture(e.pointerId)
  drag = { x: e.clientX - x.value, y: e.clientY - y.value }
}
function move(e: PointerEvent) {
  if (drag) {
    x.value = e.clientX - drag.x
    y.value = e.clientY - drag.y
  }
}
function wheel(e: WheelEvent) {
  if (e.ctrlKey || e.metaKey) zoom(e.deltaY > 0 ? -0.1 : 0.1)
  else {
    x.value -= e.deltaX
    y.value -= e.deltaY
  }
}
function describe(n: Node) {
  const input = p.graph.nodes.findIndex((v) => v.id === n.input?.source)
  const source =
    n.input?.source === 'system'
      ? '今天'
      : n.input?.source === 'variables'
        ? '流程变量'
        : n.input
          ? input < 0
            ? '引用已失效'
            : '#' + (input + 1) + ' · ' + n.input.type
          : ''
  switch (n.kind) {
    case 'upload':
      return (n.formats.join(' / ') || '未选格式') + ' · ' + (n.options.maxMB ?? 1024) + ' MB'
    case 'timer':
      return n.at || '待设置时间'
    case 'event':
      return '本地事件 · X'
    case 'clean':
      return (
        n.options.mode +
        (n.options.mode === '内容审核'
          ? ' · ' + (n.options.sensitive?.length ?? 13) + ' 种脱敏类型'
          : '') +
        '　' +
        source
      )
    case 'parse':
      return n.parsers.map((v) => v.format).join(' / ') + '　' + source
    case 'split':
      return (
        n.options.mode +
        ' · ' +
        n.options.length +
        ' ' +
        n.options.unit +
        ' · 重叠 ' +
        n.options.overlap
      )
    case 'parallel':
      return '路径 A / 路径 B'
    case 'route':
      return (n.options.method ?? 'PDF') + ' / 其他'
    case 'branch':
      return '命中 / 默认'
    case 'end':
      return '流程完成'
    case 'blank':
    case 'start':
      return '点击选择'
    default:
      return source || titles[n.kind]
  }
}
let observer: ResizeObserver
onMounted(() => {
  observer = new ResizeObserver(([v]) => {
    width.value = v.contentRect.width
    height.value = v.contentRect.height
  })
  observer.observe(board.value!)
})
onBeforeUnmount(() => observer?.disconnect())
defineExpose({ focus })
</script>
<template>
  <div
    class="stage"
    :class="{ dark }"
    ref="board"
    @pointerdown="start"
    @pointermove="move"
    @pointerup="drag = undefined"
    @pointercancel="drag = undefined"
    @wheel.prevent="wheel"
    :style="{ backgroundPosition: origin + 'px ' + y + 'px' }"
  >
    <div
      class="world9"
      :style="{ transform: 'translate(' + origin + 'px,' + y + 'px) scale(' + scale + ')' }"
    >
      <svg width="1" height="1" style="overflow: visible; position: absolute; pointer-events: none">
        <path
          v-for="v in paths"
          :key="v.d"
          :d="v.d"
          fill="none"
          stroke="#a8b6d2"
          stroke-width="1.7"
        />
      </svg>
      <div
        v-for="(v, i) in paths"
        :key="i"
        class="edge"
        :style="{ left: v.x + 'px', top: v.y + 'px' }"
      >
        <small v-if="v.edge.path">{{ v.edge.path }}</small>
        <button
          v-if="!readonly"
          :aria-label="'插入动作 ' + (i + 1)"
          @click="emit('insert', v.edge)"
        >
          <Plus :size="16" />
        </button>
      </div>
      <div
        v-for="(n, i) in graph.nodes"
        :key="n.id"
        class="step"
        :class="{ selected: active === n.id, blank: ['blank', 'start'].includes(n.kind) }"
        :style="{ top: pos(n.id).y + 'px', left: pos(n.id).x - 163 + 'px' }"
      >
        <button
          class="node-body"
          :data-node="n.id"
          :aria-label="'节点 ' + (i + 1) + ' ' + n.name"
          @click="select(n)"
          @keydown.down.prevent="jump(graph.nodes[Math.min(i + 1, graph.nodes.length - 1)].id)"
          @keydown.up.prevent="jump(graph.nodes[Math.max(0, i - 1)].id)"
        >
          <span class="symbol" :class="n.kind"><component :is="icons[n.kind]" /></span>
          <span class="cut"
            ><strong>{{ i + 1 }}. {{ n.name }}</strong
            ><small class="cut">{{ describe(n) }}</small></span
          >
        </button>
        <button
          v-if="!readonly && n.kind !== 'end' && i"
          class="icon-btn more-node"
          :aria-label="'节点操作 ' + (i + 1)"
          @click="emit('menu', n.id)"
        >
          <Ellipsis />
        </button>
        <AlertCircle
          v-if="issues.some((r) => r.id === n.id)"
          class="danger indicator"
          :size="15"
        /><Check v-else class="indicator" color="#269777" :size="15" />
      </div>
    </div>
    <div class="mini" v-show="mapVisible" aria-label="小地图">
      <div
        class="region"
        :style="{
          width: (area / scale) * mini + 'px',
          height: (height / scale) * mini + 'px',
          left: 55 - (origin / scale) * mini + 'px',
          top: 10 - (y / scale) * mini + 'px',
        }"
      ></div>
      <button
        v-for="(n, i) in graph.nodes"
        :key="n.id"
        :title="n.name"
        :aria-label="'定位节点 ' + (i + 1)"
        :class="{ here: active === n.id }"
        :style="{
          top: 10 + pos(n.id).y * mini + 'px',
          left: 55 + (pos(n.id).x - 163) * mini + 'px',
          width: 326 * mini + 'px',
          height: Math.max(3, 102 * mini) + 'px',
        }"
        @click="jump(n.id)"
      ></button>
    </div>
    <div class="tools line" :style="{ maxWidth: area - 28 + 'px' }">
      <button class="icon-btn" aria-label="缩小" :disabled="scale <= 0.2" @click="zoom(-0.1)">
        <Minus /></button
      ><small>{{ Math.round(scale * 100) }}%</small
      ><button class="icon-btn" aria-label="放大" :disabled="scale >= 1.6" @click="zoom(0.1)">
        <Plus />
      </button>
      <button class="icon-btn" aria-label="适应画布" title="适应画布" @click="fit"><Scan /></button
      ><button class="icon-btn" aria-label="定位选中" title="定位选中" @click="focus(active)">
        <LocateFixed />
      </button>
      <button
        class="icon-btn"
        :aria-label="mapVisible ? '隐藏小地图' : '显示小地图'"
        title="切换小地图"
        @click="mapVisible = !mapVisible"
      >
        <MapIcon />
      </button>
      <button
        class="icon-btn"
        :aria-label="dark ? '浅色画布' : '深色画布'"
        title="切换画布主题"
        @click="dark = !dark"
      >
        <Sun v-if="dark" /><Moon v-else />
      </button>
      <template v-if="!readonly"
        ><i /><button
          class="icon-btn"
          aria-label="撤销"
          title="撤销"
          :disabled="!undo"
          @click="emit('undo')"
        >
          <Undo2 /></button
        ><button
          class="icon-btn"
          aria-label="重做"
          title="重做"
          :disabled="!redo"
          @click="emit('redo')"
        >
          <Redo2 /></button
        ><button class="action" @click="emit('links')"><GitFork />连线</button></template
      >
    </div>
  </div>
</template>
<style scoped>
.stage {
  position: absolute;
  inset: 0;
  overflow: hidden;
  background-color: #f7f9fc;
  background-image: radial-gradient(#d5dce8 0.9px, transparent 1px);
  background-size: 18px 18px;
  cursor: grab;
  touch-action: none;
  user-select: none;
}
.stage:active {
  cursor: grabbing;
}
.world9 {
  position: absolute;
  transform-origin: 0 0;
}
.step {
  position: absolute;
  background: white;
  width: 326px;
  height: 102px;
  border: 1px solid #dbe1ec;
  border-radius: 14px;
  box-shadow: 0 3px 9px #17296108;
}
.step:hover,
.step.selected {
  border-color: #6288e9;
  box-shadow:
    0 0 0 2px #5176ed1c,
    0 5px 12px #314f8310;
}
.blank {
  border-style: dashed;
}
.step:after,
.step:before {
  content: '';
  position: absolute;
  left: calc(50% - 4px);
  width: 6px;
  height: 6px;
  border: 1px solid #abbad6;
  background: white;
  border-radius: 50%;
}
.step:after {
  bottom: -5px;
}
.step:before {
  top: -5px;
}
.node-body {
  display: flex;
  text-align: left;
  gap: 13px;
  padding: 22px 44px 10px 17px;
  width: 100%;
  height: 100%;
  border-radius: 14px;
}
.node-body strong {
  display: block;
  font-weight: 600;
  font-size: 15px;
  overflow: hidden;
  text-overflow: ellipsis;
  line-height: 24px;
}
.node-body small {
  display: block;
  color: #6d7589;
  margin-top: 10px;
  font-size: 13px;
}
.more-node,
.indicator {
  position: absolute;
  right: 10px;
  top: 13px;
}
.indicator {
  top: auto;
  bottom: 19px;
  right: 19px;
}
.edge {
  position: absolute;
  transform: translate(-50%, -50%);
  z-index: 1;
}
.edge small {
  position: absolute;
  right: 34px;
  white-space: nowrap;
  background: #f7f9fc;
  color: var(--muted);
}
.edge button {
  display: grid;
  place-items: center;
  border: 1px solid #bac9e4;
  color: var(--blue);
  background: white;
  width: 24px;
  height: 24px;
  border-radius: 50%;
}
.edge button:hover {
  background: var(--blue);
  color: white;
}
.tools,
.mini {
  position: absolute;
  bottom: 20px;
  left: 20px;
  background: white;
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 6px;
  gap: 4px;
  box-shadow: 0 3px 14px #24345f0c;
  cursor: default;
}
.tools i {
  width: 1px;
  height: 18px;
  background: var(--line);
}
.tools small {
  width: 38px;
  text-align: center;
}
.mini {
  width: 112px;
  height: 166px;
  bottom: 78px;
  overflow: hidden;
}
.mini button {
  position: absolute;
  background: #b8c6dd;
  border-radius: 2px;
}
.mini .here,
.mini button:hover {
  background: var(--blue);
}
.region {
  position: absolute;
  background: #345bd111;
  border: 1px solid #7da5fd;
  border-radius: 3px;
}
.tools {
  flex-wrap: wrap;
}
.stage.dark {
  background-color: #20283a;
  background-image: radial-gradient(#43516c 1px, transparent 1px);
}
.dark .step {
  background: #303c55;
  color: #fff;
  border-color: #61728e;
}
.dark .step.selected {
  border-color: #92b5ff;
}
.dark .node-body small {
  color: #d6e1fa;
}
</style>
