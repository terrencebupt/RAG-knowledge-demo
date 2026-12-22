import { personal } from './personal'
import { roles, type Meta, type Role } from './model'
import type { Directory } from './permissions'
import { ancestors } from './directory'
import { beijing } from './documents'
export type Announcement = {
  id: string
  title: string
  body: string
  targets: string[]
  pin: boolean
  bold: boolean
  publish: string
  start: string
  end: string
  fail: boolean
}
export type Dispatch = Announcement & {
  batch: number
  state: '草稿' | '待发布' | '已发布' | '已撤回' | '已过期'
  sent: Role[]
  previous: { batch: number; sent: Role[]; failed: Role[] }[]
  failed: Role[]
}
export function recipients(d: Directory, targets: string[]) {
  const ids = new Set(targets)
  for (const team of d.teams)
    if (ids.has('team:' + team.id)) for (const user of team.users) ids.add(user)
  return d.people
    .filter(
      (p) =>
        p.enabled &&
        Object.hasOwn(roles, p.id) &&
        (ids.has(p.id) || ancestors(d, p.org).some((id) => ids.has('org:' + id))),
    )
    .map((p) => p.id as Role)
}
const at = (x: string) => Date.parse(x + ':00+08:00')
const due = (n: Announcement) => Math.max(at(n.publish), at(n.start || n.publish))
export function schedule(rows: Dispatch[], offset: number) {
  let next = Infinity
  for (const n of rows) {
    if (n.state === '待发布') next = Math.min(next, due(n))
    if (n.state === '已发布' && n.end) next = Math.min(next, at(n.end))
  }
  return next - offset
}
export function draft(rows: Dispatch[], x: Announcement, d: Directory) {
  const old = rows.find((n) => n.id === x.id)
  if (old && old.state !== '草稿') throw Error('只能编辑草稿')
  if (!x.title.trim() || !x.body.trim() || !recipients(d, x.targets).length)
    throw Error('请填写标题、正文和有效接收范围')
  if (!Number.isFinite(due(x)) || (x.end && !(at(x.end) > due(x))))
    throw Error('截止时间须晚于发布时间和生效时间')
  const row: Dispatch = { ...x, state: '草稿', previous: [], batch: 0, sent: [], failed: [] }
  if (old) Object.assign(old, row)
  else rows.unshift(row)
}
export function dispatch(m: Meta, rows: Dispatch[], now: number, retry?: string) {
  let changed = false
  for (const n of rows) {
    const eligible = recipients(m.directory!, n.targets)
    const send = n.state === '待发布' && due(n) <= now
    if ((send || n.state === '已发布') && n.end && at(n.end) <= now) {
      n.state = '已过期'
      changed = true
    }
    if (send && n.state === '待发布') {
      n.state = '已发布'
      n.failed = eligible
      changed = true
    }
    const id = 'notice:' + n.id + ':' + n.batch
    if (n.state === '已发布' && (send || retry === n.id)) {
      const pending = n.failed.filter((r) => eligible.includes(r) && !n.sent.includes(r))
      n.failed = []
      if (send && n.fail && pending.length) n.failed.push(pending.pop()!)
      for (const r of pending) {
        personal(m, r).mail.unshift({
          id,
          name: n.title,
          detail: n.body,
          sender: '管理中心',
          category: '系统公告',
          sent: now,
          pin: n.pin,
          bold: n.bold,
        })
        n.sent.push(r)
        changed = true
      }
    }
    for (const r of n.sent) {
      const mail = m.personal?.[r]?.mail
      const letter = mail?.find((v) => v.id === id)
      if (!mail || !letter || letter.withdrawn) continue
      if (n.state !== '已发布' || !eligible.includes(r)) {
        letter.withdrawn = true
        changed = true
      } else {
        letter.pin = n.pin
        letter.bold = n.bold
      }
    }
  }
  return changed
}
export function transition(
  n: Dispatch,
  action: '发布' | '撤回' | '置顶' | '重投' | '样式',
  now: number,
) {
  if (action === '发布') {
    if (!['草稿', '已撤回'].includes(n.state) || (n.end && at(n.end) <= now))
      throw Error('请检查公告状态与有效时间')
    n.state = '待发布'
    if (n.batch) n.previous.push({ batch: n.batch, sent: n.sent, failed: n.failed })
    n.batch++
    n.sent = []
    n.failed = []
  } else if (action === '置顶') n.pin = !n.pin
  else if (action === '样式') n.bold = !n.bold
  else if (action === '撤回' && ['已发布', '待发布'].includes(n.state)) n.state = '已撤回'
  else if (action !== '重投' || !n.failed.length || n.state !== '已发布')
    throw Error('公告状态已变化')
}
export const newNotice = (now: number): Announcement => ({
  id: crypto.randomUUID(),
  title: '',
  body: '',
  targets: [],
  pin: false,
  bold: false,
  publish: beijing(now),
  start: '',
  end: '',
  fail: false,
})
