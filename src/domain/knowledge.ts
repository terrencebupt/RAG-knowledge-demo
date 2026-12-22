import { cap, scopeOf, teamGrant } from './permissions'
import type { Sheet, Template, Connection, MapNode } from './advanced'
import { beijing, sizeOf, MB, published, type Version, type Period } from './documents'
import type { Role, ArticleSummary } from './model'

export const types = ['通用知识库', '数据库直连', '结构化知识库'] as const
export const scopes = ['成员可见', '企业内部成员可见', '公开问答（不可查看）'] as const
export const rights = [
  '无授权',
  '仅问答',
  '仅可查看',
  '可查看/下载',
  '可编辑',
  '可管理',
  '所有者',
] as const
export const members = {
  a: '甲 · 维护者',
  b: '乙 · 阅读者',
  editor: '丙 · 编辑者',
  qa: '丁 · 问答用户',
  guest: '戊 · 普通成员',
  outside: '外部协作者',
  team: '业务团队',
}
export const processes = [
  '全部',
  '待处理',
  '解析中',
  '已解析',
  '等待准入',
  '发布中',
  '处理完成',
  '处理失败',
  '已取消',
]
export const widgets = ['快捷入口', '动态', '热门文档', '热门应用'] as const
export const layouts = ['通栏一列', '主次 2∶1', '侧重 1∶2', '双栏等宽', '三栏等宽']
export const grids = ['1fr', '2fr 1fr', '1fr 2fr', '1fr 1fr', '1fr 1fr 1fr']
export const tags = ['制度', '财务', '业务', '运营', '培训', '产品']
export const models = ['BGE-M3 · 1024 维', 'BGE-small-zh · 512 维']
export const strategies = ['默认解析策略', '精细解析策略']
export const chunks = ['语义分块', '固定长度', '分隔符', '大模型分块']
export type Grants = Record<string, number>
export type Widget = { kind: (typeof widgets)[number]; title: string; limit: number }
export type Layout = { style: number; columns: Widget[][] }
export type ResourceState = '使用中' | '已归档' | '已删除'
export type Item = {
  id: string
  name: string
  parent: string
  kind: 'folder' | 'file' | 'qa' | 'table'
  table?: Sheet
  online?: 'text' | 'sheet'
  saved?: string
  attributes?: Record<string, string>
  state: ResourceState
  grants: Grants
  created: string
  updated: string
  author: string
  createdBy?: Role
  editor: string
  start: string
  end: string
  process: string
  body: string
  sample?: string
  views: number
  versions?: Version[]
  published?: number
  labels?: string[]
  metadata?: string
  marks?: Partial<
    Record<
      Role,
      {
        liked?: boolean
        favorite?: boolean
        watching?: boolean
        favoriteAt?: string
        watchingAt?: string
      }
    >
  >
}
export type Config = {
  embedding: string
  strategy: string
  model: string
  creativity: number
  diversity: number
  summary: string
  chunk: string
  length?: number
  overlap?: number
  separator?: string
}
export type Draft = {
  name: string
  category: string
  intro: string
  tags: string[]
  type: (typeof types)[number]
  scope: (typeof scopes)[number]
  external: boolean
  grants: Grants
  config?: Config
}
export type Library = Draft & {
  id: string
  owner: Role
  creator?: Role
  state: ResourceState
  created: string
  revision: number
  sample?: boolean
  financeRevoked?: boolean
  limitGB?: number
  sampleMB?: number
  personal: boolean
  items: Item[]
  layout: Layout[]
  task?: string
  events: string[]
  summary?: string
  source?: string
  fields?: string[]
  templates?: Template[]
  mapBatch?: string
  nodes?: MapNode[]
  initialized?: boolean
  connection?: Connection
  configHistory?: Config[]
  qaBatches?: string[]
}
export type Knowledge = {
  libraries: Library[]
  categories: string[]
  following: Partial<Record<Role, string[]>>
  followTimes?: Partial<Record<Role, Record<string, string>>>
  accessRevision: number
}
export const initialConfig = (): Config => ({
  embedding: models[0],
  strategy: strategies[0],
  model: '通用文本模型',
  creativity: 90,
  diversity: 70,
  summary: '',
  chunk: chunks[0],
  length: 1024,
  overlap: 128,
  separator: '',
})
export function draft(): Draft {
  return {
    name: '',
    category: '',
    intro: '',
    tags: [],
    type: types[0],
    scope: scopes[0],
    external: false,
    grants: {},
    config: initialConfig(),
  }
}
export const widget = (kind: Widget['kind']): Widget => ({ kind, title: kind, limit: 5 })
export function makeLibrary(id: string, owner: Role, fields: Draft, created: string): Library {
  return {
    ...fields,
    id,
    owner,
    created,
    state: '使用中',
    revision: 1,
    personal: false,
    items: [],
    events: [],
    layout: [
      { style: 0, columns: [[widget('快捷入口')]] },
      { style: 3, columns: [[widget('动态')], [widget('热门文档')]] },
    ],
  }
}
export function newItem(
  id: string,
  name: string,
  parent: string,
  date: string,
  author: string,
  kind: Item['kind'] = 'folder',
): Item {
  return {
    id,
    name,
    parent,
    kind,
    state: '使用中',
    grants: {},
    created: date,
    updated: date,
    author,
    editor: author,
    start: '',
    end: '',
    process: kind === 'folder' ? '—' : '处理完成',
    body: '',
    views: 0,
  }
}
export function knowledgeSeed(): Knowledge {
  const seeds = (id: string, name: string, date: string, owner: Role = 'a') =>
    makeLibrary(id, owner, { ...draft(), name }, '2026-12-' + date + ' 10:00')
  const a = seeds('A', '差旅制度库', '14'),
    b = seeds('B', '员工培训资料', '12', 'b'),
    s = seeds('S', '经营数据台账', '13'),
    r = seeds('R', '业务数据直连', '11'),
    p = seeds('personal', '个人知识库', '10')
  a.grants = { team: 2, editor: 4, qa: 1 }
  a.tags = ['制度', '财务']
  b.limitGB = 2
  b.tags = ['培训']
  s.tags = ['运营']
  b.grants = { a: 2 }
  a.intro = '出差申请、费用标准和归档要求。'
  a.source = '差旅制度文件夹'
  a.summary = '本库汇集出差审批流程、住宿标准和费用归档要求。'
  a.events = [
    '更新了差旅申请流程',
    '发布了住宿标准',
    '整理了交通费用说明',
    '新增出行资料目录',
    '更新了费用凭证清单',
    '创建了差旅制度库',
  ]
  const rows = [
    ['F', '出行资料', ''],
    ['X', '出差样例甲', '出发前提交行程及预算。返程后按规定办理归档。'],
    ['Q', '如何申请出差？', '在出行前提交申请，经负责人批准后安排行程。'],
    ['D02', '费用凭证清单', '核对行程单、费用凭证和申请说明。'],
    ['K1', '住宿标准', '按出行城市核对住宿上限，保留入住记录。'],
    ['K2', '交通费用说明', '城市间交通按实际行程填报。'],
    ['K3', '出差申请流程', '提交事由、出发日期、返程日期及预计费用。'],
    ['K4', '借款管理办法', '借款应在出差结束后及时核销。'],
    ['K5', '行程变更规则', '行程调整须说明原因并提交审批。'],
    ['K6', '费用结算指引', '请核对核销金额与实际支付金额。'],
    ['K7', '归档操作手册', '请将申请表和凭证统一归档。'],
    ['F1', '出行前检查表', '确认出差申请与行程安排。'],
  ]
  a.items = rows.map(([id, name, body], i) => ({
    ...newItem(
      id,
      name,
      i === 11 ? 'F' : '0',
      '2026-12-' + String(14 - i).padStart(2, '0'),
      i % 3 ? '甲' : '丙',
      id === 'F' ? 'folder' : id === 'Q' ? 'qa' : 'file',
    ),
    body,
    views: i ? 65 - i * 4 : 0,
    ...(id === 'K1' ? { start: '2026-12-01', end: '2026-12-31', editor: '丙' } : {}),
  }))
  s.type = types[2]
  r.type = types[1]
  r.config = undefined
  r.state = '已归档'
  p.personal = true
  return { libraries: [a, b, s, r, p], categories: [], following: {}, accessRevision: 0 }
}
export function libraryLevel(lib: Library, who: Role): number {
  return Math.min(cap(lib, who, 'knowledge', scopeOf(lib.id)), objectLevel(lib, who))
}
function objectLevel(lib: Library, who: Role) {
  if (who === 'c' || (who === 'b' && lib.financeRevoked)) return 0
  if (lib.owner === who) return 6
  if (lib.personal || (who === 'outside' && (!lib.external || !lib.grants[who]))) return 0
  return (
    lib.grants[who] ??
    teamGrant(lib, who, lib.grants) ??
    (lib.scope === scopes[1] ? 2 : lib.scope === scopes[2] ? 1 : 0)
  )
}
export function ancestors(lib: Library, parent: string) {
  const path: Item[] = []
  while (parent !== '0') {
    const folder = lib.items.find((i) => i.id === parent && i.kind === 'folder')
    if (!folder || path.includes(folder)) return null
    path.unshift(folder)
    parent = folder.parent
  }
  return path
}
export function itemLevel(lib: Library, item: Item, who: Role) {
  const cap = libraryLevel(lib, who)
  const chain = ancestors(lib, item.parent)
  if (!chain || lib.state !== '使用中') return 0
  if (cap === 6) return cap
  let result = cap
  for (const node of [...chain, item]) {
    if (result < 2) return result
    const direct = node.grants[who] ?? teamGrant(lib, who, node.grants)
    if (direct !== undefined) result = Math.min(cap, direct)
  }
  return result
}
export function available(lib: Library, item: Item) {
  return (
    item.state === '使用中' &&
    lib.state === '使用中' &&
    !!ancestors(lib, item.parent)?.every((i) => i.state === '使用中')
  )
}
export function effective(i: Period, day = beijing()) {
  return (
    (!i.start || i.start <= day) &&
    (!i.end || (i.end.length === 10 ? i.end >= day.slice(0, 10) : day < i.end))
  )
}
export function kbView(k: Knowledge, who: Role, day = beijing()) {
  const libraries = k.libraries.flatMap((lib) => {
    const level = libraryLevel(lib, who)
    if (level < 2 || (lib.state !== '使用中' && level < 5)) return []
    const items = lib.items.flatMap((item) => {
      const access = itemLevel(lib, item, who)
      const live = published(item)
      if (
        access < 2 ||
        (access < 4 && (!live || !effective(live, day))) ||
        (item.state === '已删除' && access < 5)
      )
        return []
      const parents = ancestors(lib, item.parent)
      if (
        !parents ||
        parents.some(
          (p) =>
            itemLevel(lib, p, who) < 2 ||
            (p.state !== '使用中' && !(item.state === '已删除' && access >= 5)),
        )
      )
        return []
      const visible =
        access < 4 && live && item.versions
          ? {
              ...item,
              versions: [{ ...live, review: undefined }],
              name: live.title,
              start: live.start,
              end: live.end,
              process: live.stage,
              editor: live.editor,
              updated: live.at.slice(0, 10),
            }
          : item
      return [
        {
          ...visible,
          process: access < 4 && item.table ? '处理完成' : visible.process,
          table:
            access < 4 && item.table
              ? { ...item.table, rows: item.table.live ?? [], imported: [] }
              : item.table,
          mine: item.createdBy
            ? item.createdBy === who
            : item.author === members[who as keyof typeof members]?.[0],
          changes:
            item.versions
              ?.filter((v) => v.attempts.length && (access >= 4 || !!v.publishedAt))
              .map(({ n, editor, at }) => ({ n, editor, at })) ?? [],
          marks: { [who]: item.marks?.[who] },
          grants: access >= 5 ? item.grants : {},
          access,
        },
      ]
    })
    return [
      {
        ...lib,
        connection: level >= 5 ? lib.connection : undefined,
        templates: level >= 4 ? lib.templates : undefined,
        nodes: level >= 5 ? lib.nodes : undefined,
        grants: level >= 5 ? lib.grants : {},
        events: level >= 5 ? lib.events : [],
        items,
        // 归档或回收后保留占用量，停用的正文不返回给目录。
        usedMB:
          (lib.sampleMB ?? 0) +
          (level >= 5 ? lib.items : items).reduce((n, i) => n + sizeOf(i), 0) / MB,
        retainedCount: level >= 5 ? lib.items.length : items.length,
        level,
        followedAt: k.followTimes?.[who]?.[lib.id],
        followed: k.following[who]?.includes(lib.id) ?? false,
      },
    ]
  })
  return {
    libraries,
    categories:
      who === 'a' ? k.categories : [...new Set(libraries.map((l) => l.category).filter(Boolean))],
    accessRevision: k.accessRevision,
    canAsk: k.libraries.some(
      (l) => l.state === '使用中' && libraryLevel(l, who) >= 1 && !l.personal,
    ),
  }
}
export type LibraryView = ReturnType<typeof kbView>['libraries'][number]
export type ItemView = LibraryView['items'][number]
export function kbHits(k: Knowledge, who: Role, day = beijing()): ArticleSummary[] {
  return kbView(k, who, day).libraries.flatMap((lib) =>
    lib.items.flatMap((i) => {
      const v = published(i)
      return i.kind !== 'folder' && available(lib, i) && v && effective(v, day)
        ? [
            {
              libraryId: lib.id,
              id: i.id,
              scope: lib.name,
              title: v.title,
              text: v.summary,
              qa: i.kind === 'qa',
              similar: v.similar,
            },
          ]
        : []
    }),
  )
}
export function itemPath(lib: string, i: Item) {
  return (
    '/knowledge/' +
    lib +
    '/' +
    i.id +
    '/' +
    (i.kind === 'folder' ? 'folder' : i.kind === 'qa' ? 'qa' : 'preview')
  )
}
export function charCount(text: string) {
  return Array.from(new Intl.Segmenter('zh').segment(text)).length
}
export function validateDraft(
  d: Draft,
  categories: string[],
  options?: import('./system').Catalog,
) {
  const errors: Record<string, string> = {}
  if (
    options &&
    d.tags.some((id) =>
      options.labels.some((t) => t.id === id && (!t.enabled || !t.scopes.includes('知识库'))),
    )
  )
    errors.tags = '标签已失效，请重选'
  if (!types.includes(d.type)) errors.type = '请选择知识库类型'
  if (!d.name.trim() || charCount(d.name.trim()) > 100) errors.name = '知识库名称须为 1–100 个字符'
  if (d.category && !categories.includes(d.category))
    errors.category = '分类已失效，请重新选择或清空'
  if (charCount(d.intro) > 255) errors.intro = '简介最多 255 个字符'
  if (!scopes.includes(d.scope)) errors.scope = '请选择可见范围'
  const c = d.config
  if (d.type !== types[1]) {
    if (!c || !(options?.embedding ?? models).includes(c.embedding))
      errors.embedding = '请选择可用的 Embedding 模型'
    if (!c || !(options?.strategies ?? strategies).includes(c.strategy))
      errors.strategy = '请选择可用的解析策略'
    if (!c?.model || (options && !options.llm.includes(c.model))) errors.model = '请选择可用模型'
    if (!c || !chunks.includes(c.chunk)) errors.chunk = '请选择分块策略'
    if (c) {
      for (const key of ['creativity', 'diversity'] as const)
        if (!Number.isInteger(c[key]) || c[key] < 0 || c[key] > 100)
          errors[key] = '请输入 0–100 的整数'
      if (c.chunk === chunks[0] || c.chunk === chunks[1]) {
        if (!Number.isInteger(c.length) || c.length! < 100 || c.length! > 4000)
          errors.length = '分块长度应为 100–4000 的整数'
        if (!Number.isInteger(c.overlap) || c.overlap! < 0 || c.overlap! >= c.length!)
          errors.overlap = '重叠须为非负整数且小于分块长度'
      }
      if (c.chunk === chunks[2] && !c.separator?.trim()) errors.separator = '请输入分隔符'
    }
  }
  return errors
}
