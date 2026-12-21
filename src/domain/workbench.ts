import { charCount, grids, available, type LibraryView, type ItemView } from './knowledge'
import { beijing, MB, sizeText, historyOf } from './documents'
import type { Role } from './model'

export const kinds = [
  '推荐知识库',
  '快捷入口',
  '热门文档',
  '动态',
  '热门应用',
  '我的关注',
  '我的收藏',
  '最近访问',
] as const
export type Kind = (typeof kinds)[number]
export type Tile = {
  id: string
  kind: Kind
  title: string
  limit: number
  shown: number
  defaultType: 'space' | 'doc'
}
export type BoardRow = { id: string; style: number; columns: Tile[][] }
export type Board = { revision: number; rows: BoardRow[] }
export type Visit = { key: string; at: number }
export type Task = {
  id: string
  title: string
  detail: string
  initiator: Role
  assignee: Role
  done: Role[]
  status: '待处理' | '已完成'
  at: string
  key?: string
  issuePath?: string
}
export type Workspace = {
  boards: Partial<Record<Role, Board>>
  visits: Partial<Record<Role, Visit[]>>
  tasks: Task[]
}
export function tile(kind: Kind, id: string = crypto.randomUUID(), limit = 5, shown = limit): Tile {
  return { id, kind, title: kind, limit, shown, defaultType: 'space' }
}
export function boardRow(style: number): BoardRow {
  return { id: crypto.randomUUID(), style, columns: grids[style].split(' ').map(() => []) }
}
export function initialBoard(role: Role): Board {
  const suffix = role === 'a' ? '' : '-' + role
  return {
    revision: 0,
    rows: [
      {
        id: 'main' + suffix,
        style: 0,
        columns: [
          [
            tile('我的关注', 'focus' + suffix, 4),
            tile('最近访问', 'recent' + suffix, 4, 5),
            tile('动态', 'feed' + suffix, 20, 5),
          ],
        ],
      },
    ],
  }
}
export const allTiles = (rows: BoardRow[]) => rows.flatMap((r) => r.columns.flat())
export function boardIssue(rows: BoardRow[]) {
  const ids = new Set<string>(),
    seen = new Set<string>()
  if (!rows.length) return { id: '', message: '请至少添加一个布局和一个组件' }
  for (const r of rows) {
    if (
      !Number.isInteger(r.style) ||
      !grids[r.style] ||
      r.columns.length !== grids[r.style].split(' ').length ||
      !r.columns.flat().length
    )
      return { id: r.id, message: '布局不能为空，请添加组件或删除布局' }
    if (ids.has(r.id) || !r.id) return { id: r.id, message: '布局标识无效' }
    ids.add(r.id)
    for (const w of r.columns.flat()) {
      const id = w.id
      if (!kinds.includes(w.kind) || seen.has(w.kind) || ids.has(id) || !/^[-\w]+$/.test(id))
        return { id, message: '组件重复或标识无效' }
      ids.add(id)
      seen.add(w.kind)
      if (!w.title.trim() || charCount(w.title.trim()) > 32)
        return { id, message: '标题须为 1–32 个字符' }
      if (w.kind !== '快捷入口' && (!Number.isInteger(w.limit) || w.limit < 1 || w.limit > 50))
        return { id, message: '显示数量须为 1–50 的整数' }
      if (!['space', 'doc'].includes(w.defaultType)) return { id, message: '请选择关注类型' }
    }
  }
}
export function normalize(rows: BoardRow[], base: BoardRow[], adopt: string[]) {
  const existing = allTiles(base)
  return rows.map((row) => ({
    ...row,
    columns: row.columns.map((col) =>
      col.map((w) => {
        const prev = existing.find((t) => t.id === w.id && t.kind === w.kind)
        const shown = prev && prev.limit === w.limit && !adopt.includes(w.id) ? prev.shown : w.limit
        return { ...w, title: w.title.trim(), shown }
      }),
    ),
  }))
}
export function changes(before: BoardRow[], after: BoardRow[]) {
  const places = (rows: BoardRow[]) =>
    rows.flatMap((r, j) =>
      r.columns.flatMap((c, k) =>
        c.map((w, n) => ({ ...w, place: j + 1 + ' 行 ' + (k + 1) + ' 列 第 ' + (n + 1) + ' 项' })),
      ),
    )
  const a = places(before),
    b = places(after),
    result: string[] = []
  if (before.map((r) => r.id).join() !== after.map((r) => r.id).join())
    result.push('布局调整　' + before.length + ' 行 → ' + after.length + ' 行')
  for (const w of a) if (!b.some((t) => t.id === w.id)) result.push('移除「' + w.title + '」')
  for (const w of b) {
    const old = a.find((t) => t.id === w.id)
    if (!old) {
      result.push(
        '添加「' +
          w.title +
          '」 · ' +
          w.place +
          (w.kind === '快捷入口' ? '' : ' · ' + w.shown + ' 条'),
      )
      continue
    }
    if (w.place !== old.place)
      result.push('移动「' + w.title + '」　' + old.place + ' → ' + w.place)
    if (w.title !== old.title) result.push('标题　' + old.title + ' → ' + w.title)
    if (w.defaultType !== old.defaultType)
      result.push(
        w.title + '默认显示　' + (old.defaultType === 'space' ? '知识库 → 文档' : '文档 → 知识库'),
      )
    if (w.shown !== old.shown || w.limit !== old.limit)
      result.push(w.title + '主屏　' + old.shown + ' → ' + w.shown + ' 条')
  }
  return result
}
export function instancePath(board: Board, index: number) {
  const kind = index === 2 ? '最近访问' : '动态'
  const id = allTiles(board.rows).find((w) => w.kind === kind)?.id
  return id ? (index === 2 ? 'WorkbenchComposite-' : 'SpaceDynamics-') + id : ''
}
export function usage(bytes: number, total = 1024 * MB) {
  if (!Number.isFinite(bytes) || bytes < 0 || !Number.isFinite(total) || total <= 0) return
  return {
    percent: Math.min(100, Math.floor((bytes / total) * 100)),
    text: sizeText(bytes) + ' / ' + sizeText(total),
  }
}
export function exampleTasks(): Task[] {
  return ['报销材料复核', '出行指南校对', '培训计划确认', '资料归档检查'].map((title, j) => ({
    id: 'Q' + (j + 1),
    title,
    detail: [
      '请核对费用凭证与行程记录。',
      '确认行前提示是否完整。',
      '请检查下月培训时间。',
      '已完成归档信息复核。',
    ][j],
    initiator: j === 1 || j === 2 ? 'a' : 'b',
    assignee: j === 2 ? 'b' : 'a',
    done: j === 3 ? ['a'] : [],
    status: j === 3 ? '已完成' : '待处理',
    at: '2026-12-15 10:0' + (4 - j),
    key: j === 0 ? 'finance/D02' : undefined,
  }))
}
export function inScope(t: Task, role: Role, scope: string) {
  const pending = t.assignee === role && t.status === '待处理',
    initiated = t.initiator === role,
    processed = t.done.includes(role)
  return scope === 'pending'
    ? pending
    : scope === 'initiated'
      ? initiated
      : scope === 'processed'
        ? processed
        : pending || initiated || processed
}
export const quickDates = ['今天', '昨天', '近 7 天', '近 30 天', '本月', '上月']
export function dateRange(label: string, now = Date.now()) {
  const day = beijing(now).slice(0, 10)
  const start = Date.parse(day + 'T00:00Z')
  const iso = (t: number) => new Date(t).toISOString().slice(0, 10)
  if (label.endsWith('月')) {
    const d = new Date(start)
    const month = d.getUTCMonth() - (label === '上月' ? 1 : 0)
    return [
      iso(Date.UTC(d.getUTCFullYear(), month, 1)),
      iso(Date.UTC(d.getUTCFullYear(), month + 1, 0)),
    ]
  }
  const end = start - (label === '昨天' ? 86400000 : 0)
  return [iso(end - (label === '近 7 天' ? 6 : label === '近 30 天' ? 29 : 0) * 86400000), iso(end)]
}
export function timestamp(ms: number) {
  return new Date(ms + 28800000).toISOString().slice(0, 19).replace('T', ' ')
}
export type Entry = {
  key: string
  title: string
  lib: string
  scope: string
  author: string
  updated: string
  at: string
  path: string
  item?: ItemView
  pdf?: boolean
  action?: string
  actor?: string
  event?: string
  task?: Task
}
export const sampleVisits = [
  'finance/D02',
  'finance/D01',
  'office/D03',
  'office/D04',
  'office/D05',
  'office/D06',
].map((key, i) => ({ key, at: Date.parse('2026-12-15T11:59:00+08:00') - i * 60000 }))
const days = [
  '12-15 09:00:00',
  '12-15 00:00:00',
  '12-14 23:59:59',
  '12-09 00:00:00',
  '12-08 23:59:59',
]
const sampleEvents = Array.from({ length: 49 }, (_, i) => ({
  event: 'E' + String(i + 1).padStart(2, '0'),
  key: i === 24 ? 'finance/D02' : 'finance/D01',
  at:
    i < 5
      ? '2026-' + days[i]
      : i === 48
        ? '2026-11-30 16:00:00'
        : timestamp(Date.parse('2026-12-07T23:00+08:00') - (i - 5) * 3600000 * 3),
  actor: i === 24 ? '乙' : '甲',
  action: i === 48 || i === 24 ? '新增' : '更新',
}))
export function project(libraries: LibraryView[], role: Role, visits: Visit[], tasks: Task[]) {
  const spaces: Entry[] = [],
    documents: Entry[] = [],
    watching: Entry[] = [],
    favorites: Entry[] = [],
    events: Entry[] = []
  for (const l of libraries) {
    if (l.state !== '使用中') continue
    spaces.push({
      key: l.id,
      lib: l.id,
      title: l.name,
      scope: l.name,
      author: l.owner,
      updated: l.created,
      at: l.followed ? l.followedAt || l.created : '',
      path: '/knowledge/' + l.id + '/home',
    })
    for (const i of l.items) {
      if (i.kind === 'folder' || !available(l, i)) continue
      const versions = historyOf(i)
      const key = l.id + '/' + i.id
      const entry: Entry = {
        key,
        lib: l.id,
        title: i.name,
        scope: l.name,
        author: i.author,
        updated: i.updated,
        at: '',
        path: '/knowledge/' + key + (i.kind === 'qa' ? '/qa' : '/preview'),
        item: i,
        pdf: versions.at(-1)?.format === 'pdf',
      }
      documents.push(entry)
      const marks = i.marks?.[role]
      if (marks?.favorite) favorites.push({ ...entry, at: marks.favoriteAt ?? i.updated })
      if (marks?.watching) watching.push({ ...entry, at: marks.watchingAt ?? i.updated })
      for (const v of i.changes) {
        events.push({
          ...entry,
          event: key + '/' + v.n,
          actor: v.editor,
          action: v.n === 1 ? '新增' : '更新',
          at: v.at.replace('T', ' '),
        })
      }
    }
  }
  const byKey = new Map(documents.map((d) => [d.key, d]))
  for (const e of sampleEvents) {
    const doc = byKey.get(e.key)
    if (doc) events.push({ ...doc, ...e })
  }
  const recent = visits.flatMap((v) => {
    const doc = byKey.get(v.key)
    return doc ? [{ ...doc, at: timestamp(v.at) }] : []
  })
  const todos = tasks
    .filter((t) => inScope(t, role, 'all'))
    .map((t): Entry => ({
      key: t.id,
      title: t.title,
      scope: '',
      lib: '',
      author: t.initiator,
      updated: t.at,
      at: t.at,
      path: t.issuePath ?? (t.key ? (byKey.get(t.key)?.path ?? '') : ''),
      task: t,
    }))
    .sort((a, b) => b.at.localeCompare(a.at) || a.key.localeCompare(b.key))
  const newest = (a: Entry, b: Entry) => b.at.localeCompare(a.at)
  const hot = documents
    .filter((d) => d.item!.views > 0)
    .sort((a, b) => b.item!.views - a.item!.views || a.key.localeCompare(b.key))
  return {
    todos,
    spaces,
    followed: spaces.filter((d) => d.at).sort(newest),
    watching: watching.sort(newest),
    favorites: favorites.sort(newest),
    recent,
    hot,
    events: events.sort((a, b) => newest(a, b) || a.event!.localeCompare(b.event!)),
  }
}
