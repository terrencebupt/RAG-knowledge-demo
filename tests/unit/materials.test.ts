import { it, expect } from 'vitest'
import { ask, done, read, setup, noStore } from './agentFixture'
import { applyAgent } from '../../src/application/agents'
import { pendingAnswers, failAnswer, finishAttempt } from '../../src/application/agentAnswers'
import { seeded } from '../../src/domain/documents'

const first = '我只交了行程单，归档要交什么？'
const follow = '那缺哪一项？'
async function scenario() {
  const x = setup()
  ask(x.m, '1', first)
  await done(x.m)
  expect(read(x.m).sources[0]).toMatchObject({ item: 'X', v: 1, page: 12 })
  return x
}
for (const correction of [
  '更正，我还没交行程单。',
  '更正，我已经提交了行程单和费用凭证。',
  '更正，我已经提交了费用凭证和行程单。',
  '更正，我已撤回行程单。',
  '我已经补交了费用凭证。',
  '更正，我交的是费用凭证，不是行程单。',
])
  it('材料更新后不得沿用旧缺项：' + correction, async () => {
    const { m } = await scenario()
    ask(m, '2', correction)
    await done(m)
    ask(m, '3', follow)
    await done(m)
    expect(read(m).state).toBe('已完成')
    expect(read(m).answer).not.toBe('')
    expect(read(m).answer).not.toContain('还缺费用凭证')
  })
it('在两轮窗口中经过正常未命中后仍可使用最早一轮，下一轮严格淘汰', async () => {
  const { m, g } = await scenario()
  g.versions[0].config.rounds = 2
  ask(m, '2', '火星分部的住宿上限是多少？')
  await done(m)
  ask(m, '3', follow)
  await done(m)
  expect(read(m).answer).toContain('还缺费用凭证')
  ask(m, '4', follow)
  await done(m)
  expect(read(m).answer).toContain('补充')
})
it('阅读降为仅问答，重新提问仅返回摘要，旧明文和定位不可见', async () => {
  const { m, l } = await scenario()
  l.grants.b = 1
  expect(read(m).sources).toHaveLength(0)
  expect(read(m).answer).toContain('不可访问')
  ask(m, '2', follow)
  await done(m)
  expect(read(m).sources).toHaveLength(0)
  expect(read(m).answer).not.toContain('还缺费用凭证')
  ask(m, '3', first)
  await done(m)
  expect(read(m).answer).toContain('两类证明')
  expect(read(m).sources).toHaveLength(0)
})
it('过期旧版本即便恢复更高权限也不能作为追问依据', async () => {
  const { m, x, l } = await scenario()
  x.versions = [
    { ...seeded(x), end: '2020-01-01' },
    { ...seeded(x), n: 2 },
  ]
  x.published = 2
  l.grants.b = 5
  expect(read(m).sources).toHaveLength(0)
  ask(m, '2', follow)
  await done(m)
  expect(read(m).answer).toContain('补充')
  expect(read(m).sources).toHaveLength(0)
})
it('旧会话等待任务在退出且重新进入后不能继续落结果', async () => {
  const { m, g } = setup()
  ask(m)
  const key = pendingAnswers(m)[0]
  m.sessions.b.revision += 2
  await finishAttempt(m, noStore, key)
  expect(g.turns[0].state).toBe('已停止')
  expect(g.turns[0].answerId).toBeUndefined()
  expect(failAnswer(m, key)).toBe(false)
})
it('补写失败到达前原轮已完成，不能覆盖结果和反馈', async () => {
  const { m, g } = setup()
  ask(m)
  const key = pendingAnswers(m)[0]
  await done(m)
  applyAgent(m, 'b', {
    id: 'G',
    op: 'rate',
    turn: '1',
    revision: 0,
    positive: true,
    categories: [],
    note: '',
  })
  const before = structuredClone(g.turns[0])
  expect(failAnswer(m, key)).toBe(false)
  expect(g.turns[0]).toEqual(before)
})
it('前一次回答停止后迟到回写不污染同会话新一轮', async () => {
  const { m, g } = setup()
  ask(m, '1', first)
  const key = pendingAnswers(m)[0]
  applyAgent(m, 'b', { id: 'G', op: 'stop', turn: '1', attempt: 1 })
  ask(m, '2', follow)
  await done(m)
  expect(await finishAttempt(m, noStore, key)).toBe(false)
  expect(g.turns.map((t) => t.state)).toEqual(['已停止', '已完成'])
  expect(read(m).answer).toContain('补充')
})

it('清单顺序、补交与重复项等价，撤销或否定后不沿用旧清单', async () => {
  for (const text of [
    '我已补交费用凭证。',
    '更正，我已交行程单、费用凭证、行程单。',
    '我已经提交了费用凭证及\n 行程单。',
    '我已提交行程单和费用凭证',
  ]) {
    const { m } = await scenario()
    ask(m, '2', text)
    await done(m)
    ask(m, '3', follow)
    await done(m)
    expect(read(m).answer).toContain('两项都已提交')
    expect(read(m).sources[0]).toMatchObject({ item: 'X', page: 12 })
    ask(m, '4', '我已撤回费用凭证')
    await done(m)
    ask(m, '5', follow)
    await done(m)
    expect(read(m).answer).toContain('补充')
  }
})

it('DEV12-R1 先更正后追问，当轮及下一轮按最新明确清单回答', async () => {
  for (const list of ['行程单和费用凭证', '费用凭证和行程单']) {
    for (const separator of ['。', '，', '\n']) {
      const { m } = await scenario()
      ask(m, '2', '更正，我已经提交了' + list + separator + follow)
      await done(m)
      expect(read(m).answer).toContain('两项都已提交')
      expect(read(m).sources[0]).toMatchObject({ item: 'X', v: 1, page: 12 })
      ask(m, '3', follow)
      await done(m)
      expect(read(m).answer).toContain('两项都已提交')
    }
  }
})
it('DEV12-R1 同轮补交要有有效前提，撤回、假设或撤权不得肯定已交', async () => {
  const { m, l } = await scenario()
  ask(m, '2', '我已补交费用凭证。那缺什么？')
  await done(m)
  expect(read(m).answer).toContain('两项都已提交')
  ask(m, '3', '更正，我已撤回行程单。那缺什么？')
  await done(m)
  expect(read(m).answer).toContain('请先补充')
  ask(m, '4', '假如我已经提交了费用凭证和行程单。那缺哪一项？')
  await done(m)
  ask(m, '5', follow)
  await done(m)
  expect(read(m).answer).toContain('请先补充')
  l.grants.b = 0
  ask(m, '6', '更正，我已经提交了费用凭证和行程单。那缺哪一项？')
  await done(m)
  expect(read(m).answer).not.toContain('已提交')
  expect(read(m).sources).toEqual([])
})
it('DEV12-R1 当前清单可单独判断，零轮窗口不继承；另问新问题也不恢复旧前提', async () => {
  const { m, g } = await scenario()
  ask(m, '2', '更正，我已经提交了行程单和费用凭证。可以归档了吗？')
  await done(m)
  ask(m, '3', follow)
  await done(m)
  expect(read(m).answer).toContain('两项都已提交')
  g.versions[0].config.rounds = 0
  ask(m, '4', '我只交了费用凭证。那缺哪一项？')
  await done(m)
  expect(read(m).answer).toContain('还缺行程单')
  ask(m, '5', follow)
  await done(m)
  expect(read(m).answer).toContain('请先补充')
})
