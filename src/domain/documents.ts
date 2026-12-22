import { evaluateRules } from './admissionRules'
import type { Item, Config } from './knowledge'
import type { Role } from './model'
export const MB = 1024 ** 2
export const batchMax = 100 * MB
export type Part = { page: number; text: string }
export type Period = { start: string; end: string }
export type Stage =
  '待处理' | '解析中' | '已解析' | '等待准入' | '发布中' | '处理完成' | '处理失败' | '已取消'
export const policies = ['标准复核', '自动拦截']
export type Policy = {
  enabled: boolean
  policy: string
  reviewers: Role[]
  rules?: import('./admissionRules').Binding[]
}
export type Review = Policy & { node: number; results: string[]; records: string[] }
export type Version = Period & {
  review?: Review
  strategyVersion?: string
  upload?: boolean
  flowJob?: string
  held?: boolean
  n: number
  title: string
  filename: string
  format: string
  bytes: number
  summary: string
  similar: string[]
  editor: string
  at: string
  note: string
  source: number
  count: number
  stage: Stage
  policy: string
  admission: string
  reviewed?: string
  publishedAt?: string
  attempts: { id: string; actor: Role; at: string; result?: string }[]
  due?: number
  fault?: '解析' | '发布'
  reason?: string
  retryStage?: '发布中' | '待处理'
  batch?: string
  config?: Config
  submission?: Period & {
    facts?: Record<string, string | string[]>
    attributes?: Record<string, string>
    title: string
    labels: string[]
    metadata: string
  }
}
export type Upload = Period & {
  name: string
  path: string[]
  file: File
  text: string
  parts: Part[]
  similar?: string[]
  note: string
  fault?: Version['fault']
  review?: boolean
}
export function beijing(t = Date.now()) {
  return new Date(t + 8 * 3600000).toISOString().slice(0, 16)
}
export function until(end: string) {
  return end.length === 10
    ? Date.parse(end + 'T00:00+08:00') + 86400000
    : Date.parse(end + '+08:00')
}
export function validPeriod(p: Period) {
  if (!p.start && !p.end) return true
  const start = Date.parse(p.start + (p.start.length === 10 ? 'T00:00' : '') + '+08:00')
  return start < until(p.end)
}
export function periodText(p: Period) {
  return p.start ? p.start.replace('T', ' ') + ' 至 ' + p.end.replace('T', ' ') : '永久有效'
}
export function sizeOf(i: Item) {
  return i.kind === 'folder' || i.table || i.versions?.length === 0
    ? 0
    : (i.versions?.at(-1)?.bytes ?? 2 * MB)
}
export function sizeText(bytes: number) {
  return bytes < 1024
    ? bytes + ' B'
    : bytes >= 1024 * MB
      ? +(bytes / MB / 1024).toFixed(1) + ' GB'
      : bytes < MB
        ? +(bytes / 1024).toFixed(1) + ' KB'
        : +(bytes / MB).toFixed(1) + ' MB'
}
export function preflight(name: string, bytes: number, total: number, remaining: number) {
  if (!name.trim() || Array.from(new Intl.Segmenter('zh').segment(name.trim())).length > 1000)
    return '文件名须为 1–1000 个字符'
  if (!Number.isSafeInteger(bytes) || bytes <= 0) return '空文件不可导入'
  if (total > batchMax) return '单批总量不能超过 100 MB'
  if (total > remaining) return '知识库剩余容量不足，当前可用 ' + sizeText(Math.max(0, remaining))
  return ''
}
export function qaError(name: string, text: string, similar: string[]) {
  if (!name.trim() || !text.trim()) return '标准问题和答案不能为空'
  const words = [name, ...similar].map((x) => x.trim().toLowerCase())
  if (words.includes('') || new Set(words).size !== words.length)
    return '相似问题不能为空或与已有问题重复'
  return ''
}
export function seeded(i: Item): Version {
  const pdf = i.id === 'X' || i.sample === 'D02'
  return {
    n: i.table?.version ?? 1,
    title: i.name,
    filename: i.name + (pdf ? '.pdf' : '.txt'),
    format: pdf ? 'pdf' : 'txt',
    source: 0,
    bytes: 2 * MB,
    summary: i.body,
    similar: [],
    editor: i.editor,
    at: i.updated,
    note: '',
    stage: '处理完成',
    count: i.id === 'X' ? 13 : 1,
    policy: '默认策略 · 免审',
    admission: '免准入',
    publishedAt: i.updated,
    attempts: [],
    start: i.start,
    end: i.end,
  }
}
export function seededParts(v: Version): Part[] {
  if (v.format !== 'pdf' || v.count === 1) return [{ page: 1, text: v.summary }]
  return travelPages()
}
export function travelPages(): Part[] {
  return [
    '出差样例甲 · 差旅制度库归档工作手册',
    '行程确认 · 确认出发地和目的地',
    '出行日期 · 按自然日记录行程',
    '交通记录 · 按出行顺序编号',
    '住宿记录 · 标明实际入住区间',
    '费用分类 · 区分交通和住宿',
    '金额核对 · 逐笔核对明细',
    '变更说明 · 行程变化时补充原因',
    '附件整理 · 按日期整理材料',
    '提交复核 · 确认申请信息无误',
    '进度查询 · 按申请编号查询',
    '归档要求 · 本次归档要交什么？',
    '本次归档需交行程单和费用凭证。',
  ].map((text, i) => ({ text, page: Math.min(i + 1, 12) }))
}
export const historyOf = (i: Item) => i.versions ?? [seeded(i)]
export const published = (i: Item) =>
  i.table && !i.table.live
    ? undefined
    : i.versions
      ? i.versions.find((v) => v.n === i.published)
      : seeded(i)
