import { notices, stamp, type Meta, type Role } from './model'
import { authorized } from './permissions'
import {
  ancestors,
  available,
  itemLevel,
  libraryLevel,
  effective,
  type Library,
  type Item,
} from './knowledge'
import { historyOf } from './documents'
import { access, official } from './agents'
import { citationAccess, canReadAnswer, unavailableAnswer, type Citation } from './citations'

export type Sheet = { title: string; rows: string[][]; criteria: string }
export type BatchPart = {
  id: string
  name: string
  version?: number
  status: '成功' | '失败' | '跳过'
  reason: string
  file?: File
  retries: number
  lastFailure?: string
}
export type Batch = { library: string; operation: number; parts: BatchPart[] }

export type Locale = 'zh' | 'en'
type Delivery = (typeof notices)[number] & {
  sent: number
  withdrawn?: boolean
  pin?: boolean
  bold?: boolean
  read?: number
  sender: string
}
export type Sample = 'finance' | 'office'
export type Source =
  | { kind: 'devices' }
  | { kind: 'sample'; scope: Sample }
  | { kind: 'analysis'; library: string }
  | { kind: 'document'; library: string; item: string; version?: number; level: number }
  | { kind: 'batch'; library: string; operation: number }
  | { kind: 'report'; app?: string; apps?: string[]; keys?: string[]; turns?: [string, string][] }
type FileJob = {
  id: string
  source: Source
  name: string
  module: string
  range: string
  created: number
  expires: number
  body?: Blob
  invalid?: boolean
  invalidatedAt?: number
  failed?: boolean
  ready?: number
  previous?: string
  revision: number
  citations?: Citation[]
  parts?: BatchPart[]
  retrySheet?: Sheet
  failure?: string
  criteria?: string
  fields?: string[]
  resources?: [string, number][]
  apps?: [string, number][]
}
type Device = {
  id: string
  name: string
  first: number
  last: number
  count: number
  offline?: number
}
export type Personal = {
  locale: Locale
  mail: Delivery[]
  files: FileJob[]
  devices: Device[]
  feedback: { title: string; body: string; at: number }[]
  credential: number
  demoTime: number
  demoBatch?: 'failed' | 'retried'
  expanded?: boolean
}
const origin = Date.parse(stamp),
  hour = 3600000
