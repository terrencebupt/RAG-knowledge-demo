import fixture from '../../docs/reference/02f-samples.json'
import { official } from './agents'
import { beijing, published } from './documents'
import { available, effective, itemPath, kbView, libraryLevel } from './knowledge'
import { roles, stamp, type Meta, type Role } from './model'
import { date, days } from './operations'
import { percent, observe } from './governance'
import { organization, type Activity, type Timeline } from './assetJournal'

export const assetGroups = [
  '本地记录',
  '统计样例',
  '新增草稿',
  '归档 B',
  '恢复 B',
  '归档后删除 Y',
  '无生效文档',
]
export type AssetDoc = {
  id: string
  lib: string
  name: string
  live: boolean
  version: number
  path: string
  likes: number
  stars: number
  watching: number
}
type Scope = {
  docs: AssetDoc[]
  libs: { id: string; name: string; owner: string; path: string }[]
  activity: Activity[]
  citations: { id: string; key: string; at: string }[]
  timeline?: Timeline
}
const baseTime = Date.parse(stamp)
function real(m: Meta, r: Role, now: number): Scope {
  const libs: Scope['libs'] = [],
    docs: AssetDoc[] = [],
    citations: Scope['citations'] = []
  const activity = (m.assetJournal?.activity ?? []).filter((e) => !e.sample)
  const created = new Set(activity.filter((e) => e.kind === '创建').map((e) => e.key))
  for (const l of kbView(m.knowledge, r, beijing(now)).libraries) {
    if (l.state !== '使用中') continue
    libs.push({
      id: l.id,
      name: l.name,
      owner: roles[l.owner],
      path: '/knowledge/' + l.id + '/home',
    })
    for (const i of l.items) {
      if (i.kind === 'folder' || !available(l, i)) continue
      const raw = m.knowledge.libraries
        .find((x) => x.id === l.id)!
        .items.find((x) => x.id === i.id)!
      const marks = Object.values(raw.marks ?? {})
      const v = published(i),
        live = !!v && v.stage === '处理完成' && !!v.publishedAt && effective(v, beijing(now))
      docs.push({
        id: i.id,
        lib: l.id,
        name: i.name,
        live,
        version: v?.n ?? 0,
        path: live
          ? itemPath(l.id, i) +
            (i.versions && i.published !== i.versions.at(-1)?.n ? '?v=' + v.n : '')
          : '',
        likes: marks.filter((x) => x.liked).length,
        stars: marks.filter((x) => x.favorite).length,
        watching: marks.filter((x) => x.watching).length,
      })
      const actor =
        i.createdBy ??
        (Object.keys(roles) as Role[]).find((k) => roles[k].split(' · ')[0] === i.author)
      const key = l.id + '/' + i.id
      if (actor && !created.has(key))
        activity.push({
          id: 'create/' + key,
          key,
          actor,
          org: organization(actor),
          kind: '创建',
          at: i.created.slice(0, 10) + 'T00:00',
        })
    }
  }
  for (const a of m.agents ?? [])
    if (a.kind === '对话')
      for (const t of a.turns) {
        if (t.state !== '已完成' || !t.answerId || !official(t)) continue
        for (const s of t.sources)
          citations.push({ id: t.answerId, key: s.library + '/' + s.item, at: beijing(t.time) })
      }
  return { libs, docs, activity, citations, timeline: m.assetJournal?.stock[r] }
}
function sampleScope(m: Meta, group: string): Scope {
  const x = m.knowledge.libraries.find((l) => l.id === 'A')!,
    doc = x.items.find((i) => i.id === 'X')
  const b = m.knowledge.libraries.find((l) => l.id === 'B')
  if (
    !doc ||
    !available(x, doc) ||
    libraryLevel(x, 'a') < 2 ||
    !b ||
    b.state !== '使用中' ||
    libraryLevel(b, 'a') < 2
  )
    throw Error('样例来源已失效，请切换本地记录')
  const libs = fixture.libraries
    .filter((l) => group !== '归档 B' || l.id !== 'B')
    .map(({ id }) => ({
      id,
      name: (
        { A: x.name, B: b.name, C: '业务培训库', D: '新员工知识库' } as Record<string, string>
      )[id],
      owner: id === 'B' ? roles.b : roles.a,
      path: ['A', 'B'].includes(id) ? '/knowledge/' + id + '/home?assetSample=1' : '',
    }))
  const docs: AssetDoc[] = [],
    activity: Activity[] = (m.assetJournal?.activity ?? []).filter((e) => e.sample)
  const timeline: Timeline = { since: '2026-12-01', start: [4, 0], events: [] }
  const keys = new Map<string, string>()
  for (const f of fixture.documents) {
    const actor = f.creator === '甲' ? 'a' : 'b',
      key = f.library + '/' + f.id
    keys.set(f.id, key)
    activity.push({
      id: 'create/' + key,
      key,
      actor,
      org: organization(actor),
      kind: '创建',
      at: f.created + 'T08:00',
    })
    timeline.events.push({ day: f.created, kind: '新增', count: 1, lib: false })
    if (!libs.some((l) => l.id === f.library) || (group === '归档后删除 Y' && f.id === 'Y'))
      continue
    docs.push({
      id: f.id,
      lib: f.library,
      name:
        f.id === 'X'
          ? doc.name
          : ({ Y: '培训归档样例 Y', Z: '员工手册 Z', W: '培训规范 W' } as Record<string, string>)[
              f.id
            ],
      live: group !== '无生效文档',
      version: f.id === 'X' ? (published(doc)?.n ?? 1) : 1,
      path: f.id === 'X' ? '/knowledge/A/X/preview?assetSample=1' : '',
      likes: 0,
      stars: 0,
      watching: 0,
    })
  }
  const day = '2026-12-15'
  if (group === '新增草稿') {
    docs.push({
      id: 'draft',
      lib: 'A',
      live: false,
      version: 0,
      name: '待发布草稿',
      path: '',
      stars: 0,
      likes: 0,
      watching: 0,
    })
    timeline.events.push({ day, kind: '新增', count: 1, lib: false })
    activity.push({
      id: 'draft',
      key: 'A/draft',
      actor: 'a',
      org: organization('a'),
      kind: '创建',
      at: day + 'T11:45',
    })
  }
  if (['归档 B', '恢复 B'].includes(group)) {
    for (const lib of [true, false]) {
      timeline.events.push({ day, kind: '移出', count: lib ? 1 : 2, lib })
      if (group === '恢复 B') timeline.events.push({ day, kind: '恢复', count: lib ? 1 : 2, lib })
    }
  }
  if (group === '归档后删除 Y') timeline.events.push({ day, kind: '移出', count: 1, lib: false })
  fixture.views.forEach((v, i) => {
    const actor = v.user === '甲' ? 'a' : 'b'
    activity.push({
      key: keys.get(v.document)!,
      actor,
      id: v.id,
      org: organization(actor),
      kind: '查看',
      at: v.day + 'T' + String(8 + i).padStart(2, '0') + ':30',
    })
  })
  const citations = fixture.responses
    .filter((t) => t.type === '正式')
    .flatMap((t) =>
      t.sources.map((s) => ({ id: t.id, key: keys.get(s.split('@')[0])!, at: t.day + 'T09:00' })),
    )
  return { libs, docs, activity, citations, timeline }
}
const unique = <T>(list: T[], id: (v: T) => string) => [
  ...new Map(list.map((v) => [id(v), v])).values(),
]
export function assets(m: Meta, r: Role, group: string, now = Date.now()) {
  if (!assetGroups.includes(group) || !(r === 'a' || (r === 'editor' && group === '本地记录')))
    throw Error('暂无该范围的资产权限')
  const sample = group !== '本地记录'
  if (sample) now = baseTime
  const { libs, docs, activity, citations, timeline } = sample
    ? sampleScope(m, group)
    : real(m, r, now)
  const from = days(now, 30).from,
    until = beijing(now)
  const keys = new Set(docs.map((d) => d.lib + '/' + d.id))
  const events = unique(activity, (e) => e.id).filter(
    (e) => e.at <= until && (keys.has(e.key) || libs.some((l) => l.id === e.key)),
  )
  const refs = unique(citations, (c) => JSON.stringify([c.id, c.key])).filter((e) => e.at <= until)
  const recent = events.filter((e) => e.at >= from)
  const ranked = docs
    .filter((d) => d.live)
    .map((d) => {
      const key = d.lib + '/' + d.id,
        cites = refs.filter((e) => e.key === key)
      const views = recent.filter((e) => e.kind === '查看' && e.key === key).length,
        count = cites.filter((e) => e.at >= from).length
      return {
        ...d,
        library: libs.find((l) => l.id === d.lib)!.name,
        views,
        count,
        active: !!(views || count),
        cited: cites.length > 0,
      }
    })
    .sort((a, b) => b.views - a.views || a.id.localeCompare(b.id) || a.lib.localeCompare(b.lib))
  const top = libs
    .map((l) => ({
      ...l,
      views: recent.filter((e) => e.kind === '访问库' && e.key === l.id).length,
      active: ranked.filter((d) => d.lib === l.id && d.active).length,
    }))
    .sort((a, b) => b.views - a.views || a.id.localeCompare(b.id))
  const cited = ranked.filter((d) => d.cited).length,
    active = ranked.filter((d) => d.active).length
  const baseline = timeline?.baseline
  const comparisons =
    baseline?.month === date(now).slice(0, 7)
      ? [
          libs.length - baseline.stock[0],
          docs.length - baseline.stock[1],
          active - baseline.active,
          ranked.length && baseline.live
            ? Number((100 * (cited / ranked.length - baseline.cited / baseline.live)).toFixed(2))
            : null,
        ]
      : undefined
  return {
    now,
    scope: m.knowledge.accessRevision,
    libs: top.slice(0, 10),
    docs: ranked.slice(0, 10),
    stock: [libs.length, docs.length],
    live: ranked.length,
    cited,
    active,
    comparisons,
    rate: percent(cited, ranked.length),
    events: events.filter((e) => e.kind !== '访问库' && (r === 'a' || e.actor === r)),
    timeline,
  }
}
export type Assets = ReturnType<typeof assets>
export function period(label: string, now: number) {
  if (label === '全年') return { from: date(now).slice(0, 4) + '-01-01', to: date(now) }
  if (label === '本周' || label === '本月')
    return { from: observe(label, now).start, to: date(now) }
  return days(now, label === '今日' ? 1 : label === '近 7 天' ? 7 : 30)
}
const daily = (from: string, to: string) =>
  Array.from(
    {
      length: Math.max(
        0,
        Math.min(366, Math.floor((Date.parse(to) - Date.parse(from)) / 86400000) + 1),
      ),
    },
    (_, i) => date(Date.parse(from) + i * 86400000),
  )
