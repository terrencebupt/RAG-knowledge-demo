import { expect, it } from 'vitest'
import { ask, done, setup, read } from './agentFixture'
import {
  applyDirectory,
  prepareDirectory,
  preview,
  type Edit,
  type Change,
  collision,
} from '../../src/domain/directory'
import { authorized, leaf } from '../../src/domain/permissions'
import { canCollect, type Role } from '../../src/domain/model'
import { kbHits, libraryLevel, itemLevel } from '../../src/domain/knowledge'
import { access, agents } from '../../src/domain/agents'
import { agentView } from '../../src/application/agentAnswers'
import { seedStudio } from '../../src/domain/pipeline'
import { allows } from '../../src/domain/flowAccess'
import { prepareWorkspace } from '../../src/application/workbench'
function suite() {
  const data = setup(),
    m = data.m
  prepareWorkspace(m)
  m.studio = seedStudio()
  const d = prepareDirectory(m)
  const send = (change: Change, actor: Role = 'c', version = d.version) =>
    applyDirectory(m, actor, { version, attempt: crypto.randomUUID(), change })
  const policy = (id: string) => structuredClone(d.policies.find((p) => p.id === id)!)
  const user = (id: string) => structuredClone(d.people.find((p) => p.id === id)!)
  const accept = (...features: string[]) => {
    const row = policy('b')
    row.rights.push(...features.map((x) => leaf(x, '接收交接')))
    send({ kind: 'role', row })
  }
  return { ...data, d, send, user, policy, accept }
}
it('AD10 关联查看、内置角色和最后一名权限管理员保护', () => {
  const { d, policy, send } = suite()
  const row = policy('b')
  row.rights.push(leaf('member', '修改'))
  expect(() => send({ kind: 'role', row })).toThrow(/关联操作/)
  expect(() => send({ kind: 'delete', section: 'role', ids: ['b'] })).toThrow(/内置/)
  for (const id of ['a', 'editor']) send({ kind: 'role', row: { ...policy(id), rights: [] } })
  expect(authorized(d, 'c', 'role', '修改')).toBe(true)
  expect(() => send({ kind: 'role', row: { ...policy('c'), rights: [] } })).toThrow(/至少一位/)
})
it('AD11–12 导入顺序、重复、组织循环和删除依赖', () => {
  const { d, send, user } = suite()
  const parent: Edit = {
    kind: 'institution',
    row: { name: '总部', type: '机构', id: 'root', parent: '' },
  }
  const child: Edit = {
    kind: 'institution',
    row: { name: '运营', type: '部门', id: 'child', parent: 'root' },
  }
  expect(preview(d, [child, parent, child, child]).map((x) => x.issue)).toEqual([
    '缺少父级 root',
    '',
    '',
    '编号重复',
  ])
  send({ kind: 'import', rows: [parent, child] })
  expect(() => send({ kind: 'institution', row: { ...parent.row, parent: 'child' } })).toThrow(
    /后代/,
  )
  send({ kind: 'member', row: { ...user('b'), org: 'child' } })
  expect(() => send({ kind: 'delete', section: 'institution', ids: ['child'] })).toThrow(/成员/)
  expect(collision(d, { kind: 'team', row: { ...d.teams[0], id: 'b' } })).toContain('编号')
})
it('U46 多团队、重复成员、应用成员与文档直接授权相互独立', () => {
  const { d, l, x, send, g } = suite()
  const row = { name: '资料组', id: 'tg', users: ['a', 'b', 'b'], lead: 'a', org: '' }
  send({ kind: 'team', row })
  expect(d.teams[1].users).toEqual(['a', 'b'])
  expect(() => send({ kind: 'team', row: { ...row, id: 'other' } })).toThrow(/同名/)
  l.grants.tg = 3
  g.members = { team: '使用者', tg: '维护者' } as typeof g.members
  expect(access(g, 'b')).toBe(2)
  send({ kind: 'delete', section: 'team', ids: ['team'] })
  expect(itemLevel(l, x, 'b')).toBe(3)
  l.grants.b = 2
  send({ kind: 'team', row: { ...row, users: ['a'] } })
  expect(access(g, 'b')).toBe(0)
  expect(itemLevel(l, x, 'b')).toBe(2)
  delete l.grants.b
  expect(itemLevel(l, x, 'b')).toBe(0)
})
it('AD13 无权直写、并发版本与禁用账号', () => {
  const { m, d, send, user } = suite()
  const version = d.version
  const action: Change = { kind: 'status', ids: ['outside'], enabled: false }
  expect(() => send(action, 'b')).toThrow(/无权/)
  send(action)
  expect(m.sessions.outside.active).toBe(false)
  expect(() => send(action, 'c', version)).toThrow(/冲突/)
  expect(() => send({ kind: 'member', row: { ...user('qa'), code: 'demo-001' } })).toThrow(/工号/)
  expect(() => send({ kind: 'status', ids: ['a'], enabled: false })).toThrow(/交接/)
})
it('X14 未发布 T 协作者可编辑，接收人须有交接能力，创建人和私人记录保留', () => {
  const { m, d, l, send, accept } = suite(),
    t = agents(m).find((a) => a.id === 'T')!
  t.members.editor = '维护者'
  const view = agentView(m, 'editor').find((a) => a.id === 'T')!
  expect(view.edit).toBeDefined()
  expect(view.display).toBeUndefined()
  const transfer: Change = {
    kind: 'transfer',
    from: 'a',
    to: 'b',
    keys: ['agent/T', 'knowledge/A'],
    fail: 'knowledge/A',
  }
  expect(() => send(transfer)).toThrow(/接收交接/)
  accept('knowledge', 'agent')
  m.read = { a: ['N1'] }
  send(transfer)
  expect(t.owner).toBe('b')
  expect(access(t, 'a')).toBe(0)
  expect(l.owner).toBe('a')
  send({ ...transfer, keys: ['knowledge/A'], fail: undefined })
  expect(l.owner).toBe('b')
  expect(l.creator).toBe('a')
  expect(libraryLevel(l, 'a')).toBe(0)
  expect(t.creator).toBe('a')
  expect(d.history.filter((h) => !h.error)).toHaveLength(2)
  expect(m.read).toEqual({ a: ['N1'] })
})
it('流程交接后新所有者可管理，旧发布人与历史不变', () => {
  const { m, accept, send } = suite(),
    f = m.studio!.flows.find((f) => f.owner === 'a')!
  const history = structuredClone(f.history)
  accept('flow')
  send({ kind: 'transfer', from: 'a', to: 'b', keys: ['flow/' + f.id] })
  expect(allows(f, 'b', 'manage')).toBe(true)
  expect(allows(f, 'a', 'manage')).toBe(false)
  expect(f.history).toEqual(history)
})
it('U77 密级降低再恢复，D02 旧文件不复活', () => {
  const { m, policy, send } = suite()
  const hits = () => kbHits(m.knowledge, 'b').filter((x) => x.libraryId === 'finance').length
  expect(hits()).toBe(2)
  const p = policy('b')
  send({ kind: 'role', row: { ...p, clearance: 1 } })
  expect(hits()).toBe(0)
  send({ kind: 'role', row: p })
  expect(hits()).toBe(2)
  expect(canCollect('b', m, true)).toBe(false)
  expect(canCollect('b', m, false)).toBe(true)
})
it('U78、X15 多角色不能拼接范围与动作，问答降级不改原始命中', async () => {
  const { d, m, send, policy, user, x, l, g } = suite()
  ask(m)
  await done(m)
  const saved = structuredClone(g.turns[0])
  expect(read(m).sources.length).toBeGreaterThan(0)
  const p = policy('b'),
    other = { ...p, id: 'other', name: '仅有范围', rights: [] }
  send({ kind: 'role', row: other })
  send({ kind: 'member', row: { ...user('b'), roles: ['b', 'other'] } })
  send({ kind: 'role', row: { ...p, scopes: ['office', 'agent'] } })
  expect(authorized(d, 'b', 'knowledge')).toBe(true)
  expect(itemLevel(l, x, 'b')).toBe(0)
  send({
    kind: 'role',
    row: { ...other, rights: [leaf('knowledge'), leaf('knowledge', '读取正文')] },
  })
  expect(itemLevel(l, x, 'b')).toBe(2)
  send({ kind: 'role', row: { ...other, rights: [leaf('knowledge')] } })
  expect(itemLevel(l, x, 'b')).toBe(1)
  expect(read(m).answer).toBe('来源版本暂不可访问')
  expect(read(m).sources).toEqual([])
  expect(g.turns[0]).toEqual(saved)
})
