import { validField } from './managedFields'
import type { Role } from './model'
import type { LibraryView } from './knowledge'
import { validPeriod } from './documents'
import {
  accepts,
  bind,
  copy,
  destinations,
  documents,
  fieldName,
  folders,
  identity,
  models,
  node,
  outputs,
  permitted,
  triggers,
  type Binding,
  type Edge,
  type Graph,
  type Kind,
  type Node,
  type Operator,
  type Type,
} from './pipeline'
export type Issue = { id: string; field: string; reason: string }
export type Scope = {
  catalog?: import('./system').Catalog
  role: Role
  operators: Operator[]
  libraries: LibraryView[]
}
export function order(g: Graph) {
  const sorted: Node[] = [],
    upstream = new Map<string, Set<string>>()
  const parents = new Map(
    g.nodes.map((n) => [n.id, g.edges.filter((e) => e.to === n.id).map((e) => e.from)]),
  )
  while (sorted.length < g.nodes.length) {
    const prev = sorted.length
    for (const n of g.nodes) {
      if (upstream.has(n.id)) continue
      const incoming = parents.get(n.id)!
      if (incoming.some((id) => !upstream.has(id))) continue
      const paths = incoming.map((id) => new Set([id, ...upstream.get(id)!]))
      const required = new Set([...(paths[0] ?? [])].filter((id) => paths.every((p) => p.has(id))))
      upstream.set(n.id, required)
      sorted.push(n)
    }
    if (prev === sorted.length) break
  }
  return { sorted, upstream, cycle: sorted.length !== g.nodes.length }
}
export function connectError(g: Graph, edge: Edge) {
  const { from, to } = edge,
    source = g.nodes.find((n) => n.id === from),
    dest = g.nodes.find((n) => n.id === to)
  if (!source || !dest) return '请选择两端节点'
  if (from === to) return '不能连接自身'
  if (source.kind === 'end') return '结束节点不能向外连接'
  if (g.edges.some((e) => e.from === from && e.to === to)) return '重复连线'
  if (order({ ...g, edges: [...g.edges, edge] }).cycle) return '不能产生循环连线'
  if (dest === g.nodes[0]) return '起点不能接收入边'
  if (g.edges.some((e) => e.from === from && (source.kind !== 'branch' || e.path === edge.path)))
    return '该出口已有连线，请先断开'
  if (source.kind === 'branch' && !edge.path) return '请选择分支路径'
  return ''
}
export function choices(g: Graph, n: Node, types: Type[]) {
  const sources = order(g).upstream.get(n.id)
  const fields = g.nodes.flatMap((p, i) =>
    sources?.has(p.id)
      ? Object.entries(outputs(p)).flatMap(([key, t]) =>
          types.includes(t)
            ? [
                {
                  value: bind(p, key),
                  text: '#' + (i + 1) + ' ' + p.name + ' · ' + fieldName(key) + ' · ' + t,
                },
              ]
            : [],
        )
      : [],
  )
  if (types.includes('文本'))
    for (const variable of g.variables ?? []) {
      const label = '流程变量 · ' + variable.name
      fields.push({
        text: label + ' · 文本',
        value: { type: '文本', label, source: 'variables', key: variable.id },
      })
    }
  return fields
}
export const consumers = (g: Graph, id: string) =>
  g.nodes.filter((n) => n.input?.source === id || n.titleRef?.source === id)
export const edgeName = (g: Graph, e: Edge) =>
  [e.from, e.to]
    .map((id) => {
      const i = g.nodes.findIndex((n) => n.id === id)
      return '#' + (i + 1) + ' ' + g.nodes[i]?.name
    })
    .join(' → ') + (e.path ? ' · ' + e.path : '')
