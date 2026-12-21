import { expect, it, vi, afterEach } from 'vitest'
import { agents, type Turn } from '../../src/domain/agents'
import { recentTurns } from '../../src/domain/agentContext'
import { itemPath } from '../../src/domain/knowledge'
import { seeded } from '../../src/domain/documents'
import {
  agentView,
  finishAttempt,
  failAnswer,
  pendingAnswers,
} from '../../src/application/agentAnswers'
import { applyAgent } from '../../src/application/agents'
import * as documents from '../../src/application/documents'
import { ask, read, setup, done, noStore } from './agentFixture'

const fact = '我只交了行程单，归档要交什么？'
const follow = '那缺哪一项？'
const miss = '火星分部的住宿上限是多少？'
const rate = {
  op: 'rate' as const,
  id: 'G',
  turn: '1',
  positive: true,
  revision: 0,
  note: '',
  categories: [] as string[],
}
const retry = { op: 'retry' as const, id: 'G', turn: '1', attempt: 1 }
afterEach(() => {
  vi.restoreAllMocks()
})

it('R1 异步读取拒绝，清除残留并隔离其他会话，原题重试固定版本且只接受一次', async () => {
  const { m, g } = setup()
  ask(m)
  ask(m)
  expect(() => ask(m, '1', '其他问题')).toThrow(/重复/)
  const t = g.turns[0]
  Object.assign(t, {
    answer: '残留',
    answerId: '残留',
    sources: [{}],
    context: [{}],
    candidates: [{}],
  })
  ask(m, '2', miss, 'b', 'two')
  vi.spyOn(documents, 'contentFor').mockRejectedValueOnce(Error('内部资料路径'))
  await done(m)
  expect(t).toMatchObject({
    state: '失败',
    attempt: 1,
    due: 0,
    version: 1,
    id: '1',
    user: 'b',
    channel: '站内',
    thread: 'one',
    question: '本次归档要交什么？',
    answer: '',
    sources: [],
    candidates: [],
    context: [],
  })
  expect(t.answerId).toBeUndefined()
  expect(JSON.stringify(t)).not.toContain('内部资料路径')
  expect(() => applyAgent(m, 'b', rate)).toThrow()
  expect(g.turns[1].answer).toContain('未找到依据')
  expect(g.turns[1].sources).toHaveLength(0)
  applyAgent(m, 'b', { ...rate, turn: '2' })
  expect(g.turns[1].feedback?.positive).toBe(true)
  g.draft.rag = false
  applyAgent(m, 'a', { op: 'publish', id: 'G', revision: 1 })
  applyAgent(m, 'b', retry, 100)
  expect(() => applyAgent(m, 'b', retry, 100)).toThrow()
  await done(m)
  const id = t.answerId
  expect(id).toBeTruthy()
  expect(t).toMatchObject({ state: '已完成', attempt: 2, version: 1, sources: [{ page: 12 }] })
  expect(await done(m)).toBe(false)
  expect(t.answerId).toBe(id)
  expect(g.turns).toHaveLength(2)
})

it('R1 读取期间停止、重试、复位或撤权，迟到结果和失败补写均不得覆盖', async () => {
  for (const op of ['stop', 'retry', 'reset', 'revoke']) {
    const { m, g, l } = setup()
    ask(m)
    const key = pendingAnswers(m)[0]
    const waiting = finishAttempt(m, noStore, key)
    if (op === 'stop') applyAgent(m, 'b', { ...retry, op: 'stop' })
    if (op === 'reset') m.epoch = crypto.randomUUID()
    if (op === 'revoke') l.grants.b = 0
    if (op === 'retry') {
      expect(failAnswer(m, key)).toBe(true)
      applyAgent(m, 'b', retry, 100)
    }
    await waiting
    expect(failAnswer(m, key)).toBe(false)
    expect(g.turns[0].answerId).toBeUndefined()
    expect(g.turns[0].state).toBe(['stop', 'revoke'].includes(op) ? '已停止' : '等待中')
    if (op === 'retry') {
      await done(m)
      expect(g.turns[0]).toMatchObject({ state: '已完成', attempt: 2 })
      expect(failAnswer(m, key)).toBe(false)
    }
  }
})

