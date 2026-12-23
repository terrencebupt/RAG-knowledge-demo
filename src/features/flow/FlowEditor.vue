<script setup lang="ts">
import { computed, ref, watch, nextTick, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  ArrowLeft,
  History,
  Users,
  Play,
  ListChecks,
  Settings2,
  X,
  ScrollText,
  AlertCircle,
  ChevronRight,
  CheckCircle2,
  Trash2,
} from 'lucide-vue-next'
import {
  copy,
  emptyGraph,
  identity,
  current,
  same,
  differences,
  titles,
  node,
  optionTerms,
  destinations,
  outputs,
  triggers,
  fieldName,
  type Graph,
  type Edge,
  type Kind,
  type Release,
  type Node,
} from '../../domain/pipeline'
import {
  check,
  consumers,
  edgeName,
  insert,
  removeNode,
  connectError,
  duplicate,
  order,
  type Issue,
} from '../../domain/graph'
import { simulate, scenarios, sampleInput, type Result } from '../../domain/flowPreview'
import { useDirtyGuard } from '../../ui/useDirtyGuard'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
import ConfirmBox from '../../ui/ConfirmBox.vue'
import ActionPicker from './ActionPicker.vue'
import { branches, describeAction } from '../../domain/flowCatalog'
import { useStudio, icons, person, runPath } from './studio'
import { allows } from '../../domain/flowAccess'
import FlowMembers from './FlowMembers.vue'
import Canvas from './Canvas.vue'
import NodeForm from './NodeForm.vue'
const { s, studio, admin, act, scope } = useStudio(),
  router = useRouter(),
  route = useRoute()
const fresh = route.params.flowId === 'new',
  id = fresh ? crypto.randomUUID() : String(route.params.flowId),
  readonly = route.path.startsWith('/flow/view/')
const flow = computed(() => studio.value.flows.find((f) => f.id === id))
const live = computed(() => flow.value && current(flow.value))
const revision = ref(flow.value?.revision ?? 0)
const reviewing =
  readonly &&
  !!flow.value &&
  allows(flow.value, s.role, 'publish') &&
  !allows(flow.value, s.role, 'edit')
const graph = ref<Graph>(
  copy((readonly && !reviewing ? live.value?.graph : flow.value?.draft) ?? emptyGraph()),
)
const serialize = computed(() => JSON.stringify(graph.value)),
  baseline = ref(serialize.value)
const dirty = computed(() => !readonly && baseline.value !== serialize.value)
const issues = computed(() => check(graph.value, scope.value))
const active = ref(graph.value.nodes[0].id),
  panel = ref(''),
  tab = ref('配置'),
  modal = ref(''),
  error = ref(''),
  local = ref(''),
  fault = ref('正常')
const index = computed(() => graph.value.nodes.findIndex((n) => n.id === active.value)),
  selected = computed(() => graph.value.nodes[index.value])
const canvas = ref<InstanceType<typeof Canvas>>(),
  area = ref<HTMLDivElement>()
const { confirming, decide } = useDirtyGuard(dirty, () => {})
const old = ref<string[]>([]),
  future = ref<string[]>([])
