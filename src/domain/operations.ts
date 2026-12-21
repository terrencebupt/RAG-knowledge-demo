import type { Row } from '../application/operations'
import { beijing } from './documents'
import { percent } from './governance'

export const date = (time: number) => beijing(time).slice(0, 10)
export const displayTime = (time: number) => beijing(time).replace('T', ' ')
export const days = (now: number, n: number) => ({
  from: date(now - (n - 1) * 86400000),
  to: date(now),
})
export type Query = Record<string, string>
export const split = (value?: string) => value?.split(',').filter(Boolean) ?? []
export const vote = (r: Row) =>
  !r.formal ? '调试记录' : !r.feedback ? '未评价' : r.feedback.positive ? '点赞' : '点踩'
export const stampOf = (r: Row, page: string) => (page === 'P10' ? r.feedback!.at : r.time)
export const locationKey = (r: Row) => JSON.stringify([r.app, r.thread, r.turn, r.answerId])
export function matching(rows: Row[], page: string, q: Query) {
  const allowed = (filter: string, value: string) => !filter || split(filter).includes(value)
  const contains = (text: string, key: string) =>
    !key || text.toLowerCase().includes(key.trim().toLowerCase())
  return rows
    .filter((r) => {
      if ((page === 'P10' && !r.feedback) || (page === 'P09' && !r.formal)) return false
      if (q.locate)
        return page === 'P10' ? r.feedback?.id === q.locate : locationKey(r) === q.locate
      const d = date(stampOf(r, page))
      return (
        (!q.from || d >= q.from) &&
        (!q.to || d <= q.to) &&
        (!q.app || q.app === r.app) &&
        allowed(q.channel, r.channel) &&
        allowed(q.type, vote(r)) &&
        allowed(q.status, r.feedback?.status ?? '') &&
        contains(r.question, q.term) &&
        contains(r.name, q.user)
      )
    })
    .sort((a, b) => stampOf(b, page) - stampOf(a, page) || a.answerId.localeCompare(b.answerId))
}
export function counts(rows: Row[]) {
  const feedback = rows.flatMap((r) => (r.feedback ? [r.feedback] : []))
  const q = rows.length,
    f = feedback.length,
    p = feedback.filter((x) => x.positive).length,
    n = f - p
  const pending = feedback.filter((x) => x.status === '待处理').length
  const u = pending + feedback.filter((x) => x.status === '处理中').length
  return { q, f, p, n, u, pending, satisfaction: percent(p, f), ratio: f ? p / f : -1 }
}
export function metrics(
  rows: Row[],
  page: string,
  now: number,
): [string, string | number, string][] {
  if (page === 'P11') {
    const recent = days(now, 60)
    return [
      ['全部记录', rows.length, '含调试和渠道测试'],
      ['今日问答', rows.filter((r) => date(r.time) === recent.to).length, '筛选范围内'],
      [
        '参与用户',
        new Set(
          rows
            .filter((r) => date(r.time) >= recent.from && date(r.time) <= recent.to)
            .map((r) => r.user),
        ).size,
        '近 60 天按账号去重',
      ],
      [
        '问答主题',
        new Set(rows.map((r) => r.topic).filter(Boolean)).size,
        '未归类 ' + rows.filter((r) => !r.topic).length + ' 条',
      ],
    ]
  }
  const { q, f, p, n, u, pending, satisfaction } = counts(rows)
  return page === 'P10'
    ? [
        ['反馈总量', f, '当前全部匹配'],
        ['点赞', p, '无需处理'],
        ['点踩', n, '包含已处理'],
        ['待处理', pending, '处理中 ' + (u - pending) + ' 条'],
      ]
    : [
        ['累计问答', q, '正式回答'],
        ['累计反馈', f, '有效评价'],
        ['满意度', satisfaction, '点赞 / 反馈'],
        ['点赞率', percent(p, q), '点赞 / 问答'],
        ['点踩率', percent(n, q), '点踩 / 问答'],
        ['反馈率', percent(f, q), '反馈 / 问答'],
        ['未解决问题占比', percent(u, n), '未解决 / 点踩'],
      ]
}
function groupBy(rows: Row[], key: (r: Row) => string) {
  const groups = new Map<string, Row[]>()
  for (const row of rows) {
    const id = key(row)
    if (!groups.has(id)) groups.set(id, [])
    groups.get(id)!.push(row)
  }
  return groups
}
export function ranking(rows: Row[]) {
  return Array.from(
    groupBy(rows, (r) => r.app),
    ([app, group]) => ({ app, name: group[0].appName, ...counts(group) }),
  ).sort((a, b) => b.ratio - a.ratio || b.f - a.f || a.app.localeCompare(b.app))
}
export function daily(rows: Row[], from: string, to: string) {
  const groups = groupBy(rows, (r) => date(r.time))
  const result = []
  const end = Date.parse(to)
  for (let at = Date.parse(from); at <= end && result.length < 366; at += 86400000) {
    const day = date(at)
    result.push({ day, ...counts(groups.get(day) ?? []) })
  }
  return result
}
export function issues(rows: Row[], cats: string[], word = '') {
  return rows.filter(
    (r) =>
      r.feedback &&
      !r.feedback.positive &&
      (!cats.length || cats.some((c) => r.feedback!.categories.includes(c))) &&
      r.question.includes(word),
  )
}
export function keywords(rows: Row[]) {
  return [
    '归档',
    '出差',
    '住宿',
    '发票',
    '会议室',
    '申请',
    '行程单',
    '报销',
    '费用',
    '凭证',
    '材料',
    '培训',
    '上限',
    '流程',
    '制度',
    '标准',
    '附件',
    '审批',
  ]
    .map((word) => ({ word, count: rows.filter((r) => r.question.includes(word)).length }))
    .filter((x) => x.count)
    .sort((a, b) => b.count - a.count)
}