it('R1 SDK 停用再启、撤销成员再授权、身份会话变更均不复活旧尝试', async () => {
  for (const op of ['sdk', 'members', 'session']) {
    const { m, g } = setup()
    applyAgent(
      m,
      'b',
      { op: 'send', id: 'G', turn: '1', thread: 'a', channel: 'SDK', question: fact },
      100,
    )
    ask(m, '2', fact, 'b', 'two')
    if (op === 'session') m.sessions.b.revision++
    if (op === 'sdk')
      for (let i = 0; i < 2; i++) applyAgent(m, 'a', { op: 'sdk', id: 'G', revision: g.revision })
    if (op === 'members')
      for (const members of [{}, g.members])
        applyAgent(m, 'a', { op: 'members', id: 'G', members, open: false, revision: g.revision })
    await done(m)
    expect(g.turns.map((t) => t.state)).toEqual(['已停止', op === 'sdk' ? '已完成' : '已停止'])
  }
})

it('R1 规则、假设、否定、反问和更正不能自动成为事实', async () => {
  for (const q of [
    '只交行程单就够了吗？',
    '我只交了行程单吗？',
    '假如我只交了行程单，归档要交什么？',
    '如果我只交了行程单就够了吗？',
    '难道我只交了行程单？',
    '我没有只交行程单，归档要交什么？',
    '我只交了行程单？',
    '同事只交了行程单，归档要交什么？',
    '我只交了行程单，够吗？',
  ]) {
    const { m } = setup()
    ask(m, '1', q)
    await done(m)
    if (q.includes('就够了吗')) {
      expect(read(m).answer).toContain('不够')
      expect(read(m).sources[0].page).toBe(12)
    }
    ask(m, '2', follow)
    await done(m)
    expect(read(m).answer, q).toContain('补充你已经提交的材料')
    expect(read(m).sources).toEqual([])
  }
  const { m } = setup()
  ask(m, '1', fact)
  await done(m)
  ask(m, '2', '更正，我还没交行程单。')
  await done(m)
  ask(m, '3', follow)
  await done(m)
  expect(read(m).answer).toContain('补充')
})
it('R1 明确的第一人称完成陈述兼容换行、逗号和同义说法', async () => {
  for (const text of [
    fact,
    '我只交了行程单\n归档要交什么？',
    '本人已仅提交行程单。',
    '我只交了行程单归档要交什么？',
    '我目前只提交了一份行程单，本次归档需要哪些材料？',
  ]) {
    const { m } = setup()
    ask(m, '1', text)
    await done(m)
    expect(read(m).sources[0], text).toMatchObject({ item: 'X', v: 1, page: 12 })
    ask(m, '2', follow)
    await done(m)
    expect(read(m).answer).toBe('还缺费用凭证。')
  }
})
it('R1 0、1、2 轮边界，停止、失败跳过，正常未命中占位', async () => {
  for (const rounds of [0, 1, 2])
    for (const gap of ['无', '失败', '已停止', '未命中']) {
      const { m, g } = setup()
      g.versions[0].config.rounds = rounds
      ask(m, '1', fact)
      await done(m)
      if (gap !== '无') {
        ask(m, '2', miss)
        if (gap === '失败') failAnswer(m, pendingAnswers(m)[0])
        if (gap === '已停止') applyAgent(m, 'b', { ...retry, op: 'stop', turn: '2' })
        await done(m)
      }
      ask(m, '3', follow)
      await done(m)
      expect(read(m).answer).toContain(rounds > Number(gap === '未命中') ? '还缺费用凭证' : '补充')
    }
})
it('R1 同名会话跨身份、应用、渠道，调试参数快照与正式计数独立', async () => {
  const { m, g } = setup()
  ask(m, '1', fact)
  await done(m)
  const t = g.turns[0]
  for (const changes of [
    { user: 'a' },
    { channel: 'SDK' },
    { channel: '调试' },
    { channel: '预览' },
    { thread: 'two' },
  ]) {
    const current = { ...t, ...changes, id: 'now' } as Turn
    expect(recentTurns({ ...g, turns: [t, current] }, current, 5)).toEqual([])
  }
  applyAgent(
    m,
    'b',
    { op: 'send', id: 'H', channel: '站内', thread: 'one', turn: '1', question: follow },
    100,
  )
  const debug = structuredClone(g.draft)
  applyAgent(
    m,
    'a',
    { op: 'send', id: 'G', channel: '调试', thread: 'debug', turn: 'd', question: fact, debug },
    100,
  )
  debug.rag = false
  await done(m)
  expect(agents(m)[1].turns[0].answer).toContain('补充')
  expect(g.turns[1].debug?.rag).toBe(true)
  expect(g.turns[1].sources).toHaveLength(1)
  expect(agentView(m, 'b')[0].turns).toHaveLength(1)
  expect(agentView(m, 'a')[0].uses).toBe(1)
})
it('R1 失效、撤权、归档、解绑和旧版不能用于追问，允许追溯也不替换版本', async () => {
  for (const op of ['expire', 'archive', 'permission', 'unbind', 'version']) {
    const { m, g, x, l } = setup()
    ask(m, '1', fact)
    await done(m)
    if (op === 'expire') {
      x.versions = [{ ...seeded(x), end: '2020-01-01' }]
      x.published = 1
    }
    if (op === 'archive') l.state = '已归档'
    if (op === 'permission') l.grants.b = 1
    if (op === 'unbind') {
      g.draft.libraries = ['B']
      applyAgent(m, 'a', { op: 'publish', id: 'G', revision: 1 })
    }
    if (op === 'version') {
      l.grants.b = 4
      x.versions = [seeded(x), { ...seeded(x), n: 2 }]
      x.published = 2
      expect(read(m).sources[0].v).toBe(1)
    }
    ask(m, '2', follow)
    await done(m)
    expect(read(m).answer, op).toContain('补充')
    expect(read(m).sources).toEqual([])
  }
})
it('R1 撤权后编辑、发布、调试均无导航标题、路径或旧引文，持久稿保留', async () => {
  const { m, g, x, l } = setup()
  const target = itemPath(l.id, x)
  g.draft.links = [{ title: '导航机密', type: '授权文档', order: 0, at: '', target }]
  g.versions[0].config.links = structuredClone(g.draft.links)
  l.grants.editor = 4
  applyAgent(
    m,
    'editor',
    {
      op: 'send',
      id: 'G',
      turn: '1',
      thread: '1',
      question: fact,
      channel: '调试',
      debug: g.draft,
    },
    100,
  )
  await done(m)
  expect(agentView(m, 'editor')[0].display?.links).toHaveLength(1)
  l.grants.editor = 0
  const view = agentView(m, 'editor')[0]
  expect(view.display?.links).toEqual([])
  expect(view.turns[0].answer).toBe('来源版本暂不可访问')
  expect(JSON.stringify(view)).not.toContain(target)
  expect(JSON.stringify(view)).not.toContain('导航机密')
  expect(g.draft.links[0].target).toBe(target)
})
it('R1 负评分类换序幂等，并发领取、越权完成、重开与改评保留日志', async () => {
  const { m, g } = setup()
  g.members.editor = '管理者'
  ask(m)
  await done(m)
  const negative = { ...rate, positive: false, categories: ['知识缺失', '不准确'] }
  applyAgent(m, 'b', negative, 1200)
  const id = read(m).feedback!.id
  applyAgent(m, 'b', { ...negative, categories: ['不准确', '知识缺失'] })
  const cmd = { op: 'process' as const, id: 'G', turn: '1', revision: 1, note: '' }
  applyAgent(m, 'a', cmd)
  expect(() => applyAgent(m, 'editor', cmd)).toThrow()
  expect(() =>
    applyAgent(m, 'editor', {
      ...cmd,
      revision: 2,
      action: '完成处理',
      reason: '资料范围',
      note: '越权',
    }),
  ).toThrow()
  applyAgent(m, 'a', { ...cmd, revision: 2, action: '完成处理', reason: '资料范围', note: '核实' })
  applyAgent(m, 'editor', { ...cmd, revision: 3, action: '重开', note: '复查' })
  applyAgent(m, 'b', { ...rate, revision: 4 })
  applyAgent(m, 'b', { ...negative, revision: 5, note: '补充意见' })
  expect(read(m).feedback).toMatchObject({ id, at: 1200, revision: 6, status: '待处理' })
  expect(read(m).feedback!.log).toHaveLength(6)
  expect(read(m).feedback!.handler).toBeUndefined()
})

it('R1 单片上限下的冲突回答，移除冲突资料后也不能作为前提', async () => {
  const { m, g, l, x } = setup()
  g.versions[0].config.limit = 1
  l.items.push({ ...x, id: 'Y', name: '另一规则', body: '本次归档只需提交行程单。' })
  ask(m, '1', fact)
  await done(m)
  expect(read(m).answer).toContain('不一致')
  l.items.pop()
  ask(m, '2', follow)
  await done(m)
  expect(read(m).answer).toContain('补充')
})
