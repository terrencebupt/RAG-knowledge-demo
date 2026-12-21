import { expect, it } from 'vitest'
import { setup, ask, done } from './agentFixture'
import { assets, staff, growth, captureMonthEnd, period } from '../../src/domain/assets'
import { trackInventory, recordOpen, journal } from '../../src/domain/assetJournal'
import {
  calls,
  details,
  detailSheet,
  normalize,
  modelReport,
  totals,
  type Call,
} from '../../src/domain/consumption'
import { stamp } from '../../src/domain/model'
import { newItem } from '../../src/domain/knowledge'
import { historyOf } from '../../src/domain/documents'
const now = Date.parse(stamp),
  day = '2026-12-15',
  sample = '统计样例',
  local = '本地记录'
it('V16–17 正式引用按回答和文档计，文档版本、草稿与空集合', async () => {
  const { m, g, x, l } = setup()
  ask(m)
  await done(m)
  const t = g.turns[0]
  t.time = now
  t.sources.push({ ...t.sources[0], index: 2 })
  g.turns.push(
    { ...t, answerId: 'debug', channel: '调试' },
    { ...t, answerId: 'other', channel: 'SDK' },
  )
  const view = () => assets(m, 'a', local, now)
  recordOpen(m, 'a', 'A', 'X', 'read-x', false, now)
  const initial = view()
  expect(initial.docs.find((d) => d.id === 'X')).toMatchObject({
    count: 2,
    active: true,
    cited: true,
  })
  expect(initial.cited).toBe(1)
  x.versions = historyOf(x)
  x.versions.push({ ...x.versions[0], n: 2 })
  x.published = 2
  l.items.push({ ...newItem('draft', '草稿', '0', day, '甲', 'file'), versions: [] })
  expect(view().stock[1]).toBe(initial.stock[1] + 1)
  expect(view().live).toBe(initial.live)
  expect(view().rate).toBe(initial.rate)
  expect(t.sources[0].v).toBe(1)
  expect(assets(m, 'a', '无生效文档').rate).toBe('—')
})
it('V18–21 查看事件幂等、人员按账号去重、组织过滤、标记与查看独立', () => {
  const { m, x } = setup()
  for (const id of ['A', 'A', 'B']) recordOpen(m, 'a', 'A', 'X', id, false, now)
  expect(recordOpen(m, 'qa', 'A', 'X', 'invalid')).toBe(false)
  expect(recordOpen(m, 'a', 'A', 'F', 'folder')).toBe(false)
  x.marks = { a: { favorite: true, liked: true }, b: { watching: true } }
  const view = assets(m, 'a', local, now)
  expect(view.docs[0]).toMatchObject({ views: 2, stars: 1, likes: 1, watching: 1 })
  const a = assets(m, 'a', sample)
  expect(staff(a, '查看', '本周').trend.map((x) => x.value)).toEqual([1, 2])
  expect(staff(a, '查看', '本周').people.map((x) => [x.count, x.documents])).toEqual([
    [3, 1],
    [1, 1],
  ])
  expect(staff(a, '创建', '本周').people.map((x) => x.count)).toEqual([2, 1])
  expect(staff(a, '查看', '今日').people.map((x) => x.count)).toEqual([1, 1])
  expect(staff(a, '查看', '全年', '机构乙').total).toBe(1)
  expect(period('本周', Date.parse('2026-12-13T16:00Z')).from).toBe('2026-12-14')
})
it('V22–23 库级归档与恢复、单篇归档后删除、重放和改名不重复计数', () => {
  const { m, l, x } = setup()
  const first = assets(m, 'a', local, now).stock
  const write = (op: () => void) => {
    const end = trackInventory(m, now)
    op()
    end()
  }
  write(() => (l.state = '已归档'))
  expect(assets(m, 'a', local, now).stock).toEqual([first[0] - 1, 0])
  write(() => (l.state = '使用中'))
  write(() => (x.name = '新名称'))
  write(() => (x.state = '已归档'))
  write(() => (x.state = '已删除'))
  write(() => (x.state = '已删除'))
  const data = assets(m, 'a', local, now)
  const trend = growth(data, '2026-12-14', day)
  expect(trend[0].values).toEqual([null, null])
  expect(trend[1].counts[0]).toEqual({
    start: first[0],
    end: first[0],
    lost: 1,
    restored: 1,
    net: 0,
    added: 0,
  })
  expect(trend[1].counts[1]).toMatchObject({
    lost: first[1] + 1,
    restored: first[1],
    net: -1,
    added: 0,
  })
  expect(trend[1].counts[1]!.end).toBe(data.stock[1])
  expect(() => assets(m, 'a', sample)).toThrow(/样例来源/)
  expect(
    growth(assets(setup().m, 'a', sample), '2026-12-14', day).map((r) => r.counts[1]?.end),
  ).toEqual([3, 4])
})
it('V24 跨月前保留同授权口径，变更授权后移除不再可比的基线', () => {
  const { m, l } = setup()
  const later = Date.parse('2027-01-01T00:00:01+08:00')
  trackInventory(m, now)()
  expect(assets(m, 'a', local, now).comparisons).toBeUndefined()
  captureMonthEnd(m, later)
  const end = trackInventory(m, later)
  l.items.push({ ...newItem('new', '新增', '0', '2027-01-01', '甲', 'file'), createdBy: 'a' })
  end()
  captureMonthEnd(m, later)
  expect(assets(m, 'a', local, later).comparisons).toEqual([0, 1, 0, 0])
  const revoke = trackInventory(m, later)
  delete l.grants.editor
  revoke()
  expect(assets(m, 'editor', local, later).comparisons).toBeUndefined()
  expect(assets(m, 'editor', local, later).stock).toEqual([0, 0])
})
it('V25–27 终态替换、重放去重、重试单列，耗时包含 0 和失败', () => {
  const { m } = setup()
  const list: Call[] = calls(m, 'a', sample).rows
  const sum = () => totals(normalize(list, '2026-12-14', day))
  expect(sum()).toMatchObject({ calls: 4, failed: 1, ms: 300, tokens: 400, amount: '0.15' })
  delete list[3].ms
  expect(sum()).toMatchObject({ ms: 300, samples: 3 })
  list[3].ms = 0
  expect(sum().ms).toBe(225)
  for (const c of list) delete c.ms
  expect(sum().ms).toBe('—')
  list.push(list[2], { ...list[3], id: 'R1', status: '进行中' })
  expect(sum()).toMatchObject({ calls: 5, failed: 1 })
  list.push({ ...list[3], id: 'R1', status: '超时', ms: 20, tokens: 7 }, list[4])
  expect(sum()).toMatchObject({ calls: 5, failed: 2, ms: 20, tokens: 407 })
  expect(totals(normalize(list, '2026-12-01', '2026-12-02'))).toMatchObject({
    calls: 0,
    failed: 0,
    ms: '—',
    tokens: 0,
  })
})
it('V28–29 分布、缺测、未知类型与前五并列顺序', () => {
  const { m } = setup()
  const usage = calls(m, 'a', '分页样例')
  const report = modelReport(usage, '2026-12-14', day, '全部')
  expect(report.apps.map((a) => a.id)).toEqual(['G', 'P2', 'P1', 'P3', 'P4'])
  const c = usage.rows[0]
  const inputs = normalize(
    [
      { ...c, input: 4, output: 3, type: 'X' },
      { ...c, id: 'extra', tokens: undefined, input: 10, output: 20 },
    ],
    day,
    day,
  )
  expect(inputs.map((i) => i.tokens)).toEqual([80, 30])
  expect(inputs[0].type).toBe('其它')
  const invalid = modelReport(calls(m, 'a', sample), '2026-12-14', '2026-12-14', '全部')
  expect(invalid.distribution[0].share).toBe('—')
})
it('V30–33 先过滤授权，再聚合、筛选和导出，明细与模型次数一致', () => {
  const { m, g } = setup()
  const read = () => modelReport(calls(m, 'editor', sample), '2026-12-14', day, 'Embedding')
  const report = read()
  expect(JSON.stringify(report.rows)).not.toContain('cents')
  expect(report.stats.calls).toBe(3)
  expect(report.stats.calls).toBe(report.models.reduce((n, x) => n + x.calls, 0))
  expect(report.distribution[0]).toMatchObject({ id: 'E', tokens: 80, share: '100%' })
  const selected = details(report.rows, {
    name: '生成',
    message: 'M1',
    behavior: '生成',
    status: '成功',
  })
  expect(selected.map((c) => c.id)).toEqual(['C3'])
  expect(detailSheet(selected, false).flat()).not.toContain('金额（元）')
  delete g.members.editor
  expect(read().stats.calls).toBe(0)
  expect(read().unassigned).toBeUndefined()
  expect(() => calls(m, 'c', sample)).toThrow()
})
it('V59 普通更新、发布失败无 C5，显式 J04 重放只计一次且无应用归属', () => {
  const { m, x } = setup()
  const read = () => modelReport(calls(m, 'a', sample), '2026-12-14', day, '全部')
  x.versions = historyOf(x)
  const v = { ...x.versions[0], n: 2, note: '一般修订' }
  x.versions.push(v)
  trackInventory(m)()
  expect(journal(m).c5).toBeUndefined()
  v.note = 'J04'
  v.stage = '处理失败'
  trackInventory(m)()
  expect(read().stats.calls).toBe(4)
  v.stage = '处理完成'
  x.published = 2
  trackInventory(m)()
  trackInventory(m)()
  expect(read().stats).toMatchObject({ calls: 5, ms: 280, tokens: 450, amount: '0.16' })
  expect(read().unassigned).toMatchObject({ calls: 1, tokens: 50 })
  expect(read().apps[0].tokens).toBe(400)
  expect(calls(m, 'a', local).rows).toHaveLength(0)
})