let restoring = false
watch(
  serialize,
  (_, prev) => {
    if (restoring || readonly) return
    old.value.push(prev)
    if (old.value.length > 80) old.value.shift()
    future.value = []
  },
  { flush: 'pre' },
)
function select(key: string) {
  active.value = key
  panel.value = '节点'
  tab.value = '配置'
  nextTick(() => area.value?.scrollTo(0, 0))
}
function locate(key: string) {
  select(key)
  canvas.value?.focus(key)
}
function replace(g: Graph) {
  restoring = true
  graph.value = g
  if (!selected.value) active.value = g.nodes[0].id
  nextTick(() => {
    restoring = false
    canvas.value?.focus(active.value)
  })
}
function undo(back: boolean) {
  const before = back ? old.value : future.value,
    after = back ? future.value : old.value
  if (!before.length) return
  after.push(serialize.value)
  replace(JSON.parse(before.pop()!))
  panel.value = '节点'
  tab.value = '配置'
}
function closePanel() {
  panel.value = ''
  canvas.value?.focus(active.value)
}
function back() {
  if (history.state.back?.split('?')[0] === '/flow') router.back()
  else router.replace('/flow')
}
function show(name: string) {
  local.value = ''
  modal.value = name
}
const conflict = computed(() => !!flow.value && flow.value.revision !== revision.value)
function reload() {
  if (!flow.value) return
  replace(copy(flow.value.draft))
  baseline.value = serialize.value
  revision.value = flow.value.revision
  old.value = []
  future.value = []
  error.value = modal.value = ''
  test.value = undefined
}
function addVariable() {
  const variables = (graph.value.variables ??= [])
  variables.push({ id: crypto.randomUUID(), name: '', value: '' })
}
function focusProblem(i: Issue) {
  if (i.field === 'variables') {
    show('流程变量')
    return
  }
  if (i.id) locate(i.id)
  if (i.field === 'edges') {
    show('管理连线')
    return
  }
  nextTick(() => {
    const el = document.querySelector<HTMLElement>('[data-field="' + i.field + '"]')
    const field = el?.matches('input,button,select,textarea')
      ? el
      : el?.querySelector<HTMLElement>('input,button,select,textarea')
    field?.scrollIntoView({ block: 'center' })
    field?.focus({ preventScroll: true })
  })
}
function examine() {
  panel.value = '检查单'
  nextTick(() => area.value?.scrollTo(0, 0))
}
function normalize() {
  graph.value.name = graph.value.name.trim()
  for (const n of graph.value.nodes)
    if (n.kind === 'label') n.options.terms = optionTerms(n.options.terms).join('，')
}
async function save(publish = false) {
  if (s.busy || readonly) return
  normalize()
  error.value = identity(graph.value)
  if (error.value) {
    focusProblem(issues.value.find((i) => i.field === 'name' || i.field === 'description')!)
    return
  }
  const snapshot = serialize.value
  if (dirty.value || fresh || conflict.value) {
    if (
      !(await act({
        op: 'save',
        id,
        revision: revision.value,
        graph: JSON.parse(snapshot),
        fault: fault.value === '保存失败',
      }))
    ) {
      error.value = s.notice
      return
    }
    revision.value = flow.value!.revision
    baseline.value = snapshot
    if (fresh) {
      await router.replace({ path: '/flow/add/' + id, state: { publish } })
      return
    }
    if (dirty.value) return
  }
  if (publish) preparePublish()
}
const version = computed(() => (live.value?.n ?? 0) + 1)
function preparePublish() {
  if (issues.value.length) {
    examine()
    return
  }
  if (same(live.value?.graph, graph.value)) {
    error.value = '当前内容已发布，无新更改'
    return
  }
  show('发布流程')
}
onMounted(() => {
  const key = route.query.node
  if (typeof key === 'string') {
    if (graph.value.nodes.some((n) => n.id === key && n.kind === route.query.kind)) locate(key)
    else error.value = '原节点已删除或替换，历史记录保留'
  }
  if (history.state.publish) {
    history.replaceState({ ...history.state, publish: false }, '')
    preparePublish()
  }
})
async function publish() {
  if (s.busy || dirty.value) return
  if (await act({ op: 'publish', id, revision: revision.value, fault: fault.value })) {
    revision.value = flow.value!.revision
    modal.value = ''
    if (fault.value === '响应超时') {
      historyVersion.value = live.value
      show('历史版本')
      return
    }
    back()
  } else local.value = s.notice
}
const historyVersion = ref<Release>()
function historyList() {
  historyVersion.value = live.value
  show('历史版本')
}
function recover() {
  graph.value = copy(historyVersion.value!.graph)
  modal.value = ''
  locate(graph.value.nodes[0].id)
  s.notify('已恢复到编辑区，保存后生效为草稿')
}
const edge = ref<Edge>(),
  newKind = ref<Kind>('blank'),
  moveIndex = ref(0)
