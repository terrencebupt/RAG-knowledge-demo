import { authorized } from './permissions'
import fixture from '../../docs/reference/02f-samples.json'
import { access, agents } from './agents'
import { stamp, type Meta, type Role } from './model'
import { percent } from './governance'

export const modelGroups = ['统计样例', '分页样例', '缺测样例', '本地记录']
export const types = ['LLM', 'Embedding', 'Rerank', '其它']
export const behaviors = ['生成', '向量化', '重排', '其它']
export const states = ['成功', '失败', '超时', '进行中']
export type Call = {
  id: string
  message: string
  app: string | null
  name: string
  code: string
  type: string
  at: string
  status: string
  tokens?: number
  input?: number
  output?: number
  ms?: number
  cents?: number
}
const behavior = (type: string) => behaviors[types.indexOf(type)] ?? '其它'
export function calls(m: Meta, r: Role, group: string, now = Date.now()) {
  if (!['a', 'editor'].includes(r) || !modelGroups.includes(group)) throw Error('无权查看模型消费')
  const amount = r === 'a' && (!m.directory || authorized(m.directory, r, 'fee')),
    sample = group !== '本地记录'
  const permitted = agents(m).filter(
    (a) =>
      a.kind === '对话' &&
      (access(a, r) >= 2 || (a.id === 'H' && r === 'a' && a.members.a && access(a, r) > 0)),
  )
  const names = Object.fromEntries(
    permitted.map((a) => [a.id, a.versions.at(-1)?.config.name ?? a.draft.name]),
  )
  const raw = sample ? [...fixture.calls] : []
  const list: Call[] = []
  function convert(c: (typeof fixture.calls)[number] | typeof fixture.j04.call, at: string) {
    const model = fixture.models.find((x) => x.id === c.model)!
    list.push({
      id: c.id,
      app: c.app,
      message: c.message,
      name: model.name,
      type: model.type,
      code: c.model,
      at,
      status: c.ok ? '成功' : '失败',
      tokens: c.tokens,
      ms: c.ms,
      cents: c.cents,
    })
  }
  raw.forEach((c, i) => convert(c, c.day + 'T09:0' + i))
  if (group === '统计样例' && m.assetJournal?.c5 && amount)
    convert(fixture.j04.call, '2026-12-15T11:00')
  if (group === '分页样例' && amount) {
    for (let i = 1; i <= 22; i++) {
      const app = 'P' + (1 + (i % 7))
      names[app] = '演示应用 ' + app
      list.push({
        id: 'P' + i,
        message: 'MSG' + i,
        app,
        code: 'DEMO-' + String(i % 11).padStart(2, '0'),
        name: '测试模型 ' + (i % 11),
        type: types[(i % 11) % 4],
        at: '2026-12-15T10:' + String(i).padStart(2, '0'),
        tokens: 75,
        ms: i * 10,
        cents: 2,
        status: i % 5 ? '成功' : '超时',
      })
    }
  }
  if (group === '缺测样例') {
    delete list[3].ms
    delete list[2].tokens
    delete list[2].cents
    list.push({ ...list[2], id: 'C6', status: '进行中', ms: undefined })
  }
  const rows = list
    .filter((c) => (c.app === null ? amount : Object.hasOwn(names, c.app)))
    .map((c) => {
      if (!amount) delete c.cents
      return { ...c, appName: c.app ? names[c.app] : '未归属应用' }
    })
  return {
    now: sample ? Date.parse(stamp) : now,
    amount,
    rows,
    scope: m.knowledge.accessRevision,
    auth: permitted.map((a) => [a.id, a.revision]),
  }
}
export type Usage = ReturnType<typeof calls>
export const currency = (n?: number) => (n === undefined ? '—' : (n / 100).toFixed(2))
export function normalize(list: Call[], from: string, to: string) {
  const unique = new Map<string, Call>()
  for (const c of list) {
    const previous = unique.get(c.id)
    if (!previous || previous.status === '进行中') unique.set(c.id, c)
  }
  return [...unique.values()]
    .filter((c) => c.at >= from && c.at.slice(0, 10) <= to)
    .map((c) => {
      const type = types.includes(c.type) ? c.type : '其它'
      const tokens =
        c.tokens ??
        (c.input !== undefined && c.output !== undefined ? c.input + c.output : undefined)
      return {
        ...c,
        type,
        tokens,
        behavior: behavior(type),
        ms: c.status !== '进行中' && c.ms !== undefined && c.ms >= 0 ? c.ms : undefined,
      }
    })
}
export type Entry = ReturnType<typeof normalize>[number]
export function totals(rows: Entry[]) {
  const timings = rows.flatMap((x) => (x.ms === undefined ? [] : [x.ms]))
  const elapsed = timings.reduce((sum, n) => sum + n, 0)
  const tokens = rows.reduce((n, c) => n + (c.tokens ?? 0), 0),
    cents = rows.reduce((n, c) => n + (c.cents ?? 0), 0)
  const known = rows.filter((c) => c.tokens !== undefined).length
  return {
    calls: rows.length,
    tokens,
    known,
    amount: rows.some((c) => c.cents !== undefined) ? currency(cents) : '—',
    moneyCount: rows.filter((c) => c.cents !== undefined).length,
    failed: rows.filter((x) => ['失败', '超时'].includes(x.status)).length,
    samples: timings.length,
    ms: timings.length ? Number((elapsed / timings.length).toFixed(2)) : '—',
  }
}
export function groups(rows: Entry[], key: 'app' | 'code' | 'type') {
  const map = new Map<string, Entry[]>()
  for (const c of rows) {
    const id = c[key] ?? ''
    if (!map.has(id)) map.set(id, [])
    map.get(id)!.push(c)
  }
  const all = totals(rows).tokens
  return [...map]
    .map(([id, items]) => {
      const stats = totals(items)
      return { id, items, ...stats, share: percent(stats.tokens, all) }
    })
    .sort((a, b) => b.tokens - a.tokens || b.calls - a.calls || a.id.localeCompare(b.id))
}
export function modelReport(data: Usage, from: string, to: string, category: string) {
  const rows = normalize(data.rows, from, to)
  const apps = groups(rows, 'app')
  const distribution =
    category === '全部'
      ? groups(rows, 'type')
      : groups(
          rows.filter((x) => x.type === category),
          'code',
        )
  const names = new Map(data.rows.map((r) => [r.app, r.appName]))
  return {
    rows,
    stats: totals(rows),
    models: groups(rows, 'code'),
    distribution,
    names,
    apps: apps.filter((a) => a.id).slice(0, 5),
    unassigned: apps.find((a) => !a.id),
  }
}
export type Filters = { name: string; message: string; behavior: string; status: string }
export function details(rows: Entry[], f: Filters, ascending = false) {
  return rows
    .filter(
      (r) =>
        r.name.toLowerCase().includes(f.name.trim().toLowerCase()) &&
        (!f.message || r.message === f.message.trim()) &&
        (!f.behavior || f.behavior === r.behavior) &&
        (!f.status || f.status === r.status),
    )
    .sort((a, b) => (ascending ? 1 : -1) * (a.at.localeCompare(b.at) || a.id.localeCompare(b.id)))
}
export function detailSheet(rows: Entry[], amount: boolean) {
  return [
    [
      '调用 ID',
      '消息 ID',
      '模型名称',
      '行为',
      'Token',
      ...(amount ? ['金额（元）'] : []),
      '请求时间',
      '状态',
      '耗时（ms）',
    ],
    ...rows.map((c) => [
      c.id,
      c.message,
      c.name,
      c.behavior,
      String(c.tokens ?? '—'),
      ...(amount ? [currency(c.cents)] : []),
      c.at.replace('T', ' '),
      c.status,
      String(c.ms ?? '—'),
    ]),
  ]
}
