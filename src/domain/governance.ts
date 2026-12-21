import { beijing, type Policy } from './documents'
import type { Role } from './model'

export const dimensions = ['内容质量', '知识可信度', '检索可用性', '使用反馈']
export const grades = ['优秀', '良好', '一般', '较差', '危险', '未评分']
export const issueStates = [
  '等待审批',
  '待确认',
  '待分派',
  '处理中',
  '待验收',
  '已关闭',
  '已忽略',
] as const
export const checks = ['检索可用性', '重复检测', '内容完整性']
export type Issue = {
  id: string
  item: string
  type: string
  detection: string
  priority: string
  confidence: number
  state: (typeof issueStates)[number]
  assignee?: Role
  assignedBy?: Role
  deadline?: string
  completed?: string
  seen: string
  evidence?: string
  log: string[]
}
export type Plan = {
  id: string
  name: string
  policy: string
  time: string
  enabled: boolean
  next?: number
}
export type Inspection = {
  id: string
  plan: string
  policy: string
  name: string
  started: string
  due?: number
  fail: boolean
  reason?: string
  added: number
  total: number
  actor: Role
}
export type Score = {
  at: string
  values: (number | null)[]
  weights: number[]
  score: number | null
}
export type Health = {
  revision: number
  current: Score
  history: Score[]
  issues: Issue[]
  policy: Policy
  plans: Plan[]
  runs: Inspection[]
  pending?: { weights: number[]; due?: number; fail: boolean }
  dirty?: boolean
}
export const activeIssue = (i: Issue) => !['已关闭', '已忽略'].includes(i.state)
export const grade = (n: number | null) =>
  n === null
    ? '未评分'
    : n < 0 || n > 100 || !Number.isFinite(n)
      ? '待核'
      : n >= 90
        ? '优秀'
        : n >= 80
          ? '良好'
          : n >= 60
            ? '一般'
            : n >= 40
              ? '较差'
              : '危险'
export const display = (n: number | null) => (n === null ? '—' : n.toFixed(1))
export const percent = (n: number, d: number) =>
  d ? Number(((100 * n) / d).toFixed(2)) + '%' : '—'
export const mean = (values: number[]) =>
  values.length ? values.reduce((n, x) => n + x, 0) / values.length : null
