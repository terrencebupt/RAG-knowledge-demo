import { system } from '../domain/system'
import { bindingName } from '../domain/admissionRules'
import { beijing, until, conclude, policies, type Policy, type Version } from '../domain/documents'
import { roles, type Meta, type Role } from '../domain/model'
import { available, itemLevel, libraryLevel, type Library, type Item } from '../domain/knowledge'
import {
  activeIssue,
  calculate,
  checks,
  finding,
  initialHealth,
  weightError,
  type Health,
  type Plan,
  type Inspection,
} from '../domain/governance'
import type { Task } from '../domain/workbench'

export type Decision = { item: string; n: number; node: number }
export type Operation =
  | { op: 'score'; weights: number[]; fail: boolean }
  | { op: 'policy'; config: Policy }
  | { op: 'decide'; entries: Decision[]; reject: boolean; note: string }
  | { op: 'issue'; id: string; action: string; person: Role; deadline: string; note: string }
  | { op: 'plan'; name: string; policy: string; periodic: boolean; time: string }
  | { op: 'toggle' | 'run' | 'retry'; id: string; fail?: boolean }
export type GovernanceCommand = { library: string; revision: number; intent: Operation }
const staff = (l: Library, doc?: Item) =>
  (Object.keys(roles) as Role[]).filter(
    (r) => libraryLevel(l, r) >= 4 && (!doc || itemLevel(l, doc, r) >= 4),
  )
const usable = (l: Library) => l.type === '通用知识库' && l.state === '使用中' && !l.personal
const visible = (l: Library, id: string, r: Role) =>
  !id || l.items.some((i) => i.id === id && available(l, i) && itemLevel(l, i, r) >= 4)
const reviewable = (l: Library, i: Item, v: Version, who: Role, now = Date.now()) =>
  v.stage === '等待准入' &&
  v.review?.reviewers[v.review.node] === who &&
  v === i.versions?.at(-1) &&
  (!v.end || until(v.end) > now) &&
  available(l, i) &&
  itemLevel(l, i, who) >= 4
