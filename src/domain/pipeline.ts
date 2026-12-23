import { extras, extraTitles, spec, libraryTools } from './flowCatalog'
import { beijing } from './documents'
import { available, charCount, type LibraryView } from './knowledge'
import type { Role } from './model'

export const titles = {
  ...extraTitles,
  upload: '文件上传',
  event: 'Webhook 事件',
  timer: '定时触发',
  clean: '数据清洗',
  parse: '文件解析',
  split: '文本切片',
  verify: '知识校验',
  label: '智能预标注',
  write: '切片写入',
  notify: '群组通知',
  branch: '条件判断',
  pass: '继续处理',
  blank: '请配置执行动作',
  start: '请选择触发方式',
  end: '结束',
}
export type Kind = keyof typeof titles
export const triggers: Kind[] = ['upload', 'event', 'timer']
export const actions: Kind[] = [
  'clean',
  'parse',
  'split',
  'verify',
  'label',
  'write',
  'notify',
  'branch',
  'pass',
  ...extras,
]
export const formats = ['PDF', 'Word', 'PPT', 'Excel', '文本', 'MD', '图片', '音频', '视频']
export const models = ['通用文本模型', '长文本模型']
export type Type =
  '文件' | 'MD 文件' | 'JSON 文件' | '文件列表' | '文本' | '数字' | '布尔' | '文本列表'
