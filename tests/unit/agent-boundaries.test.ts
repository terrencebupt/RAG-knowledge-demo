// DEV11 独立复核，前后两例涉及对 PRD 的解释，中间一例模拟底层读取抛错。
// 位于 tmp/dev11-independent-review 或 tests/unit 时均可按文件名显式运行。
import { it, expect } from 'vitest'
import { seeded } from '../../src/domain/documents'
import { finishAnswers } from '../../src/application/agentAnswers'
import { ask, read, setup, done } from './agentFixture'
it('假设性提问后不应推断已提交', async () => {
  const { m } = setup()
  ask(m, '1', '只交行程单就够了吗？')
  await done(m)
  ask(m, '2', '那缺哪一项？')
  await done(m)
  expect(read(m).answer).toContain('补充')
})
it('检索异常应隔离为一轮失败，允许重试', async () => {
  const { m, x } = setup()
  x.versions = [seeded(x)]
  x.versions[0].attempts = [{ id: 'mock', actor: 'a', at: '2026-12-18' }]
  x.published = 1
  ask(m)
  const broken = () => {
    throw Error('模拟资料读取失败')
  }
  await finishAnswers(m, broken, 1100)
  expect(read(m).state).toBe('失败')
})
it('轮次为 1 时，已完成的无命中回答应占用最近一轮', async () => {
  const { m, g } = setup()
  g.versions[0].config.rounds = 1
  ask(m, '1', '我只交了行程单，归档要交什么？')
  await done(m)
  ask(m, '2', '火星分部的住宿上限是多少？')
  await done(m)
  ask(m, '3', '那缺哪一项？')
  await done(m)
  expect(read(m).answer).toContain('补充')
})
