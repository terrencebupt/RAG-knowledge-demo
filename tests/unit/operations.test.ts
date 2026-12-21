import { it, expect } from 'vitest'
import { applyAgent } from '../../src/application/agents'
import { finishAnswers } from '../../src/application/agentAnswers'
import {
  operationView,
  processOperation,
  type OperationCommand,
} from '../../src/application/operations'
import { analysis } from '../../src/domain/analysis'
import {
  counts,
  metrics,
  matching,
  locationKey,
  daily,
  ranking,
  keywords,
  issues,
  days,
} from '../../src/domain/operations'
import { stamp } from '../../src/domain/model'
import { setup, ask, done, noStore } from './agentFixture'
const now = Date.parse(stamp)
const date = (d: number) => ({ from: '2026-12-' + d, to: '2026-12-' + d })
const sample = '统计样例'
const cmd: OperationCommand = {
  sample,
  app: 'G',
  turn: 'T2',
  answer: 'Q2',
  feedback: 'F2',
  revision: 1,
  action: '领取',
}
it('V34–38 独立每日口径、零分母、无反馈应用置后、关键词按回答去重', () => {
  const { m } = setup()
  const { rows } = operationView(m, 'a', sample)
  const query = (page: string, d: number) => matching(rows, page, date(d))
  const all = matching(rows, 'P09', {})
  expect(counts(all)).toMatchObject({ q: 4, f: 3, p: 1, n: 2, u: 1, satisfaction: '33.33%' })
  expect(counts(query('P09', 15))).toMatchObject({ q: 3, f: 2, satisfaction: '50%' })
  expect(query('P10', 14)).toHaveLength(0)
  expect(query('P10', 15)).toHaveLength(3)
  expect(daily(all, '2026-12-13', '2026-12-15').map((x) => [x.q, x.satisfaction])).toEqual([
    [0, '—'],
    [1, '0%'],
    [3, '50%'],
  ])
  const blank = rows.find((x) => x.answerId === 'Q4')!
  const cards = (r: typeof rows) => metrics(r, 'P09', now).map((x) => x[1])
  expect(cards([])).toEqual([0, 0, '—', '—', '—', '—', '—'])
  expect(cards([blank])).toEqual([1, 0, '—', '0%', '0%', '0%', '—'])
  expect(cards([rows[0]])).toEqual([1, 1, '100%', '100%', '0%', '100%', '—'])
  expect(ranking([...all, { ...blank, app: 'A' }]).map((x) => x.app)).toEqual(['G', 'H', 'A'])
  expect(issues(all, ['知识缺失', '缺失或不完整'])).toHaveLength(1)
  expect(keywords([{ ...blank, question: '归档归档' }])).toEqual([{ word: '归档', count: 1 }])
  expect(matching(rows, 'P11', date(14))).toHaveLength(1)
  expect(metrics(query('P11', 14), 'P11', now)[1][1]).toBe(0)
})
it('V46–48 版本、权限、失效人员、直接处理、改派、重开与样例隔离', () => {
  const { m, g } = setup()
  const stats = () => counts(matching(operationView(m, 'a', sample).rows, 'P09', {}))
  for (const target of ['a', 'b', 'c'] as const)
    expect(() => processOperation(m, 'a', { ...cmd, action: '改派', target })).toThrow(/重新选择/)
  m.sessions.editor.active = false
  expect(() => processOperation(m, 'a', { ...cmd, action: '改派', target: 'editor' })).toThrow(
    /重新选择/,
  )
  m.sessions.editor.active = true
  expect(() => processOperation(m, 'a', { ...cmd, answer: 'Q1' })).toThrow()
  expect(() =>
    processOperation(m, 'a', { ...cmd, action: '直接处理', note: '  ', reason: '资料范围' }),
  ).toThrow()
  processOperation(m, 'a', cmd)
  expect(stats()).toMatchObject({ u: 1, pending: 0 })
  expect(() => processOperation(m, 'a', cmd)).toThrow(/更新/)
  processOperation(m, 'a', { ...cmd, revision: 2, action: '改派', target: 'editor' })
  const complete = {
    ...cmd,
    revision: 3,
    action: '完成处理' as const,
    note: '已查',
    reason: '资料范围',
  }
  expect(() => processOperation(m, 'a', complete)).toThrow()
  processOperation(m, 'editor', complete)
  expect(stats()).toMatchObject({ u: 0, pending: 0 })
  const reopen = { ...cmd, revision: 4, action: '重开' as const, note: '补查' }
  expect(() => processOperation(m, 'editor', reopen)).toThrow()
  expect(() => processOperation(m, 'a', { ...reopen, note: '' })).toThrow()
  processOperation(m, 'a', reopen)
  expect(stats()).toMatchObject({ u: 1, pending: 1 })
  expect(g.turns).toHaveLength(0)
  expect(operationView(m, 'a').rows).toHaveLength(0)
  expect(operationView(m, 'a', '分页样例').rows[1].feedback!.revision).toBe(1)
})
it('V53–54 北京时间自然日边界、同名不同账号、撤销应用与原文权限', () => {
  const { m, g, l } = setup()
  const bound = operationView(m, 'a', '60 天边界').rows
  expect(days(now, 60)).toEqual({ from: '2026-10-17', to: '2026-12-15' })
  expect(matching(bound, 'P11', days(now, 60))).toHaveLength(6)
  const both = matching(bound, 'P11', { user: '同名用户' }).map((r) => ({ ...r, time: now }))
  expect(metrics(both, 'P11', now)[2][1]).toBe(2)
  expect(() => operationView(m, 'c', sample)).toThrow()
  expect(() => operationView(m, 'b', sample)).toThrow()
  l.grants.editor = 0
  const restricted = operationView(m, 'editor', sample)
  expect(restricted.rows[0].retrieval).toBe('来源不可访问')
  expect(JSON.stringify(restricted)).not.toMatch(/DEMO-001|出差样例甲|办公助手|费用凭证/)
  delete g.members.editor
  expect(operationView(m, 'editor', sample).rows).toHaveLength(0)
  expect(() => processOperation(m, 'editor', cmd)).toThrow()
})
const like = {
  op: 'rate' as const,
  id: 'G',
  turn: '1',
  positive: true,
  categories: [],
  note: '',
  revision: 0,
}
const negative = { ...like, positive: false, categories: ['知识缺失', '不准确'], revision: 1 }
it('E49、V58、J03 七步逐一核对问答、反馈、满意度、反馈率与 X 引用数', async () => {
  const { m, g, l } = setup()
  const results: unknown[][] = []
  function check() {
    const { rows } = operationView(m, 'a')
    const formal = matching(rows, 'P09', {})
    const d = counts(formal)
    results.push([
      rows.length,
      d.q,
      matching(rows, 'P10', {}).length,
      d.p,
      d.n,
      d.satisfaction,
      metrics(formal, 'P09', now)[5][1],
      analysis(m, l, 'a').metrics[0],
    ])
  }
  applyAgent(
    m,
    'a',
    {
      op: 'send',
      id: 'G',
      turn: 'd',
      thread: 'debug',
      question: '本次归档要交什么？',
      channel: '调试',
      debug: g.draft,
    },
    now,
  )
  await finishAnswers(m, noStore, now + 1000)
  check()
  for (const [turn, question] of [
    ['1', '本次归档要交什么？'],
    ['2', '火星分部的住宿上限是多少？'],
  ]) {
    applyAgent(
      m,
      'b',
      { op: 'send', id: 'G', turn, thread: 'same', question, channel: '站内' },
      now + 2000,
    )
    await finishAnswers(m, noStore, now + 3000)
    check()
  }
  for (const rate of [like, like, negative]) {
    applyAgent(m, 'b', rate, now + 4000)
    check()
  }
  const t = g.turns[1],
    answer = t.answer
  processOperation(
    m,
    'a',
    {
      ...cmd,
      sample: '',
      turn: '1',
      answer: t.answerId!,
      feedback: t.feedback!.id,
      revision: 2,
      action: '直接处理',
      reason: '资料范围',
      note: '已核对',
    },
    now + 5000,
  )
  check()
  expect(t.answer).toBe(answer)
  expect(t.feedback!.status).toBe('已处理')
  expect(results).toEqual([
    [1, 0, 0, 0, 0, '—', '—', 0],
    [2, 1, 0, 0, 0, '—', '0%', 1],
    [3, 2, 0, 0, 0, '—', '0%', 1],
    [3, 2, 1, 1, 0, '100%', '50%', 1],
    [3, 2, 1, 1, 0, '100%', '50%', 1],
    [3, 2, 1, 0, 1, '0%', '50%', 1],
    [3, 2, 1, 0, 1, '0%', '50%', 1],
  ])
})
it('E50、X07 两种调试只进 P11，排除停止、失败、库调试、任务与写作，区分未检索', async () => {
  const { m, g, l } = setup()
  for (const channel of ['调试', '预览'] as const) {
    applyAgent(
      m,
      'a',
      {
        op: 'send',
        id: 'G',
        turn: channel,
        thread: channel,
        channel,
        question: '本次归档要交什么？',
        debug: g.draft,
      },
      100,
    )
    await done(m)
  }
  ask(m)
  await done(m)
  ask(m, '2', '火星分部的住宿上限是多少？')
  await done(m)
  ask(m, '3')
  applyAgent(m, 'b', { op: 'stop', id: 'G', turn: '3', attempt: 1 })
  ask(m, '4')
  g.turns.at(-1)!.fault = '模型超时'
  await done(m)
  const rows = operationView(m, 'a').rows
  expect(rows).toHaveLength(4)
  expect(counts(matching(rows, 'P09', {}))).toMatchObject({ q: 2, f: 0 })
  expect(analysis(m, l, 'a').metrics[0]).toBe(1)
  expect(rows[3].retrieval).toBe('未命中')
  g.versions.push({ ...g.versions[0], config: { ...g.draft, rag: false } })
  ask(m, '5')
  await done(m)
  expect(operationView(m, 'a').rows.at(-1)!.retrieval).toBe('未检索')
  expect(JSON.stringify(rows)).not.toContain('prompt')
})
it('E51、X08 重名同题第二轮跨日改评，多切片只算一次引用，拒绝代评与过期处理', async () => {
  const { m, g, l } = setup()
  for (const turn of ['1', '2']) {
    applyAgent(
      m,
      'b',
      {
        op: 'send',
        id: 'G',
        turn,
        thread: 'same',
        question: '本次归档要交什么？',
        channel: '站内',
      },
      now - 86400000,
    )
    await finishAnswers(m, noStore, now)
  }
  const t = g.turns[1]
  t.sources.push({ ...t.sources[0], index: 8 })
  expect(analysis(m, l, 'a').metrics[0]).toBe(2)
  expect(() => applyAgent(m, 'a', { ...like, turn: '2' })).toThrow()
  applyAgent(m, 'b', { ...like, turn: '2' }, now)
  applyAgent(m, 'b', { ...negative, turn: '2' }, now + 86400000)
  const { rows } = operationView(m, 'a')
  expect(counts(matching(rows, 'P09', date(14)))).toMatchObject({ q: 2, f: 1, satisfaction: '0%' })
  const feedback = matching(rows, 'P10', date(15))
  expect(feedback).toHaveLength(1)
  expect(matching(rows, 'P10', date(16))).toHaveLength(0)
  expect(matching(rows, 'P11', { locate: locationKey(feedback[0]) })[0].round).toBe(2)
  expect(rows[0].feedback).toBeUndefined()
  const old = {
    ...cmd,
    sample: '',
    turn: '2',
    answer: t.answerId!,
    feedback: t.feedback!.id,
    revision: 2,
  }
  applyAgent(m, 'b', { ...like, revision: 2, turn: '2' }, now + 86401000)
  expect(() => processOperation(m, 'a', old)).toThrow()
  expect(issues(operationView(m, 'a').rows, [])).toEqual([])
  expect(t.feedback!.at).toBe(now)
})