const demoTitle = { finance: '财务指南', office: '办公支持' }
function example(scope: Sample, id: string, now: number): FileJob {
  const title = demoTitle[scope]
  return {
    id,
    source: { kind: 'sample', scope },
    name: title + '.txt',
    module: '示例附件',
    range: title + ' · 1 项',
    created: now,
    expires: now + hour,
    revision: 0,
    body: new Blob([title + ' · 示例附件'], { type: 'text/plain;charset=utf-8' }),
  }
}
function device(id: string, name: string, now: number, count = 1): Device {
  return { id, name, first: now - 86400000, last: now, count }
}
export function personal(m: Meta, r: Role): Personal {
  const accounts = (m.personal ??= {})
  if (accounts[r]) return accounts[r]!
  const files: FileJob[] =
    r === 'b'
      ? [
          { ...example('finance', 'F', origin), invalid: m.invalidated },
          { ...example('office', 'O', origin), invalid: m.officeInvalidated },
        ]
      : []
  return (accounts[r] = {
    locale: 'zh',
    credential: 1,
    demoTime: origin,
    feedback: [],
    files,
    mail: notices
      .filter((n) => r === 'a' || n.id === 'N3')
      .map((n, i) => ({
        ...n,
        sender: '系统',
        sent: origin - i * 60000,
        read: m.read?.[r]?.includes(n.id) ? origin : undefined,
      })),
    devices: [
      device('current', '桌面浏览器', origin),
      device('tablet', '平板电脑', origin - 600000, 3),
      { ...device('mobile', '手机', origin - hour), offline: origin - hour },
    ],
  })
}
export function canSample(m: Meta, r: Role, scope: Sample) {
  const l = m.knowledge.libraries.find((l) => l.id === scope)
  return (
    !!l &&
    l.state === '使用中' &&
    libraryLevel(l, r) >= 2 &&
    !(r === 'b' && scope === 'finance' && !m.finance)
  )
}
function accessible(l: Library, i: Item, r: Role, level: number) {
  return (
    available(l, i) &&
    itemLevel(l, i, r) >= level &&
    ancestors(l, i.parent)?.every((parent) => itemLevel(l, parent, r) >= 2)
  )
}
function allowed(m: Meta, r: Role, job: FileJob) {
  const x = job.source
  if (x.kind === 'devices') return authorized(m.directory!, r, 'device-analysis', '导出')
  if (x.kind === 'sample') return canSample(m, r, x.scope)
  if (x.kind === 'report') {
    if (job.fields?.includes('金额（元）') && (r !== 'a' || !authorized(m.directory!, r, 'fee')))
      return false
    if (!x.app && !authorized(m.directory!, r, 'analytics')) return false
    // 老版智能体任务缺少引用版本，无法确认原回答仍然可见。
    if (
      x.app &&
      (!m.agents?.some((a) => a.id === x.app && access(a, r) === 4) ||
        !job.citations ||
        !canReadAnswer(m, r, job.citations))
    )
      return false
    return (
      job.apps?.every(([id, n]) => m.agents?.some((a) => a.id === id && access(a, r) >= n)) &&
      job.resources?.every(([key, n]) => {
        const [lib, id] = key.split('/'),
          l = m.knowledge.libraries.find((l) => l.id === lib),
          i = l?.items.find((i) => i.id === id)
        return (
          l && l.state === '使用中' && (!id ? libraryLevel(l, r) >= n : i && accessible(l, i, r, n))
        )
      })
    )
  }
  const l = m.knowledge.libraries.find((l) => l.id === x.library)
  if (!l || l.state !== '使用中') return false
  if (x.kind === 'analysis') return libraryLevel(l, r) >= 5
  if (x.kind === 'batch') {
    return !!job.parts?.every((part) => {
      if (part.status === '跳过') return true
      const i = l.items.find((i) => i.id === part.id)
      return (
        !!i &&
        accessible(l, i, r, 3) &&
        historyOf(i).some(
          (v) =>
            v.n === part.version && !!v.publishedAt && (itemLevel(l, i, r) >= 4 || effective(v)),
        )
      )
    })
  }
  const i = l.items.find((i) => i.id === x.item)
  if (!i || !accessible(l, i, r, Math.max(3, x.level))) return false
  return x.version === undefined
    ? !!i.table
    : historyOf(i).some(
        (v) => v.n === x.version && (itemLevel(l, i, r) >= 4 || (v.publishedAt && effective(v))),
      )
}
// 在授权变更事务内永久撤销资格，不等用户回访。恢复范围只能新建任务。
export function invalidateFiles(m: Meta) {
  for (const r of Object.keys(m.personal ?? {}) as Role[]) {
    const p = personal(m, r)
    for (const f of p.files) {
      if (!f.invalid && !allowed(m, r, f)) {
        f.invalidatedAt = Date.now()
        f.invalid = true
      }
      if (f.invalid || f.expires <= (f.source.kind === 'sample' ? p.demoTime : Date.now())) {
        delete f.body
        delete f.retrySheet
        for (const part of f.parts ?? []) delete part.file
      }
    }
  }
}
function newJob(m: Meta, r: Role, name: string, source: Source, module: string, range: string) {
  const now = Date.now()
  const f: FileJob = {
    id: crypto.randomUUID(),
    created: now,
    expires: now + 24 * hour,
    name,
    module,
    range,
    source,
    revision: m.knowledge.accessRevision,
  }
  if (source.kind === 'report') {
    // 只登记已提交结果实际引用的应用和资料，其他库的撤权不影响领取。
    const apps = new Set(source.app ? [source.app] : source.apps)
    f.apps = []
    for (const id of apps) {
      const app = m.agents?.find((a) => a.id === id)
      if (!app || !access(app, r)) throw Error('应用权限已变化')
      f.apps.push([id, access(app, r)])
    }
    f.resources = []
    for (const key of new Set(source.keys)) {
      const [lib, id] = key.split('/')
      const l = m.knowledge.libraries.find((l) => l.id === lib),
        i = l?.items.find((i) => i.id === id)
      if (!l || libraryLevel(l, r) < 2 || (id && (!i || !accessible(l, i, r, 2))))
        throw Error('资料范围已变化')
      f.resources.push([key, 2])
    }
    if (source.app) {
      const app = m.agents?.find((a) => a.id === source.app)
      if (!app || !source.turns?.length) throw Error('缺少导出轮次，请重新申请')
      // 从事务中的原轮次读取依赖，涵盖只允许摘要的来源，不保存引文或正文。
      f.citations = source.turns.flatMap(([id, answer]) => {
        const t = app.turns.find((t) => t.id === id && official(t) && t.state === '已完成')
        if (!t) throw Error('原回答已变化，请重新申请')
        if (!canReadAnswer(m, r, t.sources)) {
          if (answer === unavailableAnswer) return []
          throw Error('来源版本已变化，请重新申请')
        }
        if (t.answer !== answer) throw Error('原回答已变化，请重新申请')
        return t.sources.map(({ library, item, v, summary }) => ({ library, item, v, summary }))
      })
    }
    f.source = { kind: 'report', app: source.app }
  }
  return f
}
function register(m: Meta, r: Role, f: FileJob) {
  if (!allowed(m, r, f)) throw Error('来源或授权已变化，请重新申请')
  personal(m, r).files.unshift(f)
  return f.id
}
export function archive(
  m: Meta,
  r: Role,
  file: File,
  source: Source,
  module: string,
  range: string,
) {
  if (!file.size) throw Error('文件为空')
  return register(m, r, { ...newJob(m, r, file.name, source, module, range), body: file })
}
export type SheetRequest =
  | { sheet: Sheet; source: Source; module: string; range: string; fail?: boolean }
  | { previous: string }
