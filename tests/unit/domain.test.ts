import { describe, it, expect } from 'vitest'
import { canCommit, canCollect, visible, seed } from '../../src/domain/model'
import { steps, edges, validate } from '../../src/domain/flow'
describe('入库与权限', () => {
  it('拒绝超时或失效租约', () => {
    const run = { id: 'R2', state: '待提交', attempt: 2, owner: 'b', until: 100 } as const
    expect(canCommit(run, 'b', 2, 99)).toBe(true)
    expect(canCommit(run, 'b', 1, 99)).toBe(false)
    expect(canCommit(run, 'b', 2, 100)).toBe(false)
    expect(canCommit(run, 'a', 2, 99)).toBe(false)
  })
  it('财务撤权与恢复只改变相关对象', () => {
    const m = seed()
    expect(visible('b', m)).toHaveLength(4)
    m.finance = false
    m.invalidated = true
    expect(visible('b', m)).toHaveLength(2)
    expect(visible('a', m)).toHaveLength(4)
    m.finance = true
    expect(visible('b', m)).toHaveLength(4)
    expect(canCollect('b', m, true)).toBe(false)
    expect(canCollect('b', m, false)).toBe(true)
  })
})
describe('必经上游', () => {
  it('允许上游引用，禁止循环', () => {
    expect(validate(steps, edges(steps))).toBe('')
    expect(validate(steps, edges(steps, true))).toContain('循环')
  })
  it('跨互斥分支不允许引用', () => {
    const n = structuredClone(steps)
    n[6].output = 'JSON'
    n[8].ref = [7, 'JSON']
    expect(validate(n, edges(n))).toContain('节点 9')
  })
  it('丢失引用与类型变更不能发布', () => {
    const n = structuredClone(steps)
    n[3].output = 'MD'
    expect(validate(n, edges(n))).toContain('#4')
    n.splice(3, 1)
    expect(validate(n, edges(n))).toContain('#4')
  })
})
