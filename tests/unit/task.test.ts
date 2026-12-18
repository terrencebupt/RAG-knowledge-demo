import { it, expect } from 'vitest'
import { agents } from '../../src/domain/agents'
import { taskError, checks } from '../../src/domain/agentTasks'
import { applyAgent } from '../../src/application/agents'
import { agentView } from '../../src/application/agentAnswers'
import { applyWork, pendingWork, settleWork } from '../../src/application/agentWork'
import { setup, noStore } from './agentFixture'
function fixture() {
  const { m, l } = setup()
  const a = agents(m)[2]
  Object.assign(a.draft, { description: '核对', libraries: ['A'] })
  a.members.b = '使用者'
  applyAgent(m, 'a', { id: 'T', op: 'publish', revision: 1 })
  const target = { id: 'T', object: 't1', version: 1, revision: 0, channel: '站内' as const }
  const input = {
    goal: '检查',
    list: '行程单',
    format: '检查表',
    request: '',
    sourceKey: JSON.stringify(['A', 'X', 1]),
  }
  const submit = (fault = false) =>
    applyWork(
      m,
      noStore,
      'b',
      { ...target, revision: a.tasks?.[0].revision ?? 0, op: 'submitTask', input, fault },
      10,
    )
  function run() {
    for (let i = 0; i < 12; i++) {
      const key = pendingWork(m)[0]
      if (!key) return
      expect(settleWork(m, key, false, key.due)).toBe(true)
    }
    throw Error('未按时完成')
  }
  return { m, a, l, input, target, submit, run }
}
it('E37 旧草稿补齐专属配置，保留原名称；无步骤、缺输出、悬空与后置依赖拒绝', () => {
  const { m, a } = fixture()
  delete a.draft.task
  a.draft.name = '保留'
  const c = agents(m)[2].draft.task!
  expect(a.draft.name).toBe('保留')
  expect(taskError({ ...c, steps: [] })).toContain('步骤')
  c.steps[0].output = ''
  expect(taskError(c)).toContain('输出')
  c.steps[0].output = '制度'
  for (const id of ['missing', '3']) {
    c.steps[0].dependency = id
    expect(taskError(c)).toContain('依赖')
  }
})
it('E38 原题重试、清单变更和迟到回写只影响相关步骤，任务不产生正式问答', async () => {
  const { m, a, input, submit, run, target } = fixture()
  await submit(true)
  const t = a.tasks![0]
  run()
  expect(t.state).toBe('失败')
  const first = structuredClone(t.steps[0])
  const retry = { ...target, op: 'retryTask' as const, revision: t.revision }
  await applyWork(m, noStore, 'b', retry)
  await expect(applyWork(m, noStore, 'b', retry)).rejects.toThrow()
  const old = pendingWork(m)[0]
  input.list = '费用凭证和行程单'
  await submit()
  expect(settleWork(m, old, false, old.due)).toBe(false)
  run()
  expect(t.steps[0]).toEqual(first)
  expect(t.results[0].checks.map((x) => x.status)).toEqual(['已提供', '已提供'])
  expect(checks(t.source!, '行程单、费用凭证、撤回费用凭证')[1].status).toContain('核实')
  expect(a.turns).toEqual([])
  expect(agentView(m, 'a').find((x) => x.id === 'T')!.tasks).toEqual([])
})
it('E39 输入、应用版本分别冻结，停止和撤权不落结果，任务按代次隔离', async () => {
  const { m, a, l, submit } = fixture()
  await submit()
  const key = pendingWork(m)[0]
  a.draft.task!.target = '新版'
  applyAgent(m, 'a', { op: 'publish', id: 'T', revision: a.revision })
  expect(a.tasks![0].config.target).not.toBe('新版')
  expect(settleWork({ ...m, epoch: 'other' }, key, false, key.due)).toBe(false)
  l.grants.b = 0
  expect(settleWork(m, key, false, key.due)).toBe(true)
  expect(a.tasks![0].state).toBe('已取消')
  expect(agentView(m, 'b').find((x) => x.id === 'T')!.tasks).toEqual([])
})