export type Binding = { source: string; key: string; type: Type; label: string }
export type Options = {
  maxMB?: number
  fallback?: string
  keepPosition?: boolean
  separator?: string
  similarity?: number
  strategy?: string
  sensitive?: string[]
  auditAI?: boolean
  keywords?: boolean
  language?: boolean
  compliance?: string[]
  checklist?: string
  ruleText?: string
  dimensions?: Record<string, string>
  useLimit?: boolean
  customTerms?: boolean
  customFix?: boolean
  manualTitle?: string
  method?: string
  setting?: string
  extra?: string
  destination?: string
  limit?: number
  period?: string
  day?: number

  mode: string
  model: string
  embedding: string
  flags: string[]
  length: number
  overlap: number
  unit: string
  scale: number
  threshold: number | null
  temperature: number
  terms: string
  fix: string
}
export type Node = {
  id: string
  kind: Kind
  name: string
  input?: Binding
  titleRef?: Binding
  parameter?: Binding
  ruleRef?: Binding
  checkRef?: Binding
  title: string
  options: Options
  formats: string[]
  parsers: { format: string; engine: string }[]
  at: string
  daily: boolean
  target: string
  folder: string
  update: boolean
  document: string
  base: number
  metadata: Record<string, string>
  start: string
  end: string
}
export type Edge = { from: string; to: string; path?: '命中' | '默认' }
export type Variable = { id: string; name: string; value: string }
export type Graph = {
  variables?: Variable[]
  name: string
  description: string
  nodes: Node[]
  edges: Edge[]
}
export type Release = { n: number; at: string; actor: Role; graph: Graph }
import { allows, abilities, type Membership } from './flowAccess'
export type Flow = {
  group?: string
  members?: Membership
  memberRevision?: number
  id: string
  owner: Role
  creator?: Role
  created: string
  saved: string
  revision: number
  enabled: boolean
  draft: Graph
  history: Release[]
}
export type Operator = {
  kind: Kind
  name: string
  enabled: boolean
  users: Role[]
  robot: string
  group: string
  alias: string
  revision: number
}
export type Plan = { name: string; kind: Kind; options: Options; owner: Role }
export type Receipt = {
  delivery?: string
  slot?: number
  library: string
  item: string
  version: number
  count: number
  folder: string
  at: string
}
export type Job = {
  acceptedAt?: number
  actor?: Role
  exec?: import('./execution').Execution
  id: string
  flow: string
  n: number
  at: string
  state: string
  key?: string
  receipts?: Receipt[]
  hiddenReceipt?: boolean
  reason?: string
}
export type Studio = {
  groups?: string[]
  flows: Flow[]
  operators: Operator[]
  plans: Plan[]
  jobs: Job[]
}
export const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value))
export const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
export const current = (f: Flow) => f.history.at(-1)
export const status = (f: Flow) => (!current(f) ? '草稿' : f.enabled ? '运行中' : '已停用')
export const changed = (f: Flow) => !!current(f) && !same(current(f)!.graph, f.draft)
export function node(kind: Kind, id: string = crypto.randomUUID()): Node {
  const flags =
    kind === 'clean'
      ? ['空白行', '重复段落']
      : kind === 'verify'
        ? ['标题', '正文']
        : kind === 'label'
          ? ['生成标题', '规范表述']
          : []
  return {
    id,
    kind,
    name: titles[kind],
    title: '',
    formats: ['PDF'],
    parsers: (kind === 'parse' ? ['PDF', 'Word', 'PPT'] : ['PDF']).map((format) => ({
      format,
      engine: 'TorchV 解析器',
    })),
    daily: false,
    at: '',
    target: '',
    folder: '0',
    update: false,
    document: '',
    base: 0,
    metadata: {},
    start: '',
    end: '',
    options: {
      mode: kind === 'clean' ? '文本预处理' : kind === 'branch' ? '命中' : '固定长度',
      model: kind === 'label' ? '' : models[0],
      embedding: 'BGE-M3',
      flags,
      length: kind === 'label' ? 7 : 500,
      overlap: 50,
      unit: 'Token',
      scale: 10,
      threshold: null,
      temperature: 0.7,
      terms: '',
      fix: '',
    },
  }
}
export function outputs(n: Node): Record<string, Type> {
  switch (n.kind) {
    case 'upload':
    case 'event':
    case 'timer':
      return {
        [n.kind + '.file']: '文件',
        title: '文本',
        size: '数字',
        format: '文本',
        path: '文本',
      }
    case 'clean':
      return {
        md: 'MD 文件',
        text: '文本',
        rate: '数字',
        total: '数字',
        filtered: '数字',
        export: '文件',
        changes: '文本列表',
        'md.title': '文本',
        'md.size': '数字',
        'md.path': '文本',
      }
    case 'parse':
      return {
        md: 'MD 文件',
        json: 'JSON 文件',
        text: '文本',
        'md.title': '文本',
        'md.size': '数字',
        'md.path': '文本',
      }
    case 'split':
      return { count: '数字', parts: '文件列表', text: '文本' }
    case 'label':
      return {
        title: '文本',
        labels: '文本列表',
        text: '文本',
        changes: '文本列表',
        json: 'JSON 文件',
        md: 'MD 文件',
        summary: '文本',
        category: '文本',
        confidence: '数字',
        annotation: '文本',
      }
    case 'verify':
      return {
        score: '数字',
        accepted: '布尔',
        reason: '文本',
        blocked: '布尔',
        json: 'JSON 文件',
        md: 'MD 文件',
        routeFile: 'JSON 文件',
        model: '文本',
      }
    case 'write':
      return {
        title: '文本',
        count: '数字',
        destination: '文本',
        libraryId: '文本',
        nodeId: '文本',
        nodeType: '文本',
        creator: '文本',
        created: '文本',
        editor: '文本',
        edited: '文本',
      }
    case 'branch':
      return { hit: '布尔' }
    default:
      return spec(n.kind)?.out ?? {}
  }
}
export const names: Record<string, string> = {
  path: '文件路径',
  url: '示例地址',
  blocked: '阻断发布',
  routeFile: '退回路由',
  model: '模型名称',
  summary: '摘要',
  category: '分类',
  confidence: '置信度',
  annotation: '标注 JSON',
  libraryId: '知识库 ID',
  nodeId: '节点 ID',
  nodeType: '节点类型',
  creator: '创建人',
  created: '创建时间',
  editor: '最后编辑人',
  edited: '最后编辑时间',
  md: 'MD 文件',
  json: 'JSON 文件',
  title: '标题',
  size: '大小',
  format: '格式',
  text: '正文',
  parts: '切片列表',
  count: '总切片数',
  rate: '通过率',
  total: '输入段数',
  filtered: '过滤段数',
  export: '导出文件',
  changes: '修改内容列表',
  'md.title': '文件名',
  'md.size': '文件大小',
  'md.path': '路径',
  labels: '建议标签',
  accepted: '校验通过',
  score: '评分',
  reason: '理由',
  destination: '写入目标',
  hit: '条件命中',
}
export function fieldName(key: string, kind?: Kind) {
  if (key === 'count' && kind && !['write', 'split'].includes(kind)) return '结果数量'
  if (key === 'destination' && kind && ['mail', 'wechat', 'feishu', 'ding'].includes(kind))
    return '接收方'
  if (key === 'score' && kind === 'http') return '响应状态码'
  if (key === 'labels' && kind && kind !== 'label') return '结果列表'
  return names[key] ?? (key.endsWith('.file') ? '输入文件' : key)
}
export function accepts(k: Kind): Type[] {
  switch (k) {
    case 'clean':
      return ['文件', 'MD 文件', 'JSON 文件', '文件列表']
    case 'parse':
      return ['文件', 'MD 文件']
    case 'split':
      return ['MD 文件', '文本']
    case 'verify':
      return ['文件列表', 'JSON 文件', '文本']
    case 'label':
      return ['文本', '文件', 'MD 文件', 'JSON 文件', '文件列表']
    case 'write':
      return ['文件列表']
    default:
      return spec(k)?.input ?? []
  }
}
export function bind(n: Node, key: string): Binding {
  return {
    source: n.id,
    key,
    type: outputs(n)[key],
    label: n.name + ' · ' + fieldName(key, n.kind),
  }
}
export function chain(name: string, kinds: Kind[]): Graph {
  const nodes = kinds.map((k, i) => node(k, String(i + 1)))
  return {
    name,
    description: '',
    nodes,
    edges: nodes.slice(1).map((n, i) => ({ from: nodes[i].id, to: n.id })),
  }
}
export const emptyGraph = () => chain('', ['start', 'blank', 'end'])
export function basic() {
  const g = chain('资料入库', ['upload', 'parse', 'split', 'write', 'end'])
  g.description = '解析上传的文件，按固定长度切片后写入知识库。'
  const [start, parse, split, write] = g.nodes
  parse.input = bind(start, 'upload.file')
  split.input = bind(parse, 'md')
  write.input = bind(split, 'parts')
  write.title = '出差样例甲 · 加工稿'
  write.target = 'A'
  return g
}
export function longGraph() {
  const g = chain('资料入库', [
    'upload',
    'clean',
    'clean',
    'parse',
    'split',
    'verify',
    'label',
    'blank',
    'clean',
    'clean',
    'pass',
    'write',
    'blank',
    'end',
  ])
  g.description = '清洗与审核原始资料，校验知识切片并生成预标注建议。'
  const list = g.nodes
  list[2].options.mode = '内容审核'
  list[3].parsers = [{ format: 'MD', engine: '本地文本解析器' }]
  for (const [index, from, key] of [
    [2, 1, 'upload.file'],
    [3, 2, 'md'],
    [4, 3, 'md'],
    [5, 4, 'md'],
    [6, 5, 'parts'],
    [7, 5, 'text'],
    [9, 4, 'json'],
    [10, 5, 'parts'],
    [12, 5, 'parts'],
  ] as const)
    list[index - 1].input = bind(list[from - 1], key)
  list[11].target = 'A'
  list[11].title = '出差样例甲 · 加工稿'
  return g
}
export function seedStudio(now = Date.now()): Studio {
  const day = (offset: number) => beijing(now - offset * 86400000).slice(0, 10)
  const flows: Flow[] = ['P', 'Q', 'R'].map((id, index) => {
    const draft = [longGraph(), emptyGraph(), basic()][index]
    draft.name = ['资料入库', '资料校验', '周报整理'][index]
    if (index === 1) draft.description = '检查资料字段及内容的完整性。'
    if (index === 2) draft.description = '整理每周收到的工作资料并归档。'
    const created = ['2026-12-01', '2026-12-12', '2026-12-14'][index]
    const owner = index === 2 ? 'b' : 'a'
    const history = Array.from({ length: [3, 0, 1][index] }, (_, j) => {
      const graph = basic()
      graph.name = draft.name
      if (index === 2) graph.description = draft.description
      else graph.nodes[2].options.length = [300, 400, 500][j]
      return { graph, n: j + 1, at: created + 'T1' + j + ':00', actor: owner as Role }
    })
    return {
      id,
      owner,
      created,
      saved: created + 'T14:00',
      revision: 1,
      draft,
      enabled: !index,
      history,
    }
  })
  const jobs = ['运行成功', '运行失败', '运行中', '等待中', '已取消', '运行成功'].map(
    (state, i) => ({
      id: 'J' + (i + 1),
      flow: i === 4 ? 'R' : 'P',
      n: i === 4 ? 1 : 3,
      state,
      at: i === 5 ? day(7) + 'T23:59:59' : i === 0 ? day(6) + 'T00:00' : day(1) + 'T10:0' + i,
    }),
  )
  const operators = actions.map(defaultOperator)
  return { flows, jobs, operators, plans: [] }
}
export const defaultOperator = (kind: Kind): Operator => ({
  kind,
  name: titles[kind],
  users: ['a', 'editor'],
  enabled: kind !== 'notify',
  robot: '知识助手',
  group: '',
  alias: 'local://notice',
  revision: 1,
})
export function project(studio: Studio, role: Role, libraries?: LibraryView[]): Studio {
  const visible = studio.flows.filter((f) => allows(f, role, 'view'))
  const flows = visible.flatMap((f) => {
    const edit = allows(f, role, 'edit') || allows(f, role, 'publish')
    const v = current(f)
    if (!edit && !v && !allows(f, role, 'manage')) return []
    const histories = edit || allows(f, role, 'logs') ? f.history : v ? [v] : []
    const draft = edit ? f.draft : (v?.graph ?? emptyGraph())
    const safe = (graph: Graph): Graph => {
      if (!libraries) return graph
      return {
        ...graph,
        variables: edit ? graph.variables : [],
        nodes: graph.nodes.map((n) =>
          (n.kind === 'write' || libraryTools.includes(n.kind)) &&
          !libraries.some(
            (l) =>
              l.id === n.target &&
              l.state === '使用中' &&
              (!(n.update || n.document) ||
                l.items.some((i) => i.id === n.document && available(l, i))) &&
              (n.folder === '0' || l.items.some((i) => i.id === n.folder && available(l, i))),
          )
            ? { ...n, target: '', title: '', folder: '', metadata: {}, document: '' }
            : n,
        ),
      }
    }
    return [
      {
        ...f,
        draft: safe(draft),
        history: histories.map((h) => ({ ...h, graph: safe(h.graph) })),
        members: allows(f, role, 'manage')
          ? f.members
          : { [role]: abilities.filter((a) => allows(f, role, a)) },
      },
    ]
  })
  const jobs = studio.jobs.flatMap((j) => {
    const f = visible.find((f) => f.id === j.flow)
    if (!f || !allows(f, role, 'logs')) return []
    const canSee = (r: Pick<Receipt, 'library' | 'item' | 'version'>) =>
      !libraries ||
      libraries.some(
        (l) =>
          l.state === '使用中' &&
          l.id === r.library &&
          l.items.some(
            (i) => i.id === r.item && available(l, i) && i.versions?.some((v) => v.n === r.version),
          ),
      )
    const hidden = j.exec?.source && !canSee(j.exec.source)
    const { key, ...rest } = j
    return [
      {
        ...rest,
        key: key ? 'accepted' : undefined,
        hiddenReceipt: j.receipts?.some((r) => !canSee(r)),
        receipts: j.receipts?.filter(canSee).map((r) => ({ ...r, delivery: undefined })),
        exec: j.exec
          ? {
              ...j.exec,
              source: hidden ? undefined : j.exec.source,
              lease: undefined,
              pending: j.exec.pending ? { ...j.exec.pending, delivery: '' } : undefined,
            }
          : undefined,
      },
    ]
  })
  return {
    groups: role === 'a' ? studio.groups : undefined,
    flows,
    jobs,
    operators:
      role === 'a'
        ? studio.operators
        : visible.length
          ? studio.operators.map((o) => ({
              ...o,
              users: o.users.filter((r) => r === role),
              robot: '',
              group: '',
              alias: '',
            }))
          : [],
    plans: visible.some((f) => allows(f, role, 'edit')) ? studio.plans : [],
  }
}
export function week(jobs: Job[], now = Date.now()) {
  const start = beijing(now - 6 * 86400000).slice(0, 10),
    last = beijing(now).slice(0, 10)
  const rows = jobs.filter((j) => j.at >= start && j.at.slice(0, 10) <= last)
  const ok = rows.filter((j) => j.state === '运行成功').length,
    fail = rows.filter((j) => j.state === '运行失败').length
  return {
    rows,
    start,
    last,
    ok,
    fail,
    rate: ok + fail ? ((ok * 100) / (ok + fail)).toFixed(1) + '%' : '--',
  }
}
export const permitted = (ops: Operator[], k: Kind, role: Role) =>
  !actions.includes(k) || ops.some((o) => o.kind === k && o.enabled && o.users.includes(role))
