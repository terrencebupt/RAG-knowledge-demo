import { it, expect } from 'vitest'
import { seed } from '../../src/domain/model'
import { kbView } from '../../src/domain/knowledge'
import { MB } from '../../src/domain/documents'
import { prepareWorkspace, saveVisit, saveBoard } from '../../src/application/workbench'
import {
  usage,
  initialBoard,
  normalize,
  project,
  boardIssue,
  exampleTasks,
  inScope,
  dateRange,
  tile,
} from '../../src/domain/workbench'
it('B05–06 个人库容量单位、百分比与空分母', () => {
  expect(usage(0)).toEqual({ percent: 0, text: '0 B / 1 GB' })
  expect(usage(8 * 32 * MB)?.percent).toBe(25)
  expect(usage(8 * 64 * MB)?.percent).toBe(50)
  expect(usage((512 + 5 * 96) * MB)?.percent).toBe(96)
  expect(usage(1024 * MB)?.percent).toBe(100)
  expect(usage(1025 * MB)?.percent).toBe(100)
  expect(usage(0, 0)).toBeUndefined()
  expect(usage(NaN)).toBeUndefined()
})
it('B07 四类待办按处理历史和当前责任人去重', () => {
  const rows = exampleTasks()
  const totals = () =>
    ['all', 'pending', 'initiated', 'processed'].map(
      (s) => rows.filter((t) => inScope(t, 'a', s)).length,
    )
  expect(totals()).toEqual([4, 2, 2, 1])
  rows[0].done.push('a')
  rows[0].status = '已完成'
  expect(totals()).toEqual([4, 1, 2, 2])
})
it('B12–14 成功访问按库和文档去重，另一个身份不共享', () => {
  const m = seed(),
    w = prepareWorkspace(m)
  expect(w.visits.a).toHaveLength(6)
  expect(saveVisit(m, 'a', 'office', 'D06')).toBe(true)
  expect(w.visits.a![0].key).toBe('office/D06')
  saveVisit(m, 'a', 'A', 'D02')
  saveVisit(m, 'a', 'A', 'D02')
  expect(w.visits.a).toHaveLength(7)
  expect(saveVisit(m, 'c', 'office', 'D06')).toBe(false)
  expect(w.visits.c).toBeUndefined()
})
it('B16 上海自然日与跨年边界', () => {
  const m = seed(),
    w = prepareWorkspace(m)
  const now = Date.parse('2026-12-15T04:00Z')
  const d = project(kbView(m.knowledge, 'a').libraries, 'a', w.visits.a!, [])
  expect(d.events).toHaveLength(49)
  expect(d.events[24].key).toBe('finance/D02')
  expect(
    ['今天', '昨天', '近 7 天', '近 30 天', '本月', '上月'].map((label) => {
      const [from, to] = dateRange(label, now)
      return d.events.filter((e) => e.at.slice(0, 10) >= from && e.at.slice(0, 10) <= to).length
    }),
  ).toEqual([2, 1, 4, 49, 48, 1])
  expect(dateRange('上月', Date.parse('2027-01-01T00:01+08:00'))).toEqual([
    '2026-12-01',
    '2026-12-31',
  ])
})
it('B23–25 必填、重复、显示数量和仅改标题', () => {
  const a = initialBoard('a').rows,
    b = structuredClone(a),
    col = b[0].columns[0]
  col[1].title = '最新记录'
  expect(normalize(b, a, [])[0].columns[0].map((i) => i.shown)).toEqual([4, 5, 5])
  expect(normalize(b, a, ['recent', 'feed'])[0].columns[0].map((i) => i.shown)).toEqual([4, 4, 20])
  for (const n of [0, 1.5, 51]) {
    col[1].limit = n
    expect(boardIssue(b)).toBeTruthy()
  }
  col[1].limit = 50
  col[1].title = '文'.repeat(32)
  expect(boardIssue(b)).toBeUndefined()
  col.push(tile('动态'))
  expect(boardIssue(b)).toBeTruthy()
})
it('B27–28 旧稿不能覆盖新版本，身份和库布局独立', () => {
  const m = seed(),
    w = prepareWorkspace(m),
    rows = initialBoard('a').rows
  const original = JSON.stringify(m.knowledge)
  rows[0].columns[0].push(tile('我的收藏'))
  const x = { op: 'publish' as const, revision: 0, rows, adopt: [] }
  saveBoard(w, 'a', x)
  expect(() => saveBoard(w, 'a', x)).toThrow(/冲突/)
  expect(w.boards.a?.revision).toBe(1)
  expect(w.boards.b).toBeUndefined()
  expect(JSON.stringify(m.knowledge)).toBe(original)
})
it('B30 权限撤回后过滤关系、动态和关联任务目标', () => {
  const m = seed(),
    w = prepareWorkspace(m)
  m.finance = false
  prepareWorkspace(m)
  const view = project(kbView(m.knowledge, 'b').libraries, 'b', w.visits.a!, exampleTasks())
  expect(view.recent).toHaveLength(4)
  expect(view.events).toHaveLength(0)
  expect(view.todos.find((t) => t.key === 'Q1')?.path).toBe('')
})
it('B05 个人库旧版不重计，回收保留，彻底移除释放，剩余 32 MB 时拒绝 33 MB', async () => {
  const { preflight, seeded } = await import('../../src/domain/documents')
  const { newItem } = await import('../../src/domain/knowledge')
  const k = seed().knowledge,
    lib = k.libraries.find((l) => l.personal)!
  const append = (id: string, bytes: number) => {
    const i = newItem(id, id, '0', '2026-12-15', '甲', 'file')
    i.versions = [{ ...seeded(i), bytes }]
    lib.items.push(i)
  }
  const used = () => kbView(k, 'a').libraries.find((l) => l.personal)!.usedMB
  for (let n = 0; n < 8; n++) append('original' + n, 32 * MB)
  expect(used()).toBe(256)
  for (const i of lib.items) i.versions!.push({ ...seeded(i), n: 2, bytes: 64 * MB })
  expect(used()).toBe(512)
  for (let n = 0; n < 5; n++) append('additional' + n, 96 * MB)
  expect(used()).toBe(992)
  expect(preflight('33.txt', 33 * MB, 33 * MB, (1024 - used()) * MB)).toContain('32 MB')
  lib.items.splice(8)
  for (const i of lib.items) i.state = '已删除'
  expect(used()).toBe(512)
  lib.items = []
  expect(used()).toBe(0)
})
