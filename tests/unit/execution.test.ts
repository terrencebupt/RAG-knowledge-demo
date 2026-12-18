import { expect, it, vi } from 'vitest'
import { seed } from '../../src/domain/model'
import { seedStudio, project, basic, type Job } from '../../src/domain/pipeline'
import {
  claim,
  execution,
  filtered,
  stamp,
  wakeAt,
  failStep,
  currentStep,
} from '../../src/domain/execution'
import { abilities, allows, memberError } from '../../src/domain/flowAccess'
import { control, settle, take } from '../../src/application/execution'
import { applyFlow } from '../../src/application/pipelines'
const now = Date.parse('2026-12-15T10:00+08:00')
const noStore = () => {
  throw Error('不应写入目标库')
}
function state() {
  const studio = seedStudio(now)
  const job: Job = {
    id: 'R1',
    flow: 'P',
    n: 3,
    state: '等待中',
    at: stamp(now),
    exec: execution(basic(), 'a', 'R1', '正常', now),
  }
  studio.jobs.unshift(job)
  return { m: { ...seed(), studio }, job, x: job.exec! }
}
it('租约过期后新标签才可接管，旧结果失效', async () => {
  const { m, job, x } = state()
  expect(claim(m.studio, 'A', now)).toBeUndefined()
  const lease = claim(m.studio, 'A', wakeAt(job))!
  expect(claim(m.studio, 'B', lease.until - 1)).toBeUndefined()
  const renewed = claim(m.studio, 'B', lease.until)!
  expect(await settle(m, noStore, lease, lease.until, [])).toBe(false)
  expect(job.state).toBe('等待中')
  expect(await settle(m, noStore, renewed, lease.until + 2, [])).toBe(true)
  expect(x.started).toBe(lease.until + 2)
  expect(await settle(m, noStore, renewed, lease.until + 3, [])).toBe(false)
})
it('两次重试复用唯一后续运行，迟到结果不改写初次失败，保留 p3', async () => {
  const { m, job, x } = state()
  const lease = claim(m.studio, 'A', wakeAt(job))!
  failStep(job, '超时', now + 1200)
  m.studio.flows[0].history.push({ n: 4, actor: 'a', graph: basic(), at: stamp() })
  for (let i = 0; i < 2; i++) await control(m, noStore, 'a', { op: 'retry', job: job.id })
  expect(m.studio.jobs.filter((j) => j.exec?.retryOf === job.id)).toHaveLength(1)
  expect(m.studio.jobs[0]).toMatchObject({ id: x.retryId, n: 3, state: '等待中' })
  expect(await settle(m, noStore, lease, now + 1500, [])).toBe(false)
  expect(job.state).toBe('运行失败')
})
it('写入前撤销发起人的执行权，旧工作结果无法提交', async () => {
  const { m, x, job } = state()
  job.state = '运行中'
  x.units[0].cursor = 3
  const work = take(m, 'A', wakeAt(job))!
  m.studio.flows[0].members = { a: ['view', 'manage'] }
  await expect(settle(m, noStore, work.lease, now + 1300, [])).rejects.toThrow('执行权限')
  expect(job.receipts).toBeUndefined()
})
it('计算结束到提交前丢失目标写入权，阻止交付', async () => {
  const { m, x, job } = state()
  job.state = '运行中'
  x.units[0].cursor = 3
  const work = take(m, 'A', wakeAt(job))!
  const lib = m.knowledge.libraries.find((v) => v.id === 'A')!
  lib.owner = 'editor'
  lib.grants.a = 2
  await expect(settle(m, noStore, work.lease, now + 1300, [])).rejects.toThrow('目标库已不可写')
  expect(job.receipts).toBeUndefined()
})
it('取消请求优先于正在计算的节点结果', async () => {
  const { m, x, job } = state()
  job.state = '运行中'
  const lease = claim(m.studio, 'A', wakeAt(job))!
  await control(m, noStore, 'a', { op: 'cancel', job: job.id })
  expect(job.state).toBe('运行中')
  await settle(m, noStore, lease, now + 1600, [])
  expect(job.state).toBe('已取消')
  expect(currentStep(x).state).toBe('已取消')
  expect(wakeAt(job)).toBe(Infinity)
})
it('回执待核期间没有自动唤醒、重试或取消', async () => {
  const { m, x, job } = state()
  job.state = '运行中'
  delete x.due
  x.pending = { delivery: 'secret', since: now, checks: 0 }
  expect(wakeAt(job)).toBe(Infinity)
  for (const op of ['retry', 'cancel'] as const)
    await expect(control(m, noStore, 'a', { op, job: job.id })).rejects.toThrow()
  expect(await control(m, noStore, 'a', { op: 'verify', job: job.id })).toContain('仍未知')
})
it('成员变更版本冲突、个人管理者保护与日志目标过滤', async () => {
  const { m, x, job } = state(),
    flow = m.studio.flows[0]
  expect(memberError({ team: ['manage'] })).toContain('管理者')
  expect(project(m.studio, 'b').jobs).toHaveLength(0)
  const op = {
    op: 'members' as const,
    id: 'P',
    revision: 0,
    members: { a: abilities, team: ['logs' as const] },
  }
  await applyFlow(m, noStore, 'a', op)
  await expect(applyFlow(m, noStore, 'a', op)).rejects.toThrow('已更新')
  expect(allows(flow, 'b', 'logs')).toBe(true)
  expect(allows(flow, 'b', 'run')).toBe(false)
  await expect(control(m, noStore, 'b', { op: 'cancel', job: job.id })).rejects.toThrow(
    '无执行权限',
  )
  x.source = { library: 'PRIVATE', folder: '0', item: 'secret', version: 1 }
  job.receipts = [{ ...x.source, count: 3, at: stamp() }]
  x.pending = { delivery: 'secret', since: now, checks: 0 }
  expect(JSON.stringify(project(m.studio, 'b', []).jobs)).not.toContain('secret')
  expect(project(m.studio, 'c').jobs).toHaveLength(0)
})
it('北京时间筛选按历史名称计算，草稿改名不影响旧记录', () => {
  const studio = seedStudio(now)
  studio.flows[0].draft.name = '新稿'
  const rows = filtered(studio, {
    from: '2026-12-14',
    to: '2026-12-14',
    state: '全部结果',
    flow: '',
    term: ' 资料入库 ',
  })
  expect(rows.map((v) => v.id)).toEqual(['J4', 'J3', 'J2'])
})
it('L32–33 同秒手动接收按实际毫秒倒序，同毫秒继续按标识排序', async () => {
  const { m } = state()
  const clock = vi.spyOn(Date, 'now')
  try {
    for (const [id, offset] of [
      ['Z', 100],
      ['A', 600],
      ['B', 600],
    ] as const) {
      clock.mockReturnValue(now + offset)
      await applyFlow(m, noStore, 'a', {
        op: 'receive',
        id: 'P',
        revision: m.studio.flows[0].revision,
        token: id,
        manual: true,
      })
      m.studio.jobs[0].id = id
    }
    const rows = filtered(project(m.studio, 'a'), {
      from: '',
      to: '',
      flow: 'P',
      term: '',
      state: '',
    })
    expect(rows.filter((j) => ['A', 'B', 'Z'].includes(j.id)).map((j) => j.id)).toEqual([
      'B',
      'A',
      'Z',
    ])
  } finally {
    clock.mockRestore()
  }
})