export function staff(data: Assets, kind: string, label: string, org = '') {
  const range = period(label, data.now)
  const list = data.events
    .filter(
      (e) =>
        e.kind === kind &&
        e.at >= range.from &&
        e.at.slice(0, 10) <= range.to &&
        (!org || org === e.org),
    )
    .sort((a, b) => a.at.localeCompare(b.at))
  const people = [...new Set(list.map((e) => e.actor))]
    .map((actor) => {
      const rows = list.filter((e) => e.actor === actor)
      return {
        actor,
        org: [...new Set(rows.map((e) => e.org))].join('、'),
        count: rows.length,
        documents: new Set(rows.map((e) => e.key)).size,
        first: rows[0].at,
        last: rows.at(-1)!.at,
      }
    })
    .sort((a, b) => b.count - a.count || a.actor.localeCompare(b.actor))
  const buckets =
    label === '今日'
      ? Array.from(
          { length: Number(beijing(data.now).slice(11, 13)) + 1 },
          (_, i) => range.from + 'T' + String(i).padStart(2, '0'),
        )
      : [...new Set(daily(range.from, range.to).map((d) => (label === '全年' ? d.slice(0, 7) : d)))]
  const trend = buckets.map((key) => ({
    key,
    value:
      kind === '查看' && key < (data.timeline?.since ?? date(data.now)).slice(0, key.length)
        ? null
        : new Set(list.filter((e) => e.at.startsWith(key)).map((e) => e.actor)).size,
  }))
  return { people, trend, total: list.length, range, keys: [...new Set(list.map((e) => e.key))] }
}
export function growth(data: Assets, from: string, to: string) {
  const series = data.timeline
  const carry = series ? [...series.start] : []
  const events = series?.events ?? []
  const sign = (kind: string) => (kind === '移出' ? -1 : 1)
  for (const e of events) if (e.day < from) carry[e.lib ? 0 : 1] += sign(e.kind) * e.count
  return daily(from, to).map((key) => {
    const counts = [true, false].map((lib, i) => {
      if (!series || key < series.since || key > date(data.now)) return null
      const today = events.filter((e) => e.day === key && e.lib === lib)
      const sum = (k: string) => today.filter((e) => e.kind === k).reduce((n, e) => n + e.count, 0)
      const start = carry[i],
        added = sum('新增'),
        restored = sum('恢复'),
        lost = sum('移出')
      const end = start + added + restored - lost
      carry[i] = end
      return { start, added, restored, lost, end, net: end - start }
    })
    return {
      key,
      counts,
      values: counts.map((x, i) => (key === date(data.now) ? data.stock[i] : (x?.end ?? null))),
    }
  })
}

// 跨月后第一次写入前，按上月最后一分钟锁定尚未变更的可见存量和事件。
export function captureMonthEnd(m: Meta, now = Date.now()) {
  const month = date(now).slice(0, 7),
    last = Date.parse(month + '-01T00:00:00+08:00') - 1
  for (const role of ['a', 'editor'] as const) {
    const history = m.assetJournal?.stock[role]
    if (!history || history.since > date(last) || history.baseline?.month === month) continue
    const { stock, active, live, cited } = assets(m, role, '本地记录', last)
    history.baseline = { month, stock, active, live, cited }
  }
}