export function attempt(v: Version) {
  return v.attempts.at(-1)
}
export function startAttempt(v: Version, actor: Role, now: number) {
  v.attempts.push({ id: crypto.randomUUID(), actor, at: beijing(now) })
  v.stage = v.retryStage ?? '待处理'
  delete v.retryStage
  v.due = now + 900
  delete v.reason
}
export function conclude(v: Version, reason: string, now: number) {
  v.reviewed = beijing(now)
  if (reason) {
    v.admission = '已驳回'
    v.stage = '已解析'
    attempt(v)!.result = v.reason = reason
    delete v.due
  } else {
    v.admission = '已准入'
    v.stage = '发布中'
    v.due = now + 600
  }
}
export function evaluate(v: Version, now: number) {
  const r = v.review!
  if (r.rules) {
    const results = evaluateRules(v, r.rules)
    r.results = results.map((x) => x.result)
    const deny = results.find((x) => x.hit && x.action === '自动驳回')
    if (deny) conclude(v, '命中自动驳回规则 · ' + deny.name, now)
    else if (!r.reviewers.length)
      conclude(v, results.some((x) => x.action === '人工复核') ? '缺少人工审批节点' : '', now)
    else {
      v.stage = '等待准入'
      v.admission = '待审核'
      delete v.due
    }
    return
  }
  const text = [
    v.title,
    v.note,
    v.submission?.metadata,
    ...(v.submission?.labels ?? []),
    ...Object.values(v.submission?.attributes ?? {}),
  ].join(' ')
  const reject = text.includes('禁止入库')
  r.results = ['自动驳回 · 禁止入库 · ' + (reject ? '命中' : '未命中')]
  if (r.policy === policies[0])
    r.results.push('人工复核 · 复核 · ' + (text.includes('复核') ? '命中' : '未命中'))
  if (reject) conclude(v, '命中禁止入库规则', now)
  else if (!r.reviewers.length) conclude(v, '', now)
  else {
    v.stage = '等待准入'
    v.admission = '待审核'
    delete v.due
  }
}
export function advance(v: Version, id: string, now: number) {
  const run = attempt(v)
  if (!run || id !== run.id || !v.due || v.due > now) return false
  v.due = now + 600
  if (
    (v.stage === '解析中' && v.fault === '解析') ||
    (v.stage === '发布中' && v.fault === '发布')
  ) {
    v.retryStage = v.stage === '发布中' ? '发布中' : '待处理'
    v.stage = '处理失败'
    v.reason = run.result = v.fault + '失败（本地模拟），请重试'
    delete v.fault
    delete v.due
  } else if (v.stage === '待处理') v.stage = '解析中'
  else if (v.stage === '解析中') v.stage = '已解析'
  else if (v.stage === '已解析') {
    if (v.review) evaluate(v, now)
    else if (v.admission === '免准入') v.stage = '发布中'
    else {
      v.stage = '等待准入'
      v.admission = '待审核'
    }
  } else if (v.stage === '等待准入') {
    v.reviewed = beijing(now)
    v.admission = '已准入'
    v.stage = '发布中'
  } else if (v.stage === '发布中') {
    v.publishedAt = beijing(now)
    run.result = v.stage = '处理完成'
    delete v.due
  } else return false
  return true
}
export function mergeParts(parts: Part[], indexes: number[]) {
  const order = [...new Set(indexes)].sort((a, b) => a - b)
  if (order.length < 2 || order.some((n, i) => !parts[n] || n !== order[0] + i))
    throw Error('请至少选择两条连续切片')
  const result = parts.slice()
  result.splice(order[0], order.length, {
    page: parts[order[0]].page,
    text: order.map((n) => parts[n].text).join('\n'),
  })
  return result
}
