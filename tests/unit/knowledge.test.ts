import { describe, it, expect } from 'vitest'
import {
  draft,
  validateDraft,
  knowledgeSeed,
  kbView,
  kbHits,
  itemLevel,
  libraryLevel,
  available,
  scopes,
} from '../../src/domain/knowledge'
import { applyKnowledge, layoutError, type Intent } from '../../src/domain/knowledgeCommands'
const now = '2026-12-15 12:00'
describe('DEV05 领域约束', () => {
  it('K05 按可见字符验证名称、简介及分块边界', () => {
    const d = draft(),
      check = () => validateDraft(d, [])
    d.name = '   '
    expect(check().name).toBeTruthy()
    d.name = '👩‍💻'.repeat(100)
    d.intro = '甲'.repeat(255)
    expect(check()).toEqual({})
    d.name += 'a'
    d.intro += 'b'
    d.config!.strategy = ''
    d.config!.overlap = 1024
    expect(Object.keys(check())).toEqual(['name', 'intro', 'strategy', 'overlap'])
  })
  it('K06 单次创建、重复请求与无权提交', () => {
    const k = knowledgeSeed()
    const cmd = { op: 'create' as const, id: 'once', draft: { ...draft(), name: '新库' } }
    expect(() => applyKnowledge(k, 'b', cmd, now)).toThrow()
    applyKnowledge(k, 'a', cmd, now)
    expect(() => applyKnowledge(k, 'a', cmd, now)).toThrow()
    expect(k.libraries.filter((l) => l.id === 'once')).toHaveLength(1)
  })
  it('K08 拒绝空白布局和不合法数量', () => {
    const layout = knowledgeSeed().libraries[0].layout
    expect(layoutError(layout)).toBe('')
    layout[1].columns[0][0].limit = 51
    expect(layoutError(layout)).toBeTruthy()
    expect(layoutError([])).toBeTruthy()
  })
  it('K40 公开、内部、成员、外部和独立后台权限', () => {
    const l = knowledgeSeed().libraries[0]
    expect(scopes.map((scope) => libraryLevel({ ...l, scope }, 'guest'))).toEqual([0, 2, 1])
    l.grants.outside = 2
    expect(libraryLevel(l, 'outside')).toBe(0)
    l.external = true
    expect(libraryLevel(l, 'outside')).toBe(2)
    expect(libraryLevel(l, 'c')).toBe(0)
  })
  it('K41 五种角色分层、管理写入与所有者保护', () => {
    for (const n of [1, 2, 3, 4, 5]) {
      const k = knowledgeSeed(),
        l = k.libraries[0]
      l.grants.editor = n
      expect(!!kbView(k, 'editor').libraries.length).toBe(n >= 2)
      const act = (intent: Intent) =>
        applyKnowledge(k, 'editor', { op: 'change', intent, id: 'A', revision: l.revision }, now)
      const edit = () => act({ op: 'rename', name: '改名', item: 'X' })
      const manage = () => act({ op: 'archive', item: 'X' })
      if (n < 4) expect(edit).toThrow()
      else edit()
      if (n < 5) expect(manage).toThrow()
      else manage()
      expect(() =>
        act({ op: 'access', grants: { a: 1 }, scope: scopes[0], external: false }),
      ).toThrow()
    }
  })
  it('K42 最近父级继承与直接授权受库级上限约束', () => {
    const k = knowledgeSeed(),
      l = k.libraries[0],
      child = l.items.at(-1)!
    expect(itemLevel(l, child, 'b')).toBe(2)
    l.items[0].grants.b = 1
    expect(kbHits(k, 'b').some((i) => i.id === child.id)).toBe(false)
    child.grants.b = 5
    expect(itemLevel(l, child, 'b')).toBe(1)
    delete child.grants.b
    delete l.items[0].grants.b
    expect(kbHits(k, 'b').some((i) => i.id === child.id)).toBe(true)
    delete l.grants.team
    expect(kbHits(k, 'b').some((i) => i.id === child.id)).toBe(false)
  })
  it('上级归档、子级单独归档、原位恢复', () => {
    const k = knowledgeSeed(),
      l = k.libraries[0],
      child = l.items.at(-1)!
    const change = (intent: Intent) =>
      applyKnowledge(k, 'a', { op: 'change', id: 'A', intent, revision: l.revision }, now)
    change({ op: 'archive', item: 'F' })
    expect(available(l, child)).toBe(false)
    expect(kbHits(k, 'a').some((i) => i.id === child.id)).toBe(false)
    change({ op: 'restore', item: 'F' })
    expect(available(l, child)).toBe(true)
    change({ op: 'archive', item: child.id })
    change({ op: 'delete', item: 'F' })
    change({ op: 'restore', item: 'F' })
    expect(child.state).toBe('已归档')
  })
  it('K45 事务重验撤权及版本', () => {
    const k = knowledgeSeed(),
      l = k.libraries[0]
    const cmd = {
      op: 'change' as const,
      id: 'A',
      revision: 1,
      intent: { op: 'delete' as const, item: 'X' },
    }
    l.grants.editor = 5
    l.revision++
    expect(() => applyKnowledge(k, 'editor', cmd, now)).toThrow(/更新/)
    l.grants.editor = 2
    expect(() => applyKnowledge(k, 'editor', { ...cmd, revision: 2 }, now)).toThrow(/权限/)
    expect(l.items[1].state).toBe('使用中')
  })
})
