import { describe, it, expect } from 'vitest'
import {
  agents,
  bound,
  defaults,
  expand,
  validateConfig,
  access,
  copy,
} from '../../src/domain/agents'
import { seed, type Meta, type Role } from '../../src/domain/model'
import { seeded } from '../../src/domain/documents'
import { applyAgent } from '../../src/application/agents'
import { agentView, finishAnswers } from '../../src/application/agentAnswers'
const noStore = () => {
  throw Error('seed does not read IndexedDB')
}
function setup() {
  const m = seed(),
    g = agents(m)[0],
    l = m.knowledge.libraries[0],
    x = l.items.find((i) => i.id === 'X')!
  return { m, g, l, x }
}
const ask = (
  m: Meta,
  turn = '1',
  question = '本次归档要交什么？',
  user: Role = 'b',
  thread = 'one',
) => applyAgent(m, user, { op: 'send', channel: '站内', turn, question, id: 'G', thread }, 100)
const done = (m: Meta) => finishAnswers(m, noStore, 1100)
const read = (m: Meta, r: Role = 'b') =>
  agentView(m, r)
    .find((a) => a.id === 'G')!
    .turns.at(-1)!
describe('DEV11 智能体', () => {
  it('E01 甲的两个范围分离，创建命令可重放', () => {
    const { m } = setup()
    expect(
      agentView(m, 'a')
        .filter((a) => a.display)
        .map((a) => a.id),
    ).toEqual(['G', 'H'])
    for (let i = 0; i < 2; i++) applyAgent(m, 'a', { op: 'create', id: 'new', kind: '写作' })
    expect(agentView(m, 'a').filter((a) => a.owner === 'a')).toHaveLength(4)
    expect(agentView(m, 'guest')).toEqual([])
  })
  it('E07–08 可见字数边界、标签去重与正式版隔离', () => {
    const { m, g } = setup()
    const config = {
      ...g.draft,
      name: '👋🏻'.repeat(100),
      description: '好'.repeat(200),
      tags: [' 财务', '财务'],
    }
    applyAgent(m, 'a', { op: 'save', id: 'G', revision: 1, page: '基础配置', config })
    expect(g.draft.tags).toEqual(['财务'])
    expect(g.versions[0].config.name).toBe('差旅助手')
    expect(validateConfig({ ...config, name: config.name + '字' }, '基础配置')).toContain('名称')
    expect(
      validateConfig({ ...config, description: config.description + '字' }, '基础配置'),
    ).toContain('描述')
  })
  it('E10–12 空间去重、归档后阻止发布和检索', async () => {
    const { m, g, l } = setup()
    expect(bound({ ...g.draft, space: true })).toEqual(['A', 'B'])
    l.state = '已归档'
    expect(() => applyAgent(m, 'a', { id: 'G', op: 'publish', revision: 1 })).toThrow(/有效来源/)
    ask(m)
    await done(m)
    expect(read(m).sources).toEqual([])
  })
  it('E12 未生效、未发布、等待准入和过期稿均无回答依据', async () => {
    for (const change of [
      { start: '2099-01-01' },
      { publishedAt: undefined },
      { stage: '等待准入' as const },
      { end: '2020-01-01' },
    ]) {
      const { m, x } = setup()
      x.versions = [{ ...seeded(x), ...change }]
      x.published = 1
      ask(m)
      await done(m)
      expect(read(m).answer).toContain('未找到依据')
    }
  })
  it('E13–17 检索边界、模型与变量校验', () => {
    const c = defaults()
    for (const changes of [
      { model: '失效' },
      { weight: 2 },
      { near: -1 },
      { limit: 21 },
      { diversity: 101 },
      { rerank: true },
      { prompt: '{{用户问题}}' },
      { prompt: c.prompt + '{{未知}}' },
      { prompt: c.prompt + '{{' },
      { kms: 'abc' },
    ])
      expect(validateConfig({ ...c, ...changes }, '参数配置')).toBeTruthy()
    expect(
      validateConfig(
        { ...c, rounds: 0, creativity: 0, diversity: 100, qms: '1', kms: '0' },
        '参数配置',
      ),
    ).toBe('')
    expect(
      expand(
        '{{昨天}} {{当前时间}} {{明天}} {{用户问题}}',
        '{{昨天}}',
        '',
        Date.parse('2026-12-14T16:05Z'),
      ),
    ).toBe('2026-12-14 2026-12-15 00:05 2026-12-16 {{昨天}}')
  })
  it('E18–21 恢复 Prompt 新增历史，主题和导航单页校验', () => {
    const { m, g } = setup()
    const old = g.draft.prompt
    for (const prompt of ['示例' + old, old])
      applyAgent(m, 'a', {
        op: 'save',
        id: 'G',
        page: '参数配置',
        config: { ...g.draft, prompt },
        revision: g.revision,
      })
    expect(g.prompts.map((x) => x.text)).toEqual([old, '示例' + old, old])
    expect(validateConfig({ ...g.draft, color: 'invalid' }, '界面配置')).toContain('颜色')
    expect(validateConfig({ ...g.draft, title: 'a'.repeat(21) }, '界面配置')).toContain('标题')
    expect(
      validateConfig(
        { ...g.draft, links: [{ title: '', type: '预设问题', order: 0, target: '', at: '' }] },
        '导航配置',
      ),
    ).toContain('导航')
  })
  it('E23 调试快照、邻片去重、上下文上限与关闭检索', async () => {
    const { m, g } = setup()
    for (const rag of [true, false]) {
      applyAgent(
        m,
        'a',
        {
          op: 'send',
          id: 'G',
          turn: String(rag),
          thread: 't',
          channel: '调试',
          debug: { ...copy(g.draft), rag, near: 3, limit: 2 },
          question: '本次归档要交什么？',
        },
        100,
      )
      await done(m)
      const t = read(m, 'a')
      expect(t.candidates).toHaveLength(rag ? 4 : 0)
      expect(t.context).toHaveLength(rag ? 2 : 0)
      expect(t.sources).toHaveLength(rag ? 1 : 0)
      expect(() =>
        applyAgent(m, 'a', {
          op: 'rate',
          turn: t.id,
          id: 'G',
          revision: 0,
          positive: true,
          note: '',
          categories: [],
        }),
      ).toThrow()
    }
  })
  it('E25–27 团队与直接角色取最高权限，企业公开不授予外部账号', () => {
    const { m, g } = setup()
    g.open = true
    g.members.team = '管理者'
    expect(access(g, 'b')).toBe(3)
    expect(access(g, 'outside')).toBe(0)
    expect(access(g, 'guest')).toBe(1)
    expect(access(g, 'c')).toBe(0)
    expect(() => applyAgent(m, 'editor', { op: 'publish', id: 'G', revision: 1 })).toThrow()
    expect(() =>
      applyAgent(m, 'b', { op: 'members', id: 'G', members: {}, open: false, revision: 1 }),
    ).toThrow()
  })
  it('E28–30 在途按 a1，后续按 a2，相同发布不新增', async () => {
    const { m, g } = setup()
    ask(m)
    g.draft.rag = false
    for (let i = 0; i < 2; i++) applyAgent(m, 'a', { op: 'publish', id: 'G', revision: g.revision })
    expect(g.versions).toHaveLength(2)
    await done(m)
    expect(read(m).sources[0].page).toBe(12)
    ask(m, '2')
    await done(m)
    expect(read(m).version).toBe(2)
    expect(read(m).sources).toEqual([])
  })
  it('E31–32 新会话和零轮次不继承材料', async () => {
    const { m, g } = setup()
    ask(m, '1', '我只交了行程单，归档要交什么？')
    await done(m)
    ask(m, '2', '那缺哪一项？', 'b', 'two')
    await done(m)
    expect(read(m).answer).toContain('补充')
    g.draft.rounds = 0
    applyAgent(m, 'a', { op: 'publish', id: 'G', revision: 1 })
    ask(m, '3', '那缺哪一项？')
    await done(m)
    expect(read(m).answer).toContain('补充')
  })
  it('E33 停止后迟到结果无效，同一会话一次只接收一问', async () => {
    const { m } = setup()
    ask(m)
    expect(() => ask(m, '2')).toThrow()
    applyAgent(m, 'b', { op: 'stop', turn: '1', id: 'G', attempt: 1 })
    expect(await done(m)).toBe(false)
    expect(read(m).answerId).toBeUndefined()
  })
  it('E34–35 QA 定位、同义提问和冲突规则', async () => {
    const { m, l, x } = setup()
    ask(m, '1', '如何申请出差？')
    await done(m)
    expect(read(m).sources[0].path).toContain('/Q/qa?v=1')
    ask(m, '2', '这次需要提交哪些归档材料？')
    await done(m)
    expect(read(m).sources[0].page).toBe(12)
    l.items.push({ ...x, id: 'Y', name: '新规则', body: '本次归档只需提交行程单。' })
    ask(m, '3')
    await done(m)
    expect(read(m).answer).toContain('不一致')
  })
  it('E36 仅问答只见摘要，撤权后遮蔽旧回答和片段', async () => {
    const { m, l } = setup()
    ask(m)
    await done(m)
    ask(m, '2', '本次归档要交什么？', 'qa', 'qa')
    await done(m)
    expect(read(m, 'qa').sources).toEqual([])
    expect(JSON.stringify(read(m, 'qa'))).not.toContain('出差样例甲')
    l.grants.b = 0
    expect(read(m).answer).toBe('来源版本暂不可访问')
    expect(read(m).sources).toEqual([])
  })
  it('E36 追溯仅沿用原文权限，禁止以新版替代旧版', async () => {
    const { m, x, l } = setup()
    ask(m)
    await done(m)
    x.versions = [seeded(x), { ...seeded(x), n: 2 }]
    x.published = 2
    expect(read(m).sources).toEqual([])
    l.grants.b = 4
    expect(read(m).sources[0].v).toBe(1)
    x.versions[0].end = '2020-01-01'
    expect(read(m).sources).toEqual([])
  })
  it('E46–48 改评保留标识与首次时间，旧处理提交不得覆盖', async () => {
    const { m } = setup()
    ask(m)
    await done(m)
    const rate = {
      op: 'rate' as const,
      id: 'G',
      turn: '1',
      revision: 0,
      positive: true,
      categories: [],
      note: '',
    }
    applyAgent(m, 'b', rate, 1200)
    const id = read(m).feedback!.id
    applyAgent(
      m,
      'b',
      { ...rate, positive: false, categories: ['不准确', '知识缺失'], revision: 1 },
      1400,
    )
    expect(read(m).feedback).toMatchObject({ id, at: 1200, revision: 2 })
    const cmd = { op: 'process' as const, id: 'G', turn: '1', revision: 2, note: '' }
    applyAgent(m, 'a', cmd)
    expect(() => applyAgent(m, 'a', cmd)).toThrow(/更新/)
    expect(read(m).feedback!.status).toBe('处理中')
  })
})
