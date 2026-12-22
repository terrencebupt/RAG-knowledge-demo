import { newItem, models, type Knowledge, type Library, type Config, type Item } from './knowledge'
import type { Role } from './model'
import { published, qaError, type Part } from './documents'

export type Field = { name: string; type: '文本' | '数字' | '日期'; required: boolean }
export type Sheet = {
  fields: Field[]
  rows: string[][]
  live?: string[][]
  version: number
  imported: string[]
  embedding?: string
}
export type Online = {
  template?: { id: string; version: number }
  title: string
  text: string
  grid?: string[][]
}
export type Template = {
  id?: string
  version?: number
  title: string
  text: string
  category: string
}
export type DataModel = { name: string; table: string; source: string; columns: string[] }
export type Connection = { source: string; active: boolean; models: DataModel[] }
export const sources = ['财务样例库', '业务样例库', '不可用样例源']
export const tables = [
  {
    name: '费用明细',
    columns: ['单据编号', '部门', '金额'],
    rows: [
      ['BX-001', '财务部', '650'],
      ['BX-002', '运营部', '1200'],
    ],
  },
  {
    name: '业务统计',
    columns: ['月份', '业务线', '数量'],
    rows: [
      ['2026-10', '零售', '52'],
      ['2026-11', '对公', '81'],
    ],
  },
]
export function queryModels(db: Connection | undefined, term: string) {
  if (!db?.active) return []
  return db.models
    .filter((model) => model.source === db.source)
    .flatMap((model) => {
      const table = tables.find((t) => t.name === model.table)!
      return table.rows.flatMap((r, index) => {
        const text = table.columns
          .flatMap((c, n) => (model.columns.includes(c) ? [c + ' ' + r[n]] : []))
          .join('　')
        if (!(model.name + ' ' + text).toLowerCase().includes(term)) return []
        return [
          {
            title: model.name,
            id: model.name,
            qa: false,
            version: 1,
            ordinal: index + 1,
            page: 1,
            text,
            score: 0.9,
          },
        ]
      })
    })
}
export const qaFields: Field[] = ['标准问题', '相似问题', '答案'].map((name, i) => ({
  name,
  type: '文本',
  required: i !== 1,
}))
export const metadataFields = ['来源说明', '部门', '业务编号', '生效日期']
export function checkFields(fields: Field[]) {
  const names = fields.map((f) => f.name.trim().toLowerCase())
  if (
    !names.length ||
    names.includes('') ||
    fields.some((f) => !['文本', '数字', '日期'].includes(f.type))
  )
    return '请完整填写至少一个字段'
  return new Set(names).size === names.length ? '' : '字段名不能重复'
}
export function rowError(fields: Field[], row: string[], qa = false) {
  if (row.length !== fields.length) return '列数不匹配'
  if (qa) return qaError(row[0], row[2], similar(row[1]))
  for (const [n, f] of fields.entries()) {
    const value = row[n].trim()
    if (!value) {
      if (f.required) return f.name + '为必填项'
      continue
    }
    if (
      f.type === '数字' &&
      (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(value) || !Number.isFinite(Number(value)))
    )
      return f.name + '须为数字'
    if (f.type === '日期' && !validDate(value)) return f.name + '须为有效日期'
  }
  return ''
}
export const similar = (value: string) =>
  value.trim() ? value.split(/[；;]/).map((t) => t.trim()) : []
export const validDate = (value: string) =>
  /^\d{4}-\d\d-\d\d$/.test(value) &&
  Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 10) === value
export const recordText = (sheet: Sheet, row: string[]) =>
  sheet.fields.map((f, i) => f.name + ' ' + row[i]).join('　')
export const mapStates = [
  '全部索引状态',
  '失败或缺失',
  '等待处理',
  '处理中',
  '已完成',
  '失败',
  '缺失或待更新',
  '核对不可用',
]
export type MapNode = {
  name: string
  type: string
  state: string
  reason?: string
  due?: number
  fail?: boolean
  actor?: Role
  batch?: string
  attempts: number
}
export const abnormal = (node: MapNode) => ['失败', '缺失或待更新'].includes(node.state)
export function initialize(k: Knowledge) {
  for (const lib of k.libraries) {
    lib.fields ??= ['来源说明']
    lib.nodes ??=
      lib.id === 'A'
        ? [
            '出行资料',
            '申请与审批',
            '费用结算',
            '交通费用',
            '住宿标准',
            '制度解读',
            '核销指引',
            '借款流程',
            '境外差旅',
            '票据管理',
            '行程变更',
            '归档要求',
          ].map((name, i) => ({
            name,
            type: i === 0 ? '目录' : '知识点',
            state:
              i === 2
                ? '失败'
                : i === 8
                  ? '核对不可用'
                  : [5, 10].includes(i)
                    ? '缺失或待更新'
                    : '已完成',
            reason: i === 2 ? '索引生成超时' : i === 8 ? '暂无法判断，请刷新' : undefined,
            attempts: 0,
          }))
        : []
    if (lib.id === 'S' && !lib.initialized) {
      const item = newItem('T1', '月度经营指标', '0', '2026-12-13', '甲', 'table')
      const rows = Array.from({ length: 42 }, (_, i) => [
        'YY-' + String(i + 1).padStart(3, '0'),
        String(1200 + i * 35),
        '2026-12-' + String((i % 12) + 1).padStart(2, '0'),
      ])
      item.table = {
        fields: [
          { name: '编号', required: true, type: '文本' },
          { name: '数值', required: true, type: '数字' },
          { name: '日期', required: false, type: '日期' },
        ],
        rows,
        live: structuredClone(rows),
        version: 1,
        imported: [],
      }
      item.body = rows.map((r) => recordText(item.table!, r)).join('\n')
      lib.items.push(item)
      lib.initialized = true
    }
  }
}
export function stale(l: Library, i: Item) {
  const v = published(i)
  return (
    !!v &&
    !!l.config &&
    (i.table?.embedding ?? v.config?.embedding ?? models[0]) !== l.config.embedding
  )
}
export function splitText(body: string, config?: Config, page = 1) {
  const parts: Part[] = []
  const length = config?.length || 500,
    step = Math.max(1, length - (config?.overlap || 0))
  const separator = config?.chunk === '分隔符' ? config.separator?.replaceAll('\\n', '\n') : ''
  for (const text of separator ? body.split(separator) : [body]) {
    for (let n = 0; n < text.length; n += step) {
      const section = text.slice(n, n + length).trim()
      if (section) parts.push({ page, text: section })
      if (n + length >= text.length) break
      if (parts.length > 10000) throw Error('切片过多，请调整长度或重叠')
    }
  }
  return parts
}
export function advanceMap(l: Library, now: number, canRun: (who: Role) => boolean) {
  let changed = false
  for (const n of l.nodes ?? []) {
    if (!n.due || n.due > now) continue
    changed = true
    if (!n.actor || !canRun(n.actor)) n.reason = '权限已变化'
    else if (n.state === '等待处理') {
      n.state = '处理中'
      n.due = now + 650
      continue
    } else if (n.fail) n.reason = '模拟索引超时'
    n.state = n.reason ? '失败' : '已完成'
    delete n.due
  }
  return changed
}