export function generateSheet(
  m: Meta,
  r: Role,
  request: SheetRequest,
  build: (title: string, rows: string[][]) => File,
) {
  let f: FileJob, sheet: Sheet
  if ('previous' in request) {
    const files = personal(m, r).files
    const prior = files.find((x) => x.id === request.previous)
    if (!prior || status(m, r, prior, Date.now()) !== '生成失败')
      throw Error('任务已失效，请重新申请')
    const next = files.find((x) => x.previous === prior.id)
    if (next) {
      if (status(m, r, next, Date.now()) !== '已完成') throw Error('已有重试记录，请刷新查看')
      return { id: next.id, error: undefined }
    }
    if (!prior.retrySheet) throw Error('请从来源页重新导出')
    sheet = prior.retrySheet
    const now = Date.now()
    f = {
      ...prior,
      id: crypto.randomUUID(),
      previous: prior.id,
      created: now,
      expires: now + 24 * hour,
      revision: m.knowledge.accessRevision,
    }
    delete prior.retrySheet
    delete f.retrySheet
    delete f.failed
    delete f.failure
  } else {
    sheet = request.sheet
    if (sheet.rows.length < 2) throw Error('暂无可导出记录')
    f = newJob(m, r, sheet.title + '.xlsx', request.source, request.module, request.range)
    f.criteria = sheet.criteria
    f.fields = sheet.rows[0]
  }
  // 生成失败也提交任务，只保留当次已脱敏、已排序的行，重试不读取页面草稿。
  const id = register(m, r, f)
  try {
    if ('fail' in request && request.fail) throw Error('生成失败，请重试')
    f.body = build(sheet.title, sheet.rows)
  } catch (e) {
    f.failed = true
    f.failure = e instanceof Error ? e.message : '生成失败，请重试'
    f.retrySheet = sheet
  }
  return { id, error: f.failure }
}
export function archiveBatch(m: Meta, r: Role, batch: Batch, module: string, previous?: string) {
  const { library, operation, parts } = batch
  const l = m.knowledge.libraries.find((l) => l.id === library)
  if (!l || !parts.length || parts.every((p) => p.status === '跳过')) throw Error('没有可处理文件')
  const old = previous ? personal(m, r).files.find((f) => f.id === previous) : undefined
  if (
    previous &&
    (!old ||
      old.source.kind !== 'batch' ||
      old.source.operation !== operation ||
      old.source.library !== library ||
      status(m, r, old, Date.now()) !== '生成失败' ||
      !old.parts ||
      old.parts.length !== parts.length)
  )
    throw Error('批次已变化，请重新申请')
  const f =
    old ?? newJob(m, r, l.name + ' · ' + module, { kind: 'batch', library, operation }, module, '')
  f.parts = parts.map((part, n) => {
    const prior = old?.parts?.[n]
    if (
      prior &&
      (prior.id !== part.id || prior.version !== part.version || prior.retries !== part.retries)
    )
      throw Error('批次已更新，请刷新查看')
    if (prior && prior.status !== '失败') return prior
    if (part.status === '成功' && !part.file?.size) throw Error('下载内容为空')
    return { ...part, retries: prior ? prior.retries + 1 : 0, lastFailure: prior?.reason }
  })
  const count = (key: BatchPart['status']) => f.parts!.filter((p) => p.status === key).length
  f.failed = count('失败') > 0
  f.range = `共 ${parts.length} 项 · 成功 ${count('成功')} · 失败 ${count('失败')} · 跳过 ${count('跳过')}`
  if (!old) return register(m, r, f)
  if (!allowed(m, r, f)) throw Error('来源或授权已变化，请重新申请')
  return f.id
}
function status(m: Meta, r: Role, f: FileJob, now: number) {
  if (f.invalid || !allowed(m, r, f)) return '已作废'
  if (f.expires <= (f.source.kind === 'sample' ? personal(m, r).demoTime : now)) return '已过期'
  if (f.failed) return '生成失败'
  if (f.ready && now < f.ready) return now < f.ready - 1000 ? '排队' : '生成中'
  return '已完成'
}
export function claimFile(m: Meta, r: Role, id: string, partId?: string) {
  const f = personal(m, r).files.find((f) => f.id === id)
  if (f?.parts && partId && ['已完成', '生成失败'].includes(status(m, r, f, Date.now()))) {
    const part = f.parts.find((p) => p.id === partId)
    if (part?.status === '成功' && part.file) return { name: part.file.name, body: part.file }
  }
  if (!f?.body || status(m, r, f, Date.now()) !== '已完成')
    throw Error('文件未完成或领取资格已失效')
  return { name: f.name, body: f.body }
}
export function personalView(m: Meta, r: Role) {
  const p = personal(m, r),
    now = Date.now()
  let boundary = Infinity
  const retried = new Set(p.files.map((x) => x.previous))
  const files = p.files.map((f) => {
    const state = status(m, r, f, now),
      sample = f.source.kind === 'sample' ? f.source.scope : undefined
    if (state === '排队' || state === '生成中')
      boundary = Math.min(boundary, f.ready! - (state === '排队' ? 1000 : 0))
    if (!sample && (state === '已完成' || state === '生成失败')) {
      boundary = Math.min(boundary, f.expires)
      for (const c of f.citations ?? [])
        boundary = Math.min(boundary, citationAccess(m, r, c)?.end ?? Infinity)
    }
    const hidden = state === '已作废' && !allowed(m, r, f)
    return {
      id: f.id,
      name: hidden ? '受限资料' : f.name,
      range: hidden ? '—' : f.range,
      module: f.module,
      state,
      created: f.created,
      expires: f.expires,
      sample: hidden ? undefined : sample,
      previous: f.previous,
      failure: hidden ? undefined : f.failure,
      retried: retried.has(f.id),
      retryable: state === '生成失败' && !!f.retrySheet,
      batch:
        !hidden && f.source.kind === 'batch' && f.parts
          ? {
              library: f.source.library,
              operation: f.source.operation,
              parts: f.parts.map(({ id, name, version, status, reason, retries, lastFailure }) => {
                if (status === '跳过' && f.source.kind === 'batch') {
                  const library = f.source.library
                  const l = m.knowledge.libraries.find((l) => l.id === library)
                  const i = l?.items.find((i) => i.id === id)
                  if (!l || !i || !accessible(l, i, r, 2)) name = '受限资料'
                }
                return { id, name, version, status, reason, retries, lastFailure }
              }),
            }
          : undefined,
    }
  })
  return {
    ...p,
    mail: p.mail.filter((n) => !n.withdrawn),
    files,
    boundary,
    scopes: (['finance', 'office'] as const).filter((x) => canSample(m, r, x)),
  }
}
export type PersonalCommand =
  | { op: 'mail'; ids: string[]; remove?: boolean; fail?: string }
  | { op: 'examples' | 'incoming' | 'batch' | 'retry' | 'expire' | 'devices' | 'password' }
  | { op: 'request'; scope: Sample; previous?: string; fail?: boolean }
  | { op: 'disconnect'; ids: string[]; fail?: string }
  | { op: 'language'; locale: Locale }
  | { op: 'feedback'; title: string; body: string }
