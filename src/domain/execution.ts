import type { Role } from './model'
import type { Graph, Job, Studio, Receipt } from './pipeline'
import { order } from './graph'

export const faults = [
  '正常',
  '首次解析失败',
  '模型超时',
  '空间不足',
  '写入中断',
  '回执超时 · 已接收',
  '回执超时 · 未接收',
  '可选通知失败',
  '必需通知失败',
  '批量部分失败',
  '配置失效',
] as const
export type Fault = (typeof faults)[number]
export type ImportRef = Omit<Receipt, 'count' | 'at'>
export type StepLog = {
  id: string
  label: string
  state: string
  elapsed: number
  input: string
  output: string
  reason?: string
}
export type Unit = { slot: number; state: string; steps: StepLog[]; cursor: number }
export type Execution = {
  actor: Role
  root: string
  fault: Fault
  created: number
  started?: number
  ended?: number
  due?: number
  cancel?: boolean
  source?: ImportRef
  lease?: { owner: string; revision: number; until: number }
  revision: number
  pending?: { delivery: string; since: number; checks: number }
  warning?: string
  units: Unit[]
  index: number
  retryOf?: string
  retryId?: string
  needsRevision?: boolean
  notification?: string
}
export const stamp = (now = Date.now()) => new Date(now + 28800000).toISOString().slice(0, 19)
export const currentUnit = (x: Execution) => x.units[x.index]
export const currentStep = (x: Execution) => currentUnit(x)?.steps[currentUnit(x).cursor]
export const running = (j: Job) => j.state === '等待中' || j.state === '运行中'
export const releaseOf = (studio: Studio, j: Job) =>
  studio.flows.find((f) => f.id === j.flow)?.history.find((h) => h.n === j.n)
export const unitLabel = (slot: number) => (slot ? '样例 X · ' + (slot + 1) : '样例 X')
export function execution(
  graph: Graph,
  actor: Role,
  root: string,
  fault: Fault = '正常',
  now = Date.now(),
  slots = fault === '批量部分失败' ? [0, 1, 2] : [0],
): Execution {
  const steps = order(graph).sorted.map((n) => ({
    id: n.id,
    label: n.name,
    state: '未执行',
    elapsed: 0,
    input: '',
    output: '',
  }))
  if (fault.includes('通知失败') && !graph.nodes.some((n) => n.kind === 'notify'))
    steps.splice(-1, 0, {
      id: 'notice',
      label: '交付通知（模拟）',
      state: '未执行',
      elapsed: 0,
      input: '',
      output: '',
    })
  return {
    actor,
    root,
    fault,
    created: now,
    due: now + 1100,
    revision: 0,
    index: 0,
    units: slots.map((slot) => ({
      slot,
      state: '等待中',
      steps: structuredClone(steps),
      cursor: 0,
    })),
  }
}
export function wakeAt(j: Job) {
  const x = j.exec
  return x && running(j) && x.due !== undefined ? Math.max(x.due, x.lease?.until ?? 0) : Infinity
}
export function claim(studio: Studio, owner: string, now: number) {
  const j = studio.jobs.filter((j) => wakeAt(j) <= now).sort((a, b) => wakeAt(a) - wakeAt(b))[0]
  if (!j?.exec) return
  const x = j.exec
  x.lease = { owner, revision: ++x.revision, until: now + 8000 }
  return { id: j.id, ...x.lease }
}
export function owns(j: Job, lease: NonNullable<Execution['lease']>, now: number) {
  const held = j.exec?.lease
  return (
    running(j) &&
    held?.owner === lease.owner &&
    held.revision === lease.revision &&
    now < held.until
  )
}
export function finish(j: Job, state: string, now: number) {
  const x = j.exec!
  j.state = state
  x.ended = now
  delete x.due
  delete x.lease
  delete x.cancel
}
export function stop(j: Job, now: number) {
  const x = j.exec!,
    unit = currentUnit(x),
    step = currentStep(x)
  if (step && step.state !== '成功') {
    step.state = '已取消'
    step.reason = '用户请求取消'
  }
  if (unit) unit.state = '已取消'
  for (const u of x.units) if (u.state === '等待中') u.state = '未执行'
  finish(j, '已取消', now)
}
export function advanceUnit(j: Job, now: number, status: string) {
  const x = j.exec!
  currentUnit(x).state = status
  if (x.index + 1 < x.units.length) {
    x.index++
    x.due = now + 300
    return
  }
  finish(j, x.units.some((v) => v.state === '失败') ? '运行失败' : '运行成功', now)
}
export function failStep(j: Job, reason: string, now: number) {
  const x = j.exec!,
    step = currentStep(x)
  j.reason = reason
  if (step)
    Object.assign(step, { reason, state: '失败', elapsed: Math.max(1, now - (x.due ?? now) + 300) })
  advanceUnit(j, now, '失败')
}
export function nextStep(j: Job, now: number) {
  const x = j.exec!
  if (++currentUnit(x).cursor === currentUnit(x).steps.length) advanceUnit(j, now, '成功')
  else {
    currentStep(x).state = '运行中'
    x.due = now + 390
  }
}
export function runLabel(j: Job) {
  return j.exec?.pending ? '正在核对写入结果' : j.exec?.cancel ? '正在取消' : j.state
}
export function duration(ms: number | undefined) {
  return ms === undefined ? '—' : ms < 1000 ? ms + ' ms' : (ms / 1000).toFixed(1) + ' 秒'
}
export const runId = () => 'RUN-' + crypto.randomUUID().slice(0, 12)
export function filtered(
  studio: Studio,
  q: { from: string; to: string; term: string; state: string; flow: string },
) {
  return studio.jobs
    .filter((j) => {
      const name = releaseOf(studio, j)?.graph.name ?? ''
      return (
        (!q.flow || j.flow === q.flow) &&
        (!q.from || j.at.slice(0, 10) >= q.from) &&
        (!q.to || j.at.slice(0, 10) <= q.to) &&
        (!q.state || q.state === '全部结果' || q.state === j.state) &&
        name.toLowerCase().includes(q.term.trim().toLowerCase())
      )
    })
    .sort(
      (a, b) =>
        b.at.localeCompare(a.at) ||
        (b.acceptedAt ?? b.exec?.created ?? 0) - (a.acceptedAt ?? a.exec?.created ?? 0) ||
        b.id.localeCompare(a.id),
    )
}
