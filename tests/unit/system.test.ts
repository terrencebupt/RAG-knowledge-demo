import { it, expect } from 'vitest'
import { setup, ask, done } from './agentFixture'
import { prepareDirectory } from '../../src/domain/directory'
import {
  system,
  applySystem,
  catalog,
  quota,
  references,
  settingsView,
  type Change,
} from '../../src/domain/system'
import { type AdmissionPlan, ruleError, matches } from '../../src/domain/admissionRules'
import { applyAgent } from '../../src/application/agents'
import { applyDocument } from '../../src/application/documents'
import { govern } from '../../src/application/governance'
import { evaluate } from '../../src/domain/documents'
import { applyKnowledge } from '../../src/domain/knowledgeCommands'
import { draft } from '../../src/domain/knowledge'
import type { Role } from '../../src/domain/model'
function fixture() {
  const state = setup(),
    { m, l } = state
  prepareDirectory(m)
  const s = system(m)
  const save = (change: Change, role: Role = 'a', revision = s.rev) =>
    applySystem(m, role, { change, attempt: crypto.randomUUID(), revision })
  const upload = async (name: string, bytes: number, library = l) => {
    const text = 'a'.repeat(bytes),
      file = new File([text], name + '.txt')
    const table = (() => ({ add: async () => {} })) as unknown as Parameters<
      typeof applyDocument
    >[1]
    await applyDocument(m, table, 'a', {
      library: library.id,
      revision: library.revision,
      intent: {
        op: 'upload',
        parent: '0',
        files: [
          { name, file, path: [], parts: [{ page: 1, text }], note: '', text, start: '', end: '' },
        ],
      },
    })
    return library.items[0].versions![0]
  }
  return { ...state, s, save, upload }
}
it('AD 权限在写入时复核，旧配置不能覆盖，未授权投影无列表', () => {
  const { m, s, save } = fixture()
  expect(() => save({ op: 'limit', ids: [], value: 8 }, 'qa')).toThrow('无权')
  save({ op: 'limit', ids: [], value: 3 })
  expect(() => save({ op: 'limit', ids: [], value: 4 }, 'a', 1)).toThrow('配置已更新')
  expect(s.limit).toBe(3)
  expect(settingsView(m, () => false)).toMatchObject({
    models: [],
    rules: [],
    prompts: [],
    libraries: [],
    limit: 0,
  })
})
it('U25–26 起止和日期合法性，日期含尾日', () => {
  const { s } = fixture()
  const r = { ...s.rules[0], field: '创建时间', op: '介于', values: ['2026-02-01', '2026-02-29'] }
  expect(ruleError(r)).toContain('有效日期')
  r.values[1] = '2026-02-28'
  expect(ruleError(r)).toBe('')
  expect(matches(r, '2026-02-28')).toBe(true)
  expect(matches(r, '2026-03-01')).toBe(false)
})
it('X05 K58–59 真实提交快照，双命中优先驳回、人工与未命中均顺序审批，换版不改旧单', async () => {
  const { m, l, s, save, upload } = fixture()
  const range = { ...s.rules[0], op: '介于', values: ['100', '200'] }
  save({ op: 'rule', value: range })
  const p: AdmissionPlan = {
    id: 'p',
    name: '复核策略',
    version: 0,
    draft: false,
    enabled: true,
    rules: [
      { rule: range, action: '人工复核' },
      { rule: s.rules[1], action: '自动驳回' },
    ],
  }
  save({ op: 'plan', value: p })
  const bind = (version: number, reviewers: Role[]) =>
    govern(m, 'a', {
      library: l.id,
      revision: m.governance?.A?.revision ?? 0,
      intent: {
        op: 'policy',
        config: { enabled: true, policy: p.name + ' · v' + version, reviewers },
      },
    })
  expect(() => bind(1, [])).toThrow('审批人')
  bind(1, ['a', 'editor'])
  const both = await upload('禁止入库', 100),
    manual = await upload('需审核', 200),
    pass = await upload('无匹配', 201)
  const id = l.items[1].id
  save({ op: 'rule', value: { ...range, values: ['300', '400'] } })
  save({ op: 'plan', value: { ...p, rules: p.rules.slice(1) } })
  bind(2, [])
  for (const v of [both, manual, pass]) evaluate(v, Date.now())
  expect(both.admission).toBe('已驳回')
  expect(both.review?.results.every((x) => x.endsWith('· 命中'))).toBe(true)
  expect(manual.review?.results[0]).toContain('100 至 200')
  expect(manual.admission).toBe('待审核')
  expect(pass.admission).toBe('待审核')
  expect(pass.review?.results.every((x) => x.endsWith('未命中'))).toBe(true)
  const approve = (who: Role, node: number) =>
    govern(m, who, {
      library: l.id,
      revision: m.governance!.A.revision,
      intent: { op: 'decide', reject: false, note: '', entries: [{ item: id, node, n: 1 }] },
    })
  expect(() => approve('editor', 1)).toThrow()
  approve('a', 0)
  expect(manual.review?.node).toBe(1)
  expect(manual.admission).toBe('待审核')
  approve('editor', 1)
  expect(manual.admission).toBe('已准入')
  const auto = await upload('新版本', 150)
  evaluate(auto, Date.now())
  expect(auto.admission).toBe('已准入')
  expect(auto.policy).toContain('v2')
  expect(manual.policy).toContain('v1')
  save({ op: 'plan', value: { ...s.plans[0], enabled: false } })
  await expect(upload('已停用', 101)).rejects.toThrow('绑定策略已停用')
})
it('U28 下架隐藏候选，依赖阻止删除，历史模型值不被覆盖', async () => {
  const { s, m, l, save, upload } = fixture()
  const x = { ...s.models[4], builtin: false, id: 'vec', code: 'vec', name: '演示向量' }
  save({ op: 'model', value: x })
  l.config!.embedding = 'vec'
  expect(references(m, x).libs).toBe(1)
  save({ op: 'model', value: { ...x, enabled: false } })
  expect(catalog(s).embedding).not.toContain('vec')
  await expect(upload('模型测试', 120)).rejects.toThrow('已下架')
  expect(l.config!.embedding).toBe('vec')
  expect(() => save({ op: 'delete', list: 'models', ids: ['vec'] })).toThrow('依赖')
})
it('U30–32 新库复制默认，策略随版本保存，个人库满额拒绝新增', async () => {
  const { m, l, s, save, upload } = fixture()
  save({ op: 'limit', ids: [], value: 3 })
  applyKnowledge(
    m.knowledge,
    'a',
    { op: 'create', id: 'new', draft: { ...draft(), name: '新库' } },
    '2026-12-15',
    catalog(s),
    s.limit,
  )
  const get = (id: string) => m.knowledge.libraries.find((x) => x.id === id)!
  expect(['personal', 'B', 'new'].map((id) => quota(get(id)))).toEqual([1, 2, 3])
  save({ op: 'sample', mb: 512 })
  save({ op: 'limit', ids: ['personal'], value: 0.5 })
  await expect(upload('新资料', 100, get('personal'))).rejects.toThrow(/空间|容量/)
  save({ op: 'strategy', value: s.strategies[0] })
  l.config!.strategy = catalog(s).strategies[0]
  expect((await upload('策略样例', 100)).strategyVersion).toContain('v2')
})
it('U33–34 全局配置只由新应用继承，已发布 G 不变，选错类型阻止保存', () => {
  const { m, g, s, save } = fixture()
  const old = structuredClone(g.versions),
    p = { ...s.prompts[0], model: 'Local-Plus', prompt: '{{昨天}} {{上下文}} {{用户问题}}' }
  save({ op: 'prompt', value: p })
  applyAgent(m, 'a', { op: 'create', kind: '对话', id: 'new' })
  expect(m.agents!.at(-1)!.draft).toMatchObject({
    model: p.model,
    prompt: p.prompt,
    global: { version: 2 },
  })
  expect(g.versions).toEqual(old)
  expect(() => save({ op: 'prompt', value: { ...p, model: 'Local-Rank' } })).toThrow()
})
it('U36 仅拦输入不留正式回答，联网限制保留本地权限，停用不改历史', async () => {
  const { m, g, save } = fixture()
  const w = { id: 'w', name: '星环', enabled: true, input: true, web: true, reply: '测试拦截' }
  save({ op: 'words', values: [w] })
  expect(ask(m, 'block', '星环')).toBe(w.reply)
  expect(g.turns).toHaveLength(0)
  save({ op: 'words', values: [{ ...w, input: false }] })
  expect(ask(m, 'local', '星环 本次归档要交什么？')).toContain('仅查询有权本地知识')
  await done(m)
  expect(g.turns[0].sources.length).toBeGreaterThan(0)
  const first = structuredClone(g.turns[0])
  save({ op: 'words', values: [{ ...w, enabled: false }] })
  ask(m, 'allow', '星环')
  expect(g.turns).toHaveLength(2)
  expect(g.turns[0]).toEqual(first)
})
it('范围收窄后不能调整容量，已停用字典值不能用于新策略', () => {
  const { s, m, save } = fixture()
  const policy = m.directory!.policies.find((x) => x.id === 'a')!
  policy.scopes = []
  expect(() => save({ op: 'limit', ids: ['A'], value: 3 })).toThrow('无权')
  const rule = { ...s.rules[0], field: '业务标签', values: ['制度'], op: '属于' }
  save({ op: 'rule', value: rule })
  save({ op: 'dict', value: { ...s.dictionary[0], enabled: false } })
  expect(() =>
    save({
      op: 'plan',
      value: {
        id: 'p',
        name: '验证',
        version: 0,
        enabled: true,
        draft: false,
        rules: [{ rule, action: '自动驳回' }],
      },
    }),
  ).toThrow('重选')
})