export function governanceView(m: Meta, who: Role) {
  const tasks: Task[] = []
  const rows = m.knowledge.libraries.flatMap((l) => {
    const level = libraryLevel(l, who),
      summaryOnly = level < 4
    if (!usable(l) || (summaryOnly && !(who === 'a' && l.id === 'B' && level >= 2))) return []
    const h = m.governance?.[l.id] ?? initialHealth(l.id)
    const manage = level >= 5
    const issues = h.issues
      .filter(
        (i) =>
          visible(l, i.item, who) && (manage || i.assignee === who || (summaryOnly && !i.item)),
      )
      .map((i) => ({
        ...i,
        people: manage
          ? staff(
              l,
              l.items.find((d) => d.id === i.item),
            )
          : [],
      }))
    for (const i of issues)
      if (i.assignedBy && i.assignee)
        tasks.push({
          id: l.id + '-' + i.id,
          title: i.type + ' · ' + l.name,
          detail: i.state + ' · 截止 ' + i.deadline,
          initiator: i.assignedBy,
          assignee: i.assignee,
          done: ['已关闭', '待验收'].includes(i.state) ? [i.assignee] : [],
          status: i.state === '处理中' ? '待处理' : '已完成',
          at: i.log.at(-1)!.slice(0, 16).replace('T', ' '),
          issuePath: '/knowledge/' + l.id + '/health/issues?issue=' + i.id,
        })
    const reviews = summaryOnly
      ? []
      : l.items
          .flatMap((i) =>
            !available(l, i) || itemLevel(l, i, who) < 4
              ? []
              : (i.versions ?? []).flatMap((v) => {
                  const r = v.review
                  if (!r || !r.results.length) return []
                  const reviewer = r.reviewers[r.node]
                  const paused =
                    v.stage === '等待准入' &&
                    (!staff(l, i).includes(reviewer) || !!(v.end && until(v.end) <= Date.now()))
                  return [
                    {
                      item: i.id,
                      n: v.n,
                      node: r.node,
                      key: i.id + '-' + v.n,
                      v,
                      reviewer,
                      paused,
                      mine: reviewable(l, i, v, who),
                      channel: v.flowJob ? '知识加工' : '知识库',
                      status: paused ? '已暂停' : v.admission,
                    },
                  ]
                }),
          )
          .sort((a, b) => b.v.at.localeCompare(a.v.at) || b.n - a.n)
    const view = manage ? h : initialHealth('')
    if (!manage && !summaryOnly) view.policy = { ...h.policy, reviewers: [] }
    return [
      {
        id: l.id,
        name: l.name,
        docs: l.items.filter(
          (i) => i.kind !== 'folder' && available(l, i) && itemLevel(l, i, who) >= 2,
        ).length,
        manage,
        summaryOnly,
        people: manage ? staff(l) : [],
        reviews,
        ...view,
        current: h.current,
        history: h.history,
        pending: h.pending,
        dirty: h.dirty,
        issues,
        revision: h.revision,
      },
    ]
  })
  return { rows, tasks }
}
export type GovernanceRow = ReturnType<typeof governanceView>['rows'][number]
function schedule(time: string, now: number) {
  if (!time) return
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw Error('请填写有效的执行时间')
  const t = Date.parse(beijing(now).slice(0, 10) + 'T' + time + ':00+08:00')
  return t <= now ? t + 86400000 : t
}
function start(h: Health, p: Plan, actor: Role, now: number, fail = false) {
  if (h.runs.some((r) => r.plan === p.id && r.due)) throw Error('该计划已有进行中的任务')
  h.runs.unshift({
    id: crypto.randomUUID(),
    actor,
    started: beijing(now),
    plan: p.id,
    name: p.name,
    policy: p.policy,
    due: now + 1400,
    fail,
    added: 0,
    total: h.issues.filter(activeIssue).length,
  })
}
function finish(h: Health, l: Library, r: Inspection, now: number) {
  delete r.due
  if (r.fail || libraryLevel(l, r.actor) < 5) {
    r.reason = r.fail ? '本地质检模拟失败' : '执行人权限已变化'
    return
  }
  const docs = l.items.filter(
    (i) => i.kind === 'file' && available(l, i) && itemLevel(l, i, r.actor) >= 4,
  )
  // 本地质检每次对一个可用文件抽检，重复检出复用问题标识。
  const doc = docs.find((i) => i.id === 'X') ?? docs[0]
  if (doc) {
    const prior = h.issues.find((x) => x.item === doc.id && x.type === r.policy && activeIssue(x))
    if (prior) prior.seen = beijing(now)
    else {
      const issue = finding(crypto.randomUUID(), doc.id, r.policy, beijing(now))
      if (r.policy === checks[2]) {
        issue.state = '等待审批'
        issue.assignee = l.owner
      }
      h.issues.unshift(issue)
      r.added = 1
    }
  }
  r.total = h.issues.filter(activeIssue).length
}
export function governanceDue(m: Meta, now?: number) {
  let next = Infinity,
    changed = false
  for (const l of m.knowledge.libraries) {
    const h = m.governance?.[l.id]
    if (!h || !usable(l)) continue
    const ready = (at?: number) => {
      if (!at) return false
      if (now === undefined || at > now) {
        next = Math.min(next, at)
        return false
      }
      changed = true
      h.revision++
      return true
    }
    if (h.pending && ready(h.pending.due)) {
      const p = h.pending
      delete p.due
      if (!p.fail) {
        const values = [...h.current.values]
        if (l.id === 'A' && h.issues.some((i) => i.id === 'I1' && i.state === '已关闭'))
          values[3] = 90
        h.current = calculate(values, p.weights, beijing(now))
        h.history.push(h.current)
        delete h.pending
        delete h.dirty
      }
    }
    for (const r of h.runs) if (ready(r.due)) finish(h, l, r, now!)
    for (const p of h.plans)
      if (p.enabled && ready(p.next)) {
        if (!h.runs.some((r) => r.plan === p.id && r.due)) start(h, p, l.owner, now!)
        p.next = schedule(p.time, now!)
      }
  }
  if (changed) m.seq++
  return { next, changed }
}
export function govern(m: Meta, who: Role, c: GovernanceCommand, now = Date.now()) {
  const l = m.knowledge.libraries.find((lib) => lib.id === c.library)
  if (!l || !usable(l) || libraryLevel(l, who) < 4) throw Error('知识库不可用或权限不足')
  const h = ((m.governance ??= {})[l.id] ??= initialHealth(l.id))
  const manager = libraryLevel(l, who) >= 5,
    x = c.intent,
    at = beijing(now)
  if (x.op === 'decide') {
    if (x.reject && !x.note.trim()) throw Error('请填写驳回原因')
    let count = 0
    for (const entry of x.entries) {
      const i = l.items.find((i) => i.id === entry.item),
        v = i?.versions?.at(-1),
        r = v?.review
      if (
        !i ||
        !v ||
        !r ||
        v.n !== entry.n ||
        r.node !== entry.node ||
        !reviewable(l, i, v, who, now)
      )
        continue
      r.records.push(
        at +
          ' 节点 ' +
          (r.node + 1) +
          ' · ' +
          roles[who] +
          (x.reject ? ' 驳回 ' : ' 通过 ') +
          x.note.trim(),
      )
      if (x.reject) conclude(v, x.note.trim(), now)
      else if (++r.node === r.reviewers.length) conclude(v, '', now)
      i.process = v.stage
      count++
    }
    if (!count) throw Error('没有可处理的当前节点，请刷新')
    l.revision++
    h.revision++
    return '已处理 ' + count + ' 条，跳过 ' + (x.entries.length - count) + ' 条'
  }
  if (h.revision !== c.revision) throw Error('治理数据已更新，请重新核对')
  if (!manager && x.op !== 'issue') throw Error('仅库维护者可操作')
  if (x.op === 'policy') {
    const p = x.config
    if (p.enabled) {
      if (p.policy === policies[1] && p.reviewers.length) throw Error('自动策略无需人工节点')
      const custom = system(m).plans.find(
        (z) => !z.draft && z.enabled && bindingName(z) === p.policy,
      )
      if (!custom && !policies.includes(p.policy)) throw Error('请选择可用策略')
      if (
        ((p.policy === policies[0] || custom?.rules.some((x) => x.action === '人工复核')) &&
          !p.reviewers.length) ||
        p.reviewers.some((r) => !staff(l).includes(r)) ||
        new Set(p.reviewers).size !== p.reviewers.length
      )
        throw Error('请选择合格且不重复的审批人')
    }
    h.policy = { enabled: p.enabled, policy: p.policy, reviewers: [...p.reviewers] }
  } else if (x.op === 'score') {
    const err = weightError(x.weights)
    if (err || h.pending?.due) throw Error(err || '正在重算')
    h.pending = { weights: x.weights, due: now + 1200, fail: x.fail }
  } else if (x.op === 'issue') {
    const i = h.issues.find((i) => i.id === x.id)
    if (!i || !visible(l, i.item, who)) throw Error('问题不可访问')
    const { action, person, deadline } = x,
      note = x.note.trim()
    if (['驳回', '忽略', '提交处理', '退回'].includes(action) && !note)
      throw Error('请填写处理说明或原因')
    let log = action
    if (i.state === '等待审批' && who === i.assignee && ['批准', '驳回'].includes(action)) {
      i.state = action === '批准' ? '待确认' : '处理中'
      if (action === '驳回') i.assignee = l.owner
      else delete i.assignee
    } else if (i.state === '待确认' && manager && ['确认问题', '忽略'].includes(action)) {
      i.state = action === '忽略' ? '已忽略' : '待分派'
    } else if (
      manager &&
      ((action === '分派' && i.state === '待分派') || (action === '转交' && i.state === '处理中'))
    ) {
      if (
        !staff(
          l,
          l.items.find((d) => d.id === i.item),
        ).includes(person) ||
        i.assignee === person ||
        !/^\d{4}-\d{2}-\d{2}$/.test(deadline) ||
        deadline < at.slice(0, 10)
      )
        throw Error('请核对处理人和截止日期')
      log += ' ' + (i.assignee ? roles[i.assignee] + ' → ' : '') + roles[person] + ' · ' + deadline
      i.assignee = person
      i.assignedBy = who
      i.deadline = deadline
      i.state = '处理中'
    } else if (action === '提交处理' && i.state === '处理中' && who === i.assignee) {
      i.state = '待验收'
      delete i.evidence
    } else if (i.state === '待验收' && manager) {
      if (action === '退回') {
        i.state = '处理中'
        delete i.evidence
      } else if (action === '复检') i.evidence = at + ' · ' + i.type + ' · 模拟复检通过'
      else if (action === '验收通过' && i.evidence) {
        i.state = '已关闭'
        i.completed = at
        h.dirty = true
      } else throw Error('请先复检并核对证据')
    } else throw Error('当前状态或身份不允许该操作')
    i.log.push(at + ' ' + roles[who] + ' · ' + log + ' ' + note)
  } else if (x.op === 'plan') {
    if (!x.name.trim() || !checks.includes(x.policy) || (x.periodic && !x.time))
      throw Error('请填写计划名称、策略及调度时间')
    const time = x.periodic ? x.time : ''
    h.plans.unshift({
      id: crypto.randomUUID(),
      name: x.name.trim(),
      policy: x.policy,
      time,
      enabled: true,
      next: schedule(time, now),
    })
  } else {
    const old = h.runs.find((r) => r.id === x.id && r.reason)
    const p = h.plans.find((p) => p.id === (x.op === 'retry' ? old?.plan : x.id))
    if (!p) throw Error('计划或失败记录已失效')
    if (x.op === 'toggle') {
      p.enabled = !p.enabled
      p.next = p.enabled ? schedule(p.time, now) : undefined
    } else {
      if (!p.enabled && x.op !== 'retry') throw Error('计划已停用')
      start(h, p, who, now, x.fail)
    }
  }
  h.revision++
  return '已保存'
}
