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
it('B24 任务只计正式完成对象，调试、预览、失败、格式修订不增加次数，SDK 独立', async () => {
  const { m, a, input, target, submit, run } = fixture()
  const view = () => agentView(m, 'b').find((x) => x.id === 'T')!
  a.sdk = true
  await submit(true)
  run()
  expect(view().uses).toBe(0)
  const t = a.tasks![0]
  await applyWork(m, noStore, 'b', { ...target, revision: t.revision, op: 'retryTask' })
  run()
  await applyWork(m, noStore, 'b', {
    ...target,
    revision: t.revision,
    op: 'formatTask',
    format: '分项清单',
  })
  expect(view().uses).toBe(1)
  for (const channel of ['调试', '预览', 'SDK'] as const) {
    const cmd = {
      ...target,
      op: 'submitTask' as const,
      channel,
      object: channel,
      input,
      fault: false,
      version: channel === '调试' ? a.revision : 1,
    }
    if (channel !== 'SDK') await expect(applyWork(m, noStore, 'b', cmd)).rejects.toThrow()
    await applyWork(m, noStore, 'a', cmd)
    run()
    expect(view().uses).toBe(channel === 'SDK' ? 2 : 1)
  }
  expect(view().tasks).toHaveLength(1)
  expect(view().turns).toEqual([])
  expect(agents(m).flatMap((a) => a.turns)).toEqual([])
})
it('E38 并列材料中的否定或假设不产生已经提供的判断，明确补交与重复材料按项核对', async () => {
  const { a, submit } = fixture()
  await submit()
  const source = a.tasks![0].source!
  for (const list of ['未交行程单和费用凭证', '如果交了费用凭证及行程单', '撤回行程单、费用凭证']) {
    expect(checks(source, list).every((x) => x.status.includes('核实'))).toBe(true)
  }
  expect(checks(source, '我已经补交了费用凭证和行程单、行程单').map((x) => x.status)).toEqual([
    '已提供',
    '已提供',
  ])
})
it('E37 应用重新发布后，待补资料沿用接单版本，新增任务使用新范围', async () => {
  const { m, a, input, submit, run } = fixture()
  const saved = input.sourceKey
  input.sourceKey = ''
  await submit()
  a.draft.libraries = ['B']
  applyAgent(m, 'a', { op: 'publish', id: 'T', revision: a.revision })
  const view = agentView(m, 'b').find((x) => x.id === 'T')!
  expect(view.options.some((o) => o.key === saved)).toBe(false)
  expect(view.tasks[0].options?.some((o) => o.key === saved)).toBe(true)
  input.sourceKey = saved
  await submit()
  run()
  expect(a.tasks![0].results[0].source.library).toBe('A')
})
it('E37 失权来源阻断更新发布，旧版及待修改草稿保留，修正后相同配置不重复发版', () => {
  const { m, a } = fixture()
  const original = structuredClone(a.versions[0])
  a.draft.libraries.push('unavailable')
  const publish = () => applyAgent(m, 'a', { op: 'publish', id: 'T', revision: a.revision })
  expect(publish).toThrow(/失效来源/)
  expect(a.draft.libraries).toContain('unavailable')
  expect(a.versions).toEqual([original])
  a.draft.libraries = ['A']
  expect(publish()).toContain('一致')
  expect(a.versions).toEqual([original])
})

it('DEV12-R1 后置撤回、作废、单项更正与正常清单按项核实', async () => {
  const { a, submit } = fixture()
  await submit()
  const source = a.tasks![0].source!
  const statuses = (text: string) => checks(source, text).map((x) => x.status)
  const verify = '表述不明确，需核实'
  for (const list of [
    '行程单、费用凭证，均已撤回。',
    '费用凭证、行程单，均已撤回。',
    '行程单，费用凭证，全部作废',
    '行程单\n费用凭证\n以上两项均未提交',
  ]) {
    expect(statuses(list), list).toEqual([verify, verify])
  }
  for (const list of [
    '行程单、费用凭证，后者已撤回',
    '行程单、费用凭证，费用凭证已撤回',
    '费用凭证、行程单，前者作废',
  ]) {
    expect(statuses(list), list).toEqual(['已提供', verify])
  }
  expect(statuses('行程单、费用凭证')).toEqual(['已提供', '已提供'])
})