export function identity(g: Graph) {
  if (!g.name.trim() || charCount(g.name.trim()) > 50) return '流程名称须为 1–50 个字符'
  if (charCount(g.description) > 50) return '流程描述最多 50 个字符'
  return ''
}
export const optionTerms = (value: string) => [
  ...new Set(
    value
      .split(/[，,；;\n]/)
      .map((v) => v.trim())
      .filter(Boolean),
  ),
]
export const destinations = (libs: LibraryView[]) =>
  libs.filter((l) => l.state === '使用中' && l.level >= 4 && l.type === '通用知识库' && !l.sample)
export const folders = (l?: LibraryView) =>
  l?.items.filter((i) => available(l, i) && i.access >= 4 && i.kind === 'folder') ?? []
export const documents = (n: Node, l?: LibraryView) =>
  l?.items.filter(
    (i) =>
      available(l, i) &&
      i.access >= 4 &&
      i.kind === 'file' &&
      i.parent === n.folder &&
      !i.versions?.at(-1)?.due &&
      i.versions?.length !== 0,
  ) ?? []
export const differences = (a: Graph | undefined, b: Graph) => {
  if (!a) return ['首次发布，共 ' + b.nodes.length + ' 个节点（含结束）']
  const list: string[] = []
  if (a.name !== b.name) list.push('流程名称')
  if (!same(a.variables, b.variables)) list.push('流程变量')
  if (a.description !== b.description) list.push('流程描述')
  if (!same(a.edges, b.edges)) list.push('执行连线')
  for (const [i, n] of b.nodes.entries()) {
    const prev = a.nodes.find((p) => p.id === n.id)
    if (!same(n, prev)) {
      const fields = prev
        ? Object.keys(n)
            .filter((key) => !same(n[key as keyof Node], prev[key as keyof Node]))
            .map(
              (k) =>
                ({
                  name: '名称',
                  options: '参数',
                  input: '输入引用',
                  titleRef: '标题引用',
                  metadata: '字段映射',
                  target: '目标库',
                  folder: '目录',
                  title: '标题',
                })[k] ?? '配置',
            )
        : ['新增']
      list.push('#' + (i + 1) + ' ' + n.name + ' · ' + [...new Set(fields)].join('、'))
    }
  }
  for (const n of a.nodes) if (!b.nodes.some((m) => m.id === n.id)) list.push('移除 ' + n.name)
  return list
}
