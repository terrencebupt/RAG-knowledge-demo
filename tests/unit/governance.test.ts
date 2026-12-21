import { it, expect } from 'vitest'
import { seed, type Role } from '../../src/domain/model'
import { analysis, example, metrics, table } from '../../src/domain/analysis'
import { advance, seeded, startAttempt } from '../../src/domain/documents'
import {
  calculate,
  daily,
  dashboard,
  grade,
  initialHealth,
  weightError,
} from '../../src/domain/governance'
import {
  govern,
  governanceDue,
  governanceView,
  type Operation,
} from '../../src/application/governance'
const now = Date.parse('2026-12-15T12:00:00+08:00')
function fixture() {
  const m = seed(),
    l = m.knowledge.libraries[0],
    doc = l.items.find((d) => d.id === 'X')!
  const act = (intent: Operation, r: Role = 'a') =>
    govern(m, r, { library: l.id, revision: m.governance?.A?.revision ?? 0, intent }, now)
  const issue = (action: string, r: Role = 'a', note = '证据') =>
    act({ op: 'issue', action, id: 'I1', person: 'editor', deadline: '2099-01-01', note }, r)
  const view = (r: Role = 'a') => governanceView(m, r)
  return { m, l, doc, act, issue, view }
}
it('K49 V04 自然日边界，重复切片去重，未命中仍计机构', () => {
  const d = example(false)
  d.requests[0].hits.push(d.requests[0].hits[0])
  d.requests[0].at = '2026-12-14T00:00'
  d.requests[1].at = '2026-12-15T23:59'
  d.requests.push({ ...d.requests[0], id: 'late', at: '2026-12-16T00:00' })
  const q = { start: '2026-12-14', end: '2026-12-15' }
  expect(table(d, 'visits', q).rows).toHaveLength(3)
  expect(table(d, 'chunks', q).rows.map((r) => r[0])).toEqual(['2', '1'])
  expect(table(d, 'organizations', q).rows).toEqual([
    ['2', '机构甲'],
    ['1', '机构乙'],
  ])
  expect(table(d, 'visits', { ...q, 机构: '乙' }).rows).toEqual([])
})
it('K50 K52 统计分母与上传最新状态独立', () => {
  const d = example(false)
  expect(table(d, 'uploads', { 状态: '失败' }).rows).toHaveLength(1)
  expect(table(d, 'external', { 状态: '失败' }).rows).toHaveLength(0)
  expect(
    metrics([{ cited: ['X', 'X'] }, { cited: ['X', 'D02'] }], ['X', 'D02', 'a', 'b'], 2, 3),
  ).toEqual([3, 2, '50%', '66.67%'])
  expect(metrics([], [], 0, 0)).toEqual([0, 0, '—', '—'])
})
it('V02 撤权先于聚合，管理员无默认明细权', () => {
  const { m, l, view } = fixture()
  expect(() => analysis(m, l, 'b')).toThrow()
  expect(view('c').rows).toEqual([])
  l.grants.editor = 5
  expect(view('editor').rows[0].issues).toHaveLength(1)
  l.items.find((i) => i.id === 'X')!.grants.editor = 1
  expect(view('editor').rows[0].issues).toHaveLength(0)
  l.grants.editor = 2
  expect(view('editor').rows).toEqual([])
})
it('V07–12 分级使用原分，每日末次快照独立且不插值', () => {
  const { view } = fixture()
  expect([39.99, 40, 60, 79.99, 80, 90, null, 101].map(grade)).toEqual([
    '危险',
    '较差',
    '一般',
    '一般',
    '良好',
    '优秀',
    '未评分',
    '待核',
  ])
  const rows = view().rows
  const history = dashboard(rows, '历史快照', '2026-12-14', '2026-12-15')
  expect(history.dims[3]).toMatchObject({ value: 40, count: 1, missing: 1 })
  expect(history.avg).toBe(80)
  expect(
    daily(
      rows.map((r) => r.history),
      '2026-12-14',
      '2026-12-15',
    ),
  ).toEqual([
    { day: '2026-12-14', count: 2, value: 80 },
    { day: '2026-12-15', count: 0, value: null },
  ])
  expect(dashboard([], '', '2026-12-14', '2026-12-15').avg).toBeNull()
  expect(dashboard(rows, '未评分有问题', '2026-12-14', '2026-12-15').issues).toHaveLength(3)
})
it('K53–54 失败保留原权重和时间，重算只追加一个快照', () => {
  const { m, act } = fixture(),
    original = initialHealth('A').current
  for (const n of [29, 31, 29.5, -1, 101]) expect(weightError([n, 25, 25, 20])).not.toBe('')
  expect(calculate([0, 0, null, 0], original.weights, '').score).toBeNull()
  const op = { op: 'score' as const, fail: true, weights: [25, 25, 25, 25] }
  act(op)
  expect(() => act(op)).toThrow()
  governanceDue(m, now + 1500)
  expect(m.governance!.A.current).toEqual(original)
  act({ ...op, fail: false })
  governanceDue(m, now + 1500)
  governanceDue(m, now + 3000)
  expect(m.governance!.A.current.score).toBe(70)
  expect(m.governance!.A.history).toHaveLength(3)
})
it('K55–57 转交后仅当前负责人可提交，关闭不能重放，贡献按完成日归属', () => {
  const { issue, view } = fixture()
  expect(view().tasks).toHaveLength(0)
  issue('转交')
  expect(view('editor').tasks[0].assignee).toBe('editor')
  expect(() => issue('提交处理')).toThrow()
  issue('提交处理', 'editor')
  expect(() => issue('验收通过')).toThrow()
  issue('复检')
  issue('验收通过')
  expect(() => issue('验收通过')).toThrow()
  expect(dashboard(view().rows, '', '2026-12-15', '2026-12-15').people).toEqual([['editor', 1]])
  expect(dashboard(view().rows, '', '2026-12-16', '2026-12-16').people).toEqual([])
})
it('K58–59 节点快照、非本人、撤权暂停、旧版与重复提交', () => {
  const { act, doc, l, view } = fixture()
  const review = {
    enabled: true,
    policy: '标准复核',
    node: 0,
    reviewers: ['a', 'editor'] as Role[],
    results: [],
    records: [],
  }
  const v = seeded(doc)
  v.review = review
  v.n = 2
  v.admission = '未提交'
  delete v.publishedAt
  doc.published = 1
  doc.versions = [seeded(doc), v]
  startAttempt(v, 'a', now)
  v.stage = '已解析'
  advance(v, v.attempts[0].id, now + 1000)
  expect(v.due).toBeUndefined()
  const first = { item: 'X', node: 0, n: 2 }
  const op = { op: 'decide' as const, reject: false, note: '', entries: [first, first] }
  expect(() => act(op, 'editor')).toThrow()
  expect(act(op)).toContain('跳过 1')
  expect(() => act(op)).toThrow()
  l.grants.editor = 2
  expect(view().rows[0].reviews[0].paused).toBe(true)
  const next = { ...op, entries: [{ ...first, node: 1 }] }
  expect(() => act(next, 'editor')).toThrow()
  l.grants.editor = 4
  expect(() => act({ ...next, reject: true }, 'editor')).toThrow()
  expect(() => act({ ...next, entries: [{ ...first, node: 1, n: 1 }] }, 'editor')).toThrow()
  act({ ...next, reject: true, note: '修订' }, 'editor')
  expect(v.stage).toBe('已解析')
  expect(v.admission).toBe('已驳回')
  expect(v.due).toBeUndefined()
  expect(doc.published).toBe(1)
})
it('K60 每日计划按北京时间执行，重复唤醒及停用不重复排队', () => {
  const { m, act } = fixture()
  act({ op: 'plan', name: '检查', periodic: true, time: '12:01', policy: '检索可用性' })
  const h = m.governance!.A
  expect(governanceDue(m).next).toBe(now + 60000)
  governanceDue(m, now + 60000)
  governanceDue(m, now + 60000)
  expect(h.runs).toHaveLength(1)
  act({ op: 'toggle', id: h.plans[0].id })
  governanceDue(m, now + 86400000)
  expect(h.runs).toHaveLength(1)
  expect(h.runs[0].added).toBe(0)
  expect(h.issues).toHaveLength(1)
})