const moveEdges = computed(() =>
  graph.value.edges.filter((e) => e.from !== active.value && e.to !== active.value),
)
const outgoing = computed(() => graph.value.edges.filter((e) => e.from === active.value))
const linear = computed(
  () =>
    outgoing.value.length === 1 &&
    graph.value.edges.filter((e) => e.to === active.value).length === 1,
)
function menu(key: string) {
  select(key)
  moveIndex.value = 0
  show('节点操作')
}
function pick(at?: Edge) {
  edge.value = at
  show(!at && index.value === 0 ? '选择触发方式' : '选择执行动作')
}
const dependents = computed(() =>
  consumers(graph.value, active.value).map(
    (n) => '#' + (graph.value.nodes.indexOf(n) + 1) + ' ' + n.name,
  ),
)
function choose(k: Kind) {
  newKind.value = k
  if (edge.value) {
    const key = insert(graph.value, edge.value, k)
    modal.value = ''
    locate(key)
  } else if (selected.value.kind === k) modal.value = ''
  else if (['blank', 'start'].includes(selected.value.kind)) swap()
  else show('更换动作')
}
function swap() {
  const n = selected.value
  if (branches(newKind.value) && linear.value) {
    const link = outgoing.value[0]
    graph.value.edges = graph.value.edges.filter((e) => e !== link)
    const extras = ['命中', '默认'] as const
    const steps = extras.map((path) => {
      const v = node('pass')
      v.name =
        newKind.value === 'parallel'
          ? path === '命中'
            ? '并行路径 A'
            : '并行路径 B'
          : path + '路径'
      graph.value.edges.push({ from: n.id, to: v.id, path }, { from: v.id, to: link.to })
      return v
    })
    graph.value.nodes.splice(index.value + 1, 0, ...steps)
  }
  graph.value.nodes[index.value] = node(newKind.value, n.id)
  for (const v of graph.value.nodes) {
    for (const ref of [v.input, v.titleRef, v.parameter, v.checkRef, v.ruleRef])
      if (ref?.source === n.id && index.value === 0) ref.key = 'invalid.' + ref.key
  }
  modal.value = ''
  select(n.id)
}
function duplicateNode() {
  const key = duplicate(graph.value, selected.value, outgoing.value[0])
  modal.value = ''
  locate(key)
}
function moveNode() {
  const n = selected.value,
    at = moveEdges.value[moveIndex.value]
  if (!at) return
  removeNode(graph.value, n.id)
  insert(graph.value, at, n.kind, n)
  modal.value = ''
  locate(n.id)
}
function remove() {
  const id = graph.value.nodes[index.value - 1].id
  removeNode(graph.value, active.value)
  modal.value = ''
  locate(id)
}
const link = ref<Edge>({
  from: graph.value.nodes[0].id,
  to: graph.value.nodes.at(-1)!.id,
  path: '命中',
})
const isBranch = computed(() =>
  branches(graph.value.nodes.find((n) => n.id === link.value.from)?.kind),
)
function connect() {
  const e = copy(link.value)
  if (!isBranch.value) delete e.path
  local.value = connectError(graph.value, e)
  if (!local.value) {
    graph.value.edges.push(e)
    graph.value.nodes = order(graph.value).sorted
    s.notify('连线已添加')
  }
}
const input = ref(sampleInput()),
  test = ref<{ snapshot: string; at: string; rows: Result[] }>(),
  previewing = ref(false)
