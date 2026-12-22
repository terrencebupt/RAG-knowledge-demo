import { metadataFields as attributes } from './advanced'
import type { Version } from './documents'
export const ruleFields = [
  '文件大小',
  '正文字数',
  '创建时间',
  '更新时间',
  '文件名',
  '文件路径',
  '创建人',
  '业务标签',
  '文件类型',
  '文档语言',
  '来源类型',
  '元数据',
]
export { attributes }
export type Rule = {
  id: string
  name: string
  note: string
  field: string
  attribute: string
  kind?: import('./managedFields').Definition['kind']
  op: string
  values: string[]
  enabled: boolean
  version: number
}
export type Decision = '自动驳回' | '人工复核'
export type Binding = { rule: Rule; action: Decision }
export type AdmissionPlan = {
  id: string
  name: string
  version: number
  rules: Binding[]
  enabled: boolean
  draft: boolean
}
export const bindingName = (p: AdmissionPlan) => p.name + ' · v' + p.version
export const ruleType = (r: Rule) => {
  if (r.field === '元数据' && r.kind) return r.kind === '数字' ? '数值' : r.kind
  const key = r.field === '元数据' ? r.attribute : r.field
  if (['文件大小', '正文字数'].includes(key)) return '数值'
  if (['创建时间', '更新时间', '生效日期'].includes(key)) return '日期'
  return ['文件名', '文件路径', '来源说明', '部门', '业务编号'].includes(key) ? '文本' : '枚举'
}
export function operators(r: Rule) {
  switch (ruleType(r)) {
    case '数值':
    case '日期':
      return ['介于', '大于', '小于', '等于']
    case '文本':
      return ['包含', '等于']
    default:
      return ['属于']
  }
}
export const condition = (r: Rule) =>
  [
    r.field,
    r.attribute,
    r.op,
    r.values.join(r.op === '介于' ? ' 至 ' : '、'),
    r.field === '文件大小' ? '字节' : r.field === '正文字数' ? '字符' : '',
  ]
    .filter(Boolean)
    .join(' ')
export function ruleIssue(r: Rule, names = attributes) {
  const count = (s: string) => Array.from(new Intl.Segmenter('zh').segment(s)).length
  if (!r.name.trim() || count(r.name.trim()) > 20)
    return { target: 'name', message: '规则名称须为 1–20 字' }
  if (count(r.note) > 100) return { target: 'note', message: '规则说明最多 100 字' }
  if (!ruleFields.includes(r.field)) return { target: 'field', message: '请选择字段' }
  if (r.field === '元数据' && !names.includes(r.attribute))
    return { target: 'attribute', message: '请选择字段' }
  if (!operators(r).includes(r.op)) return { target: 'op', message: '请选择运算符' }
  const kind = ruleType(r),
    vs = r.values,
    expected = r.op === '介于' ? 2 : 1
  if (kind !== '枚举' && vs.length > expected)
    return { target: 'value1', message: '请完整填写条件值' }
  for (let i = 0; i < Math.max(expected, vs.length); i++) {
    const target = 'value' + (i + 1),
      value = vs[i]
    if (!value?.trim()) return { target, message: '请完整填写条件值' }
    if (kind === '数值' && (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value))))
      return { target, message: '请输入非负整数' }
    if (
      kind === '日期' &&
      (!/^\d{4}-\d\d-\d\d$/.test(value) ||
        !Number.isFinite(Date.parse(value)) ||
        new Date(value).toISOString().slice(0, 10) !== value)
    )
      return { target, message: '请选择有效日期' }
  }
  if (r.op === '介于' && (kind === '数值' ? +vs[0] > +vs[1] : vs[0] > vs[1]))
    return { target: 'value2', message: '起点不能大于终点' }
}
export function ruleError(r: Rule, names = attributes) {
  return ruleIssue(r, names)?.message ?? ''
}
export function matches(r: Rule, value: string | string[]): boolean {
  if (Array.isArray(value)) return value.some((v) => matches(r, v))
  if (!value) return false
  const norm = (x: string) => (ruleType(r) === '数值' ? Number(x) : x.trim().toLowerCase())
  const [a, b] = r.values.map(norm),
    v = norm(value)
  switch (r.op) {
    case '介于':
      return v >= a && v <= b
    case '大于':
      return v > a
    case '小于':
      return v < a
    case '等于':
      return v === a
    case '包含':
      return String(v).includes(String(a))
    default:
      return r.values.some((x) => norm(x) === v)
  }
}
export function evaluateRules(v: Version, rules: Binding[]) {
  const sub = v.submission
  return rules.map(({ rule, action }) => {
    const field = rule.field
    const value =
      field === '元数据'
        ? (sub?.attributes?.[rule.attribute] ??
          (rule.attribute === '来源说明' ? sub?.metadata : undefined))
        : sub?.facts?.[field]
    const hit = matches(rule, value ?? '')
    return {
      hit,
      action,
      name: rule.name,
      result: [
        action,
        rule.name + ' v' + rule.version,
        condition(rule),
        hit ? '命中' : '未命中',
      ].join(' · '),
    }
  })
}