export function applyPersonal(m: Meta, r: Role, c: PersonalCommand) {
  const p = personal(m, r),
    now = Date.now()
  const en = p.locale === 'en'
  switch (c.op) {
    case 'mail': {
      const ids = new Set(c.ids.filter((id) => id !== c.fail))
      if (c.remove) p.mail = p.mail.filter((n) => !ids.has(n.id))
      else
        for (const n of p.mail)
          if (!n.withdrawn && ids.has(n.id))
            n.read ??= n.id.startsWith('notice:') ? now + (m.system?.office?.offset ?? 0) : now
      if (en)
        return c.fail
          ? 'Some messages failed. Retry.'
          : c.remove
            ? 'Message deleted'
            : 'Marked as read'
      return c.fail ? '部分失败，请重试' : c.remove ? '已删除本人消息' : '已标为已读'
    }
    case 'incoming':
      p.mail.unshift({
        ...notices[2],
        name: '新公告 · 使用提示',
        id: crypto.randomUUID(),
        sender: '系统',
        sent: now,
      })
      return '已模拟投递'
    case 'examples':
      if (p.expanded) return '已载入'
      p.expanded = true
      p.mail.push({
        ...notices[2],
        id: 'N4',
        name: '平台更新记录',
        sender: '系统',
        sent: origin - hour,
        read: origin,
      })
      for (let i = 1; i <= 25; i++)
        p.mail.push({
          ...notices[2],
          id: 'M' + i,
          name: '演示公告 ' + i,
          sender: '系统',
          sent: origin - hour - i * 60000,
        })
      return '已载入翻页样例'
    case 'request': {
      if (!canSample(m, r, c.scope)) throw Error('资料暂不可访问')
      if (
        c.previous &&
        !p.files.some(
          (f) => f.id === c.previous && f.source.kind === 'sample' && f.source.scope === c.scope,
        )
      )
        throw Error('任务不可用')
      const f = example(c.scope, crypto.randomUUID(), p.demoTime)
      f.revision = m.knowledge.accessRevision
      f.previous = c.previous
      f.failed = c.fail
      if (c.fail) delete f.body
      f.ready = now + 1800
      p.files.unshift(f)
      return en ? 'File request submitted' : '已提交文件生成任务'
    }
    case 'expire':
      p.demoTime += hour
      return '示例时钟已推进 1 小时'
    case 'batch':
    case 'retry':
      if (r !== 'a' || !authorized(m.directory!, r, 'knowledge', '读取正文', 'library'))
        throw Error('无权操作样例')
      if (c.op === 'retry' && p.demoBatch !== 'failed') throw Error('没有可重试项')
      if (c.op === 'retry') p.demoBatch = 'retried'
      else p.demoBatch ??= 'failed'
      return c.op === 'batch' ? '已载入批次样例' : '仅重试 X v1，已完成'
    case 'devices':
      for (let i = 1; i <= 2; i++)
        if (!p.devices.some((d) => d.id === 'extra' + i))
          p.devices.splice(i, 0, device('extra' + i, '笔记本 ' + i, now - i))
      return '已载入模拟设备'
    case 'disconnect': {
      let count = 0
      for (const d of p.devices)
        if (d.id !== 'current' && !d.offline && c.ids.includes(d.id) && d.id !== c.fail) {
          d.offline = now
          count++
        }
      return en ? `Signed out ${count} simulated devices` : `已模拟登出 ${count} 台设备`
    }
    case 'language':
      p.locale = c.locale
      return c.locale === 'en' ? 'Language updated' : '语言已切换'
    case 'feedback':
      if (!c.title.trim() || !c.body.trim()) throw Error('请填写主题和说明')
      p.feedback.unshift({ title: c.title.trim(), body: c.body.trim(), at: now })
      return en ? 'Feedback saved locally' : '已保存本地反馈记录'
    case 'password':
      p.credential++
      m.sessions[r].revision++
      m.sessions[r].active = false
      p.devices[0].offline = now
      return '演示版本已更新，请重新选择身份'
  }
}