const stale = computed(() => test.value?.snapshot !== serialize.value)
const result = computed(() => test.value?.rows.find((r) => r.id === active.value))
const samples = computed(() =>
  graph.value.nodes[0].kind === 'upload' ? graph.value.nodes[0].formats : ['PDF'],
)
function debug() {
  if (issues.value.length) {
    examine()
    return
  }
  if (!samples.value.includes(input.value.format)) input.value.format = samples.value[0]
  show('调试草稿')
}
function run() {
  if (!samples.value.includes(input.value.format)) {
    local.value = '暂无所选格式的调试样例'
    return
  }
  if (issues.value.length) {
    modal.value = ''
    examine()
    return
  }
  const rows = simulate(graph.value, scope.value.libraries, input.value)
  test.value = {
    snapshot: serialize.value,
    at: new Date().toLocaleString('zh-CN', { hour12: false }),
    rows,
  }
  previewing.value = true
  modal.value = ''
  panel.value = '调试结果'
  const first = rows.find((r) => r.state === '失败')
  if (first) {
    active.value = first.id
    canvas.value?.focus(first.id)
  }
}
function inspect(r: Result) {
  locate(r.id)
  tab.value = '输出'
}
function stop() {
  previewing.value = false
  test.value = undefined
  panel.value = ''
}
watch(
  () => s.data?.knowledge.accessRevision,
  () => {
    if (test.value) stop()
  },
)
const targetNames = computed(() =>
  graph.value.nodes
    .filter((v) => v.kind === 'write')
    .map(
      (n) =>
        destinations(scope.value.libraries).find((l) => l.id === n.target)?.name +
        ' · ' +
        (n.update ? '更新文档' : '新建文档'),
    ),
)
function outputTree(n: Node) {
  return Object.entries(outputs(n)).filter(
    ([k]) => k.endsWith('.file') || (!k.includes('.') && !triggers.includes(n.kind)),
  )
}
function children(n: Node, key: string) {
  return Object.entries(outputs(n)).filter(([k]) =>
    key.endsWith('.file') ? !k.includes('.') : k.startsWith(key + '.'),
  )
}
</script>
<template>
  <div class="pipeline designer">
    <header class="line">
      <button class="icon-btn" aria-label="返回流程列表" @click="back"><ArrowLeft /></button>
      <div class="identity">
        <input
          data-field="name"
          aria-label="流程名称"
          :readonly="readonly"
          placeholder="流程名称（最多 50 字）"
          v-model="graph.name"
        /><input
          data-field="description"
          aria-label="流程描述"
          :readonly="readonly"
          placeholder="流程描述（最多 50 字）"
          v-model="graph.description"
        />
      </div>
      <small
        class="caption cut"
        :title="flow && !dirty ? flow.saved.replace('T', ' ') : undefined"
        >{{
          readonly
            ? reviewing
              ? '待发布草稿 · 只读'
              : '只读'
            : s.busy
              ? '保存中'
              : dirty
                ? '未保存'
                : flow
                  ? '草稿已保存 ' + flow.saved.replace('T', ' ')
                  : '尚未保存'
        }}</small
      >
      <div class="line push">
        <button class="icon-btn" aria-label="流程成员" title="流程成员" @click="show('流程成员')">
          <Users />
        </button>
        <button
          v-if="reviewing && flow && allows(flow, s.role, 'publish')"
          class="action primary"
          :disabled="s.busy"
          @click="preparePublish"
        >
          发布
        </button>
        <template v-if="!readonly">
          <button class="icon-btn" aria-label="演示设置" title="演示设置" @click="show('演示设置')">
            <Settings2 />
          </button>
          <button class="action" @click="show('流程变量')">流程变量</button>
          <RouterLink
            v-if="flow && allows(flow, s.role, 'logs')"
            class="icon-btn"
            aria-label="运行日志"
            title="运行日志"
            :to="runPath + '?flow=' + flow.id"
            ><ScrollText
          /></RouterLink>
          <button class="action" @click="historyList" :disabled="!live"><History />历史版本</button>
          <button class="action" aria-label="检查单" @click="examine">
            <ListChecks />检查单<span v-if="issues.length" class="danger">{{ issues.length }}</span>
          </button>
          <button class="action" @click="debug"><Play />调试</button>
          <button class="action" :disabled="s.busy" @click="save()">保存</button>
          <button
            class="action primary"
            v-if="flow ? allows(flow, s.role, 'publish') : admin"
            :disabled="s.busy"
            @click="save(true)"
          >
            发布
          </button>
        </template>
      </div>
    </header>
    <div class="workspace">
      <Canvas
        ref="canvas"
        :graph="graph"
        :panel="!!panel"
        :issues="readonly ? [] : issues"
        :active="active"
        :readonly="readonly"
        :undo="!!old.length"
        :redo="!!future.length"
        @select="select"
        @configure="pick()"
        @undo="undo(true)"
        @redo="undo(false)"
        @menu="menu"
        @insert="pick"
        @links="show('管理连线')"
      />
      <div v-if="error || conflict" class="banner fields" role="alert">
        {{ error || '草稿已更新，请核对最新版本'
        }}<button class="text-action" v-if="conflict" @click="show('核对最新版本')">核对差异</button
        ><button v-else aria-label="关闭提示" @click="error = ''"><X :size="14" /></button>
      </div>
      <button
        class="result-button action"
        v-if="previewing && panel !== '调试结果'"
        @click="panel = '调试结果'"
      >
        调试结果{{ stale ? ' · 配置已变化' : '' }}
      </button>
      <aside v-if="panel" class="inspector">
        <div class="line heading">
          <template v-if="panel === '节点'"
            ><span class="symbol" :class="selected.kind"
              ><component :is="icons[selected.kind]"
            /></span>
            <h2 class="cut">{{ index + 1 }}. {{ selected.name }}</h2>
            <button
              v-if="!readonly && index && selected.kind !== 'end'"
              class="text-action push"
              @click="menu(active)"
            >
              更多操作
            </button></template
          >
          <h2 v-else>{{ panel }}</h2>
          <button
            class="icon-btn"
            :class="{ push: panel !== '节点' || !index || selected.kind === 'end' || readonly }"
            aria-label="关闭面板"
            @click="closePanel"
          >
            <X />
          </button>
        </div>
        <template v-if="panel === '节点'">
          <div class="subhead line">
            <span class="caption cut" :title="describeAction(selected.kind)">{{
              describeAction(selected.kind) || '节点类型'
            }}</span><span class="badge">{{ titles[selected.kind] }}</span
            ><span class="caption push">#{{ index + 1 }}</span>
          </div>
          <div class="tabs">
            <button
              v-for="t in ['配置', '输出']"
              :key="t"
              :aria-pressed="tab === t"
              @click="tab = t"
            >
              {{ t }}
            </button>
          </div></template
        >
        <div class="scroll stack" ref="area">
          <template v-if="panel === '节点' && tab === '配置'">
            <div class="bad soft" v-if="!readonly && issues.some((i) => i.id === active)">
              <p v-for="r in issues.filter((i) => i.id === active)" :key="r.reason">
                {{ r.reason }}
              </p>
            </div>
            <NodeForm
              :key="active"
              v-model="graph.nodes[index]"
              :graph="graph"
              :readonly="readonly"
              @action="pick()"
            />
          </template>
          <template v-else-if="panel === '节点'">
            <p class="caption">
              {{
                result
                  ? (stale ? '配置已变化 · ' : '') + '草稿调试 ' + test?.at
                  : '输出结构 · 调试后显示样例值'
              }}
            </p>
            <div class="soft stack" v-if="result">
              <strong>{{ result.state }} · {{ result.ms }} ms</strong
              ><span>输入　{{ result.input }}</span>
              <p v-if="result.reason" class="danger">{{ result.reason }}</p>
              <details open>
                <summary>输出值</summary>
                <dl class="values">
                  <template v-for="(value, k) in result.out" :key="k">
                    <dt>
                      {{ fieldName(k, selected.kind) }}
                    </dt>
                    <dd>
                      <template v-if="Array.isArray(value)"
                        ><details v-for="(entry, i) in value" :key="i">
                          <summary>
                            {{
                              typeof entry === 'string'
                                ? entry
                                : '第 ' + (i + 1) + ' 片 · ' + entry.text.split('　')[0]
                            }}
                          </summary>
                          <pre v-if="typeof entry !== 'string'">{{ entry.text }}</pre>
                        </details>
                        <span v-if="!value.length">—</span></template
                      >
                      <pre v-else>{{
                        typeof value === 'boolean' ? (value ? '是' : '否') : value
                      }}</pre>
                    </dd>
                  </template>
                </dl>
              </details>
            </div>
            <h3 v-if="outputTree(selected).length">输出结果 <small class="badge">对象</small></h3>
            <div v-for="[key, type] in outputTree(selected)" :key="key" class="output">
              <details open>
                <summary class="line" :class="{ leaf: !children(selected, key).length }">
                  <ChevronRight v-if="children(selected, key).length" :size="14" />{{
                    key.endsWith('.file')
                      ? '输入文件'
                      : key === 'json' && selected.kind === 'verify'
                        ? '违规详情（JSON）'
                        : key === 'md' && selected.kind === 'verify'
                          ? '校验报告（Markdown）'
                          : fieldName(key, selected.kind)
                  }}<span class="badge push">{{ type }}</span>
                </summary>
                <div
                  v-for="[child, t] in children(selected, key)"
                  :key="child"
                  class="line caption child"
                >
                  {{ fieldName(child) }}<span class="push">{{ t }}</span>
                </div>
              </details>
            </div>
            <p class="caption" v-if="!outputTree(selected).length">
              此节点没有可引用的输出。
            </p></template
          >
          <template v-else-if="panel === '检查单'">
            <p v-if="!issues.length" class="line">
              <CheckCircle2 color="#137853" :size="18" />检查通过，可以调试或发布。
            </p>
            <p v-else class="caption">
              发现 {{ issues.length }} 个问题，点击定位。修复后自动复查。
            </p>
            <button class="line issue" v-for="(v, i) in issues" :key="i" @click="focusProblem(v)">
              <AlertCircle class="danger" :size="17" /><span
                ><strong>{{
                  v.id
                    ? '#' +
                      (graph.nodes.findIndex((n) => n.id === v.id) + 1) +
                      ' ' +
                      graph.nodes.find((n) => n.id === v.id)?.name
                    : '流程'
                }}</strong
                ><small>{{ v.reason }}</small></span
              ><ChevronRight class="push" :size="16" />
            </button>
          </template>
          <template v-else-if="test"
            ><div class="line">
              <span class="caption">{{ test.at }}</span><button
                class="text-action push"
                @click="stop"
              >
                停止调试
              </button>
            </div>
            <div class="soft">
              本地模拟 · {{ stale ? '配置已变化，请重新调试' : '仅预览，不写入知识库' }}
            </div>
            <button
              v-for="r in test.rows"
              :key="r.id"
              class="issue stack"
              :disabled="!graph.nodes.some((n) => n.id === r.id)"
              @click="inspect(r)"
            >
              <span class="line"
                ><strong>{{
                  graph.nodes.find((n) => n.id === r.id)?.name || '原节点已移除'
                }}</strong
                ><span class="badge push" :class="{ bad: r.reason, on: r.state === '成功' }">{{
                  r.state
                }}</span
                >{{ r.ms }} ms</span
              >
              <small v-if="r.reason" class="danger">{{ r.reason }}</small>
              <span v-if="r.out.count && (r.out.parts || r.out.destination)"
                >{{ r.out.destination || '切片' }} · {{ r.out.count }} 片</span
              >
              <small v-else-if="r.out.count !== undefined">结果 {{ r.out.count }} 项</small>
              <small v-if="r.out.末片 && r.out.title">{{ r.out.title }} · {{ r.out.末片 }}</small
              ><small v-else-if="r.out.destination">{{ r.out.destination }}</small>
            </button>
          </template>
        </div>
      </aside>
    </div>
    <SurfaceLayer
      v-if="modal"
      :key="modal"
      :title="modal"
      :mode="modal.startsWith('选择') ? 'drawer' : 'modal'"
      :width="['管理连线', '历史版本', '流程成员'].includes(modal) ? 720 : 530"
      @close="modal = ''"
    >
      <div class="pipeline stack">
        <template v-if="modal === '流程变量'">
          <p class="caption">文本变量可用于标题和支持文本的节点输入。删除后需要重新绑定引用。</p>
          <div v-for="(v, i) in graph.variables" :key="v.id" class="line">
            <input
              class="field"
              placeholder="变量名"
              :aria-label="'变量名 ' + (i + 1)"
              v-model="v.name"
            />
            <input
              class="field"
              placeholder="文本值"
              :aria-label="'变量值 ' + (i + 1)"
              v-model="v.value"
            />
            <button
              class="icon-btn"
              :aria-label="'删除变量 ' + (i + 1)"
              @click="graph.variables?.splice(i, 1)"
            >
              <Trash2 />
            </button>
          </div>
          <small class="danger" v-if="issues.some((i) => i.field === 'variables')"
            >请填写不重名的变量和文本值</small
          >
          <div class="line">
            <button class="action" @click="addVariable">添加变量</button
            ><button class="action primary push" @click="modal = ''">完成</button>
          </div>
        </template>
        <ActionPicker
          v-if="modal.startsWith('选择')"
          :trigger="modal === '选择触发方式'"
          @choose="choose"
        />
        <template v-if="modal === '节点操作'"
          ><strong>{{ selected.name }}</strong>
          <div class="fields">
            <button class="action" :disabled="!linear" @click="duplicateNode">复制节点</button
            ><button class="action" @click="pick()">更换动作</button
            ><button class="action" @click="show('管理连线')">管理连线</button
            ><button class="action danger" @click="show('删除节点')">删除节点</button>
          </div>
          <template v-if="linear && moveEdges.length"
            ><label class="label"
              >移动到连线<select class="field" v-model="moveIndex">
                <option v-for="(e, i) in moveEdges" :value="i" :key="i">
                  {{ edgeName(graph, e) }}
                </option>
              </select></label
            >
            <p class="caption">
              依赖此节点的动作　{{ dependents.join('、') || '无' }}。移动后重新检查引用。
            </p>
            <button class="action" @click="moveNode">移动节点</button></template
          ><small v-else class="caption">分支或断线节点请通过管理连线调整路径。</small>
        </template>
        <template v-if="modal === '删除节点' || modal === '更换动作'"
          ><p>
            {{
              modal === '删除节点'
                ? '删除 ' + selected.name
                : '将 ' + selected.name + ' 改为 ' + titles[newKind]
            }}，原有配置将被移除。
          </p>
          <p>受影响的引用　{{ dependents.join('、') || '无' }}</p>
          <p class="caption">
            {{
              linear ? '单链删除后自动接回前后节点。' : '分支或断线节点需要重新连接。'
            }}更改后可撤销。
          </p>
          <button class="action solid push" @click="modal === '删除节点' ? remove() : swap()">
            确认{{ modal === '删除节点' ? '删除' : '更换' }}
          </button></template
        >
        <template v-if="modal === '管理连线'">
          <div class="two">
            <label class="label" v-for="k in ['from', 'to'] as const" :key="k"
              >{{ k === 'from' ? '起始节点' : '目标节点'
              }}<select class="field" v-model="link[k]">
                <option v-for="(v, i) in graph.nodes" :value="v.id" :key="v.id">
                  {{ i + 1 }}. {{ v.name }}
                </option>
              </select></label
            >
          </div>
          <select v-if="isBranch" class="field" aria-label="分支" v-model="link.path">
            <option>命中</option>
            <option>默认</option>
          </select>
          <button class="action primary push" @click="connect">添加连线</button>
          <p v-if="local" class="danger">{{ local }}</p>
          <div class="line" v-for="(e, i) in graph.edges" :key="i">
            {{ edgeName(graph, e)
            }}<button
              class="icon-btn push"
              :aria-label="'断开连线 ' + (i + 1)"
              @click="graph.edges.splice(i, 1)"
            >
              <Trash2 />
            </button></div
        ></template>
        <template v-if="modal === '调试草稿'">
          <div class="soft stack">
            <strong>{{ graph.name }} · 当前草稿</strong
            ><span
              >{{ input.title }}.{{ input.format.toLowerCase() }}　2 MB　12 页　1,100 Token</span
            >
          </div>
          <p class="caption">各节点仅使用本地样例，不写入文档、日志或审批记录。</p>
          <label class="label"
            >调试场景<select v-model="input.scenario" class="field">
              <option v-for="v in scenarios" :key="v">{{ v }}</option>
            </select></label
          ><label class="label"
            >校验分值<input type="number" v-model.number="input.score" class="field"
          /></label>
          <label v-if="samples.length > 1" class="label"
            >模拟文件类型<select class="field" v-model="input.format">
              <option v-for="f in samples" :key="f">{{ f }}</option>
            </select></label
          ><button class="action primary" @click="run">开始调试</button></template
        >
        <template v-if="modal === '发布流程'">
          <h2>{{ graph.name }} · p{{ version }}</h2>
          <p>
            {{
              flow?.enabled
                ? '保持启用。新触发使用新版，已接收任务仍使用原版本。'
                : '发布后保持停用，请从列表手动开启。'
            }}
          </p>
          <div class="soft stack">
            <span v-for="d in differences(live?.graph, graph)" :key="d">{{ d }}</span>
          </div>
          <p>写入目标　{{ targetNames.join('、') || '无' }}</p>
          <p class="caption">
            {{
              test && !stale
                ? '上次调试 ' +
                  test.at +
                  (test.rows.some((r) => r.reason) ? ' · 存在失败节点' : ' · 已通过')
                : '当前配置尚未调试，建议先验证样例。'
            }}
          </p>
          <button class="action primary" :disabled="s.busy || conflict" @click="publish">
            确认发布
          </button></template
        >
        <template v-if="modal === '历史版本' && historyVersion">
          <div class="fields">
            <button
              class="action"
              :class="{ primary: v.n === historyVersion.n }"
              v-for="v in flow?.history.slice().reverse()"
              :key="v.n"
              @click="historyVersion = v"
            >
              p{{ v.n }}{{ v.n === live?.n ? ' · 当前' : '' }}
            </button>
          </div>
          <p>
            {{ historyVersion.graph.name }} · {{ person(historyVersion.actor) }} ·
            {{ historyVersion.at.replace('T', ' ') }}
          </p>
          <h3>与当前草稿的差异</h3>
          <p class="caption">
            {{ differences(historyVersion.graph, graph).join('，') || '无差异' }}
          </p>
          <p v-for="v in historyVersion.graph.variables" :key="v.id">{{ v.name }}　{{ v.value }}</p>
          <details v-for="(v, i) in historyVersion.graph.nodes" :key="v.id">
            <summary>{{ i + 1 }}. {{ v.name }}</summary>
            <pre class="soft">{{ JSON.stringify(v, null, 2) }}</pre>
          </details>
          <button class="action" @click="show('恢复历史版本')">恢复为草稿</button></template
        >
        <template v-if="modal === '恢复历史版本'"
          ><p>
            使用 p{{ historyVersion?.n }}
            覆盖编辑区当前内容。保存和发布前，现有发布版与运行记录不变。
          </p>
          <button class="action primary" @click="recover">确认恢复</button></template
        >
        <FlowMembers v-if="modal === '流程成员' && flow" :flow="flow" @close="modal = ''" />
        <p v-if="modal === '流程成员' && !flow">保存流程后即可管理成员。</p>
        <template v-if="modal === '演示设置'"
          ><label class="label"
            >保存与发布场景<select class="field" v-model="fault">
              <option v-for="v in ['正常', '保存失败', '发布失败', '响应超时']" :key="v">
                {{ v }}
              </option>
            </select></label
          ><button class="action" @click="modal = ''">完成</button></template
        >
        <template v-if="modal === '核对最新版本' && flow"
          ><p>最近保存　{{ flow.saved.replace('T', ' ') }}</p>
          <p>{{ differences(graph, flow.draft).join('，') || '版本状态已更新' }}</p>
          <p>重新载入将放弃当前输入。</p>
          <button class="action primary" @click="reload">放弃并重新载入</button></template
        >
        <p class="field-error" v-if="local && modal !== '管理连线'">{{ local }}</p>
        <div class="actions" v-if="!['演示设置', '流程变量', '流程成员'].includes(modal)">
          <button class="action" @click="modal = ''">取消</button>
        </div>
      </div></SurfaceLayer
    >
    <ConfirmBox
      v-if="confirming"
      title="更改尚未保存"
      accept="放弃更改"
      cancel="继续编辑"
      @confirm="decide(true)"
      @close="decide(false)"
      >离开将放弃未保存的修改，已发布版本不会改变。</ConfirmBox
    >
  </div>