export function removeNode(g: Graph, id: string) {
  const before = g.edges.filter((e) => e.to === id),
    after = g.edges.filter((e) => e.from === id)
  g.edges = g.edges.filter((e) => e.from !== id && e.to !== id)
  if (before.length === 1 && after.length === 1) g.edges.push({ ...before[0], to: after[0].to })
  g.nodes = g.nodes.filter((n) => n.id !== id)
}
export function insert(g: Graph, edge: Edge, k: Kind, existing?: Node) {
  const n = existing ?? node(k),
    after = g.nodes.findIndex((p) => p.id === edge.to)
  const added = [n]
  const links: Edge[] = [{ ...edge, to: n.id }]
  if (k === 'branch') {
    for (const path of ['命中', '默认'] as const) {
      const step = node('pass')
      step.name = path + '路径'
      added.push(step)
      links.push({ from: n.id, to: step.id, path }, { from: step.id, to: edge.to })
    }
  } else links.push({ from: n.id, to: edge.to })
  g.nodes.splice(after, 0, ...added)
  g.edges = g.edges.filter((e) => e.from !== edge.from || e.to !== edge.to).concat(links)
  return n.id
}
export function duplicate(g: Graph, n: Node, edge: Edge) {
  const next = copy(n)
  next.name += ' 副本'
  next.id = crypto.randomUUID()
  return insert(g, edge, n.kind, next)
}
export function check(g: Graph, scope: Scope, now = Date.now()) {
  const issues: Issue[] = [],
    first = g.nodes[0]
  const add = (id: string, field: string, reason: string) => issues.push({ id, field, reason })
  const variables = g.variables ?? []
  if (
    variables.some((v) => !v.name.trim() || !v.value.trim()) ||
    new Set(variables.map((v) => v.name.trim())).size !== variables.length
  )
    add('', 'variables', '请填写变量名和文本值，变量名不能重复')
  const problem = identity(g)
  if (problem) add('', problem.includes('描述') ? 'description' : 'name', problem)
  const { sorted, upstream, cycle } = order(g)
  if (
    !first ||
    !triggers.includes(first.kind) ||
    g.nodes.filter((n) => triggers.includes(n.kind)).length !== 1
  )
    add(first?.id ?? '', 'kind', '请选择唯一触发方式')
  if (g.nodes.filter((n) => n.kind === 'end').length !== 1) add('', 'edges', '需要唯一结束标记')
  if (cycle) add('', 'edges', '检测到循环或无效连线')
  const guaranteed = new Map<string, Set<string>>(),
    possible = new Map<string, Set<string>>()
  for (const n of sorted) {
    const parents = g.edges.filter((e) => e.to === n.id).map((e) => e.from)
    const common = new Set(guaranteed.get(parents[0]))
    for (const k of common) if (!parents.every((p) => guaranteed.get(p)?.has(k))) common.delete(k)
    const targets = new Set(parents.flatMap((p) => [...(possible.get(p) ?? [])]))
    if (n.kind === 'write') {
      if (targets.has(n.target)) add(n.id, 'target', '同一路径重复写入该目标')
      targets.add(n.target)
      common.add('write')
    }
    if (
      parents.length &&
      n.kind === 'end' &&
      g.nodes.some((v) => v.kind === 'write') &&
      !common.has('write')
    )
      add(n.id, 'edges', '存在未经过写入动作的路径')
    guaranteed.set(n.id, common)
    possible.set(n.id, targets)
  }
  for (const n of g.nodes) {
    const warn = (field: string, reason: string) => add(n.id, field, reason)
    const out = g.edges.filter((e) => e.from === n.id),
      incoming = g.edges.filter((e) => e.to === n.id)
    if (n !== first && !incoming.length) warn('edges', '未连接上游，请补齐连线')
    if (n === first && incoming.length) warn('edges', '起点不能有入边')
    if (n.kind === 'branch') {
      if (
        out.length !== 2 ||
        !out.some((e) => e.path === '默认') ||
        !out.some((e) => e.path === '命中') ||
        out[0].to === out[1].to
      )
        warn('edges', '条件需要独立的命中与默认路径')
    } else if (out.length !== (n.kind === 'end' ? 0 : 1))
      warn('edges', out.length ? '非法出口或重复连线' : '未连接下游，请补齐连线')
    if (n.kind !== 'branch' && out.some((e) => e.path))
      warn('edges', '普通节点不能携带分支路径，请断开后重新连接')
    if (!n.name.trim()) warn('nodeName', '请输入节点名称')
    if (n.kind === 'blank') warn('kind', '请配置执行动作')
    if (!permitted(scope.operators, n.kind, scope.role)) warn('kind', '算子已停用或使用权限已撤销')
    function reference(ref: Binding | undefined, types: Type[], field: string) {
      if (!ref) {
        warn(field, '请选择' + (field === 'titleRef' ? '标题来源' : '上游输入'))
        return
      }
      if (
        ref.source === 'variables' &&
        types.includes('文本') &&
        ref.type === '文本' &&
        variables.some((v) => v.id === ref.key)
      )
        return
      const source = g.nodes.find((v) => v.id === ref.source)
      if (
        !source ||
        !upstream.get(n.id)?.has(ref.source) ||
        outputs(source)[ref.key] !== ref.type ||
        !types.includes(ref.type)
      )
        warn(field, '引用已失效 · ' + ref.label + '。请重选必经上游的兼容字段')
    }
    if (accepts(n.kind).length) reference(n.input, accepts(n.kind), 'input')
    const o = n.options
    if (n.kind === 'upload' && !n.formats.length) warn('formats', '请至少选择一种文件格式')
    if (n.kind === 'timer') {
      if (n.daily ? !/^([01]\d|2[0-3]):[0-5]\d$/.test(n.at) : !(Date.parse(n.at + '+08:00') > now))
        warn('at', '请设置有效的未来时间或每日时刻')
    }
    if (n.kind === 'parse') {
      const formats = n.parsers.map((p) => p.format)
      if (new Set(formats).size !== formats.length) warn('parsers', '同一格式不能重复映射')
      const required =
        n.input?.type === 'MD 文件' ? ['MD'] : first.kind === 'upload' ? first.formats : ['PDF']
      const missing = required.filter((f) => !formats.includes(f))
      if (missing.length) warn('parsers', '缺少解析器 · ' + missing.join('、'))
      if (n.parsers.some((p) => !p.engine)) warn('parsers', '请指定解析器')
    }
    if (n.kind === 'split') {
      if (!Number.isInteger(o.length) || o.length <= 0) warn('length', '切片长度须为正整数')
      if (!Number.isInteger(o.overlap) || o.overlap < 0 || o.overlap >= o.length)
        warn('overlap', '重叠须为非负整数且小于长度')
    }
    if (n.kind === 'verify') {
      if (!o.flags.length) warn('flags', '请至少选择一个检查项')
      if (
        ![5, 10, 100].includes(o.scale) ||
        (o.threshold !== null &&
          (!Number.isInteger(o.threshold) || o.threshold < 1 || o.threshold > o.scale))
      )
        warn('threshold', '请在 1–' + o.scale + ' 内重新设置阈值')
    }
    if (n.kind === 'label') {
      if (!Number.isFinite(o.temperature) || o.temperature < 0 || o.temperature > 1)
        warn('temperature', '温度须在 0–1 之间')
      if (!Number.isInteger(o.length) || o.length <= 0) warn('length', '分片阈值须为正整数')
    }
    if (
      (n.kind === 'label' ||
        (n.kind === 'clean' && o.mode === '内容审核') ||
        (n.kind === 'verify' && o.flags.includes('合规'))) &&
      !(scope.catalog?.llm ?? models).includes(o.model)
    )
      warn('model', '请选择可用模型')
    if (
      n.kind === 'clean' &&
      o.mode === '内容审核' &&
      scope.catalog &&
      !scope.catalog.embedding.some((x) => x.split(' · ')[0] === o.embedding)
    )
      warn('embedding', '请选择可用 Embedding')
    if (n.kind === 'write') {
      const l = destinations(scope.libraries).find((l) => l.id === n.target)
      if (!l) warn('target', '请选择可写的通用知识库')
      else {
        if (n.folder !== '0' && !folders(l).some((i) => i.id === n.folder))
          warn('folder', '目录不可写')
        if (n.update) {
          const doc = documents(n, l).find((i) => i.id === n.document)
          if (!doc || (doc.versions?.length ?? 1) !== n.base)
            warn('document', '请选择文档或重新确认基准版本')
        }
        if (
          Object.keys(n.metadata).some(
            (k) =>
              !l.fields?.includes(k) ||
              (scope.catalog && !scope.catalog.fields.some((f) => f.name === k && f.enabled)),
          )
        )
          warn('metadata', '目标字段已失效')
        if (
          Object.entries(n.metadata).some(([k, v]) =>
            scope.catalog
              ? !validField(
                  scope.catalog.fields.find((f) => f.name === k),
                  v,
                )
              : v.length > 200 || (k === '生效日期' && v && !/^\d{4}-\d\d-\d\d$/.test(v)),
          )
        )
          warn('metadata', '请检查元数据类型和长度')
      }
      if (n.titleRef) reference(n.titleRef, ['文本'], 'titleRef')
      else if (!n.title.trim()) warn('title', '请填写标题或选择标题来源')
      if (!n.update && !validPeriod(n)) warn('period', '请核对起止时间')
    }
  }
  return issues
}