export function weightError(w: number[]) {
  if (w.length !== 4 || w.some((x) => !Number.isInteger(x) || x < 0 || x > 100))
    return '各项须为 0–100 的整数'
  const diff = w.reduce((n, x) => n + x, 0) - 100
  return diff ? (diff > 0 ? '超出 ' : '还差 ') + Math.abs(diff) + '%，合计须为 100%' : ''
}
export function calculate(values: (number | null)[], weights: number[], at: string): Score {
  const score =
    values.length === 4 &&
    values.every((v) => v !== null && v >= 0 && v <= 100) &&
    !weightError(weights)
      ? values.reduce<number>((n, x, i) => n + x! * weights[i], 0) / 100
      : null
  return { values, weights, score, at }
}
export function finding(id: string, item: string, type: string, seen: string): Issue {
  return {
    id,
    item,
    type,
    seen,
    detection: '文档质检',
    priority: type === checks[0] ? '高' : '中',
    confidence: 95,
    state: '待确认',
    log: [seen + ' 检出' + type],
  }
}
export function initialHealth(id: string): Health {
  const a = id === 'A',
    b = id === 'B',
    at = '2026-12-14T16:00'
  const current = calculate(
    a
      ? [80, 60, 100, 40]
      : b
        ? [90, 90, 90, 80]
        : id === 'C'
          ? [0, 0, 0, 0]
          : [null, null, null, null],
    [30, 25, 25, 20],
    a || b || id === 'C' ? at : '',
  )
  const history: Score[] = a
    ? [{ ...current, at: '2026-12-14T10:00', score: 60, values: [60, 60, 60, 60] }, current]
    : b
      ? [{ ...current, values: [90, 90, 90, null] }]
      : []
  const issues: Issue[] = a
    ? [{ ...finding('I1', 'X', checks[0], at), state: '处理中', assignee: 'a' }]
    : b
      ? [
          finding('I2', '', checks[1], at),
          {
            ...finding('I3', '', checks[1], at),
            state: '已忽略',
            log: [at + ' 已忽略 · 样例误报'],
          },
        ]
      : []
  return {
    revision: 0,
    current,
    history,
    issues,
    policy: { enabled: false, policy: '', reviewers: [] },
    plans: [],
    runs: [],
  }
}
export function daily(history: Score[][], start: string, end: string) {
  const days = new Map<string, number[]>()
  for (const snapshots of history) {
    const last = new Map<string, Score>()
    for (const s of snapshots) {
      const day = s.at.slice(0, 10)
      if (day >= start && day <= end && s.at >= (last.get(day)?.at ?? '')) last.set(day, s)
    }
    for (const [day, s] of last)
      if (s.score !== null && grade(s.score) !== '待核')
        days.set(day, [...(days.get(day) ?? []), s.score])
  }
  const rows = []
  for (let t = Date.parse(start); t <= Date.parse(end); t += 86400000) {
    const day = beijing(t).slice(0, 10),
      values = days.get(day) ?? []
    rows.push({ day, value: mean(values), count: values.length })
  }
  return rows
}
export function observe(label: string, now = Date.now()) {
  const end = beijing(now).slice(0, 10),
    d = new Date(end),
    month = d.getUTCMonth()
  const start =
    label === '本周'
      ? d.getTime() - ((d.getUTCDay() + 6) % 7) * 86400000
      : Date.UTC(
          d.getUTCFullYear(),
          label === '本季度' ? month - (month % 3) : label === '近半年' ? month - 5 : month,
          1,
        )
  return { start: beijing(start).slice(0, 10), end }
}
type Summary = {
  id: string
  name: string
  current: Score
  history: Score[]
  issues: Issue[]
  docs: number
  dirty?: boolean
  pending?: Health['pending']
  sample?: boolean
}
export function dashboard(live: Summary[], group: string, start: string, end: string) {
  let libs = live
  const sample = (id: string, raw?: number): Summary => {
    const h = initialHealth(id)
    if (raw !== undefined)
      h.current = { ...h.current, values: Array(4).fill(raw), score: raw, at: '2026-12-14T16:00' }
    return {
      id,
      name: id === 'C' ? '零分样例' : id === 'D' ? '未评分样例' : '边界 ' + raw,
      current: h.current,
      history: h.history,
      issues: [],
      docs: id === 'C' ? 1 : 0,
      sample: true,
    }
  }
  if (group === '历史快照')
    libs = live
      .filter((l) => ['A', 'B'].includes(l.id))
      .map((l) => ({
        ...l,
        current: l.history.findLast((s) => s.at.startsWith('2026-12-14')) ?? l.current,
      }))
  if (group === '边界组') libs = [39.99, 40, 60, 79.99, 80, 90].map((v, i) => sample('T' + i, v))
  if (['评分组', '仅 C', '仅 D', '未评分有问题'].includes(group)) {
    const c = sample('C'),
      d = sample('D')
    if (group === '未评分有问题') d.issues.push(finding('I4', '', checks[2], end))
    libs =
      group === '仅 C'
        ? [c]
        : group === '仅 D'
          ? [d]
          : [...live.filter((l) => ['A', 'B'].includes(l.id)), c, d]
  }
  const rows = libs.map((l) => ({
    ...l,
    score: l.current.score,
    grade: grade(l.current.score),
    active: l.issues.filter(activeIssue),
  }))
  const scored = rows
    .filter((r) => r.score !== null && r.grade !== '待核')
    .sort((a, b) => b.score! - a.score! || a.id.localeCompare(b.id))
  const avg = mean(scored.map((r) => r.score!)),
    healthy = scored.filter((r) => r.score! >= 80).length
  const issues = rows.flatMap((r) => r.active),
    types = [...new Set(issues.map((i) => i.type))].map((type) => ({
      type,
      count: issues.filter((i) => i.type === type).length,
    }))
  const contribution = new Map<Role, number>()
  for (const r of rows)
    for (const i of r.issues)
      if (
        i.state === '已关闭' &&
        i.assignee &&
        i.completed &&
        i.completed.slice(0, 10) >= start &&
        i.completed.slice(0, 10) <= end
      )
        contribution.set(i.assignee, (contribution.get(i.assignee) ?? 0) + 1)
  const people = [...contribution].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  const dims = dimensions.map((name, i) => {
    const values = scored
      .flatMap((r) => {
        const snapshot = r.current
        const v = snapshot?.values[i]
        return v == null ? [] : [{ name: r.name, id: r.id, value: v }]
      })
      .sort((a, b) => b.value - a.value || a.id.localeCompare(b.id))
    return {
      name,
      value: mean(values.map((v) => v.value)),
      count: values.length,
      missing: scored.length - values.length,
      high: values[0]?.name,
      low: values.at(-1)?.name,
      updating: scored.filter((r) => r.pending || r.dirty).length,
    }
  })
  return { rows, scored, avg, healthy, issues, types, people, dims }
}