</template>
<style scoped>
.designer {
  height: 100%;
  display: flex;
  flex-direction: column;
}
header {
  height: 72px;
  padding: 0 22px;
  border-bottom: 1px solid var(--border);
  flex: none;
}
header .line {
  flex: none;
  gap: 8px;
}
.identity {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 145px;
  max-width: 420px;
}
.identity input {
  border: 1px solid transparent;
  padding: 2px 6px;
  background: white;
  border-radius: 6px;
  min-width: 0;
}
.identity input:hover {
  border-color: var(--line);
}
.identity input:first-child {
  font-size: 17px;
  font-weight: 600;
  line-height: 24px;
}
.identity input + input {
  font-size: 12px;
  color: var(--muted);
}
.workspace {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow: hidden;
}
.inspector {
  position: absolute;
  right: 0;
  top: 0;
  bottom: 0;
  width: min(481px, 50%);
  background: white;
  border-left: 1px solid var(--border);
  padding: 0 20px;
  display: flex;
  flex-direction: column;
  box-shadow: -4px 0 12px #1e344507;
}
.heading {
  height: 76px;
  flex: none;
}
.subhead {
  height: 61px;
  border-top: 1px solid var(--line);
  flex: none;
}
.scroll {
  padding: 16px 2px 30px;
  overflow: auto;
  overscroll-behavior: contain;
  flex: 1;
}
.output summary.leaf {
  pointer-events: none;
  cursor: default;
}
.output details[open] summary svg {
  transform: rotate(90deg);
}
.output {
  border-bottom: 1px solid var(--line);
  padding-bottom: 12px;
}
.child {
  padding: 6px 8px 0 27px;
}
.issue {
  padding: 12px 14px;
  border: 1px solid var(--border);
  text-align: left;
  border-radius: 10px;
  gap: 6px;
}
.issue:hover {
  background: var(--wash);
}
.issue small {
  display: block;
  white-space: normal;
  overflow-wrap: anywhere;
  padding-top: 4px;
}
.banner,
.result-button {
  position: absolute;
  top: 14px;
  left: 18px;
  max-width: 410px;
  box-shadow: 0 3px 13px #13234b15;
  background: white;
}
.banner {
  color: #ac3544;
  padding: 10px 16px;
  border-radius: 10px;
  z-index: 2;
}
.values {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 10px 14px;
  margin: 12px 0 0;
  line-height: 24px;
  font-size: 13px;
}
.values dt {
  color: var(--muted);
}
.values dd {
  margin: 0;
  overflow-wrap: anywhere;
}
.values details {
  margin-bottom: 4px;
}
summary {
  cursor: pointer;
}
</style>
