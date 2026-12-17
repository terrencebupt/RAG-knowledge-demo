import { describe, it, expect } from 'vitest'
import {
  advance,
  attempt,
  batchMax,
  MB,
  preflight,
  qaError,
  startAttempt,
  seeded,
  mergeParts,
  sizeOf,
  validPeriod,
} from '../../src/domain/documents'
import { kbView, knowledgeSeed, kbHits, effective } from '../../src/domain/knowledge'
describe('DEV06 文档与版本约束', () => {
  it('按字节与用户可见字符校验文件、容量和单批上限', () => {
    const name = '👩‍💻'.repeat(1000)
    expect(preflight(name, batchMax, batchMax, batchMax)).toBe('')
    expect(preflight(name + 'X', 1, 1, 1)).toMatch(/1000/)
    expect(preflight('空', 0, 0, 0)).toMatch(/空/)
    expect(preflight('超量', 1, batchMax + 1, batchMax + 1)).toMatch(/100 MB/)
    expect(preflight('容量', 1, 2, 1)).toMatch(/不足/)
  })
  it('上海时间含开始不含结束，兼容既有日期范围', () => {
    const p = { start: '2026-12-17T12:00', end: '2026-12-17T13:00' }
    expect(validPeriod(p)).toBe(true)
    expect(validPeriod({ ...p, start: p.end })).toBe(false)
    expect(effective(p, p.start)).toBe(true)
    expect(effective(p, p.end)).toBe(false)
    expect(effective({ start: '', end: '2026-12-17' }, '2026-12-17T23:59')).toBe(true)
  })
  it('迟到任务不能覆盖当前尝试，同版发布一次', () => {
    const v = seeded(knowledgeSeed().libraries[0].items[1])
    delete v.publishedAt
    v.fault = '解析'
    startAttempt(v, 'a', 0)
    const id = attempt(v)!.id
    expect(advance(v, id, 1)).toBe(false)
    advance(v, id, 1000)
    advance(v, id, 2000)
    expect(v.stage).toBe('处理失败')
    startAttempt(v, 'a', 2200)
    expect(advance(v, id, 4000)).toBe(false)
    const next = attempt(v)!.id
    for (let n = 4; n <= 7; n++) advance(v, next, n * 1000)
    expect(v.stage).toBe('处理完成')
    expect(advance(v, id, 10000)).toBe(false)
    expect(advance(v, next, 10000)).toBe(false)
    expect(v.attempts).toHaveLength(2)
  })
  it('未发布不进搜索，成功后生效前不可回退，工作版本单独计量', () => {
    const k = knowledgeSeed(),
      x = k.libraries[0].items[1],
      v = seeded(x)
    const next = { ...v, n: 2, title: '新版专用', bytes: 42, start: '2026-12-18T10:00' }
    x.versions = [v, next]
    x.published = 1
    x.name = next.title
    const day = '2026-12-17T12:00'
    const titles = () => kbHits(k, 'a', day).map((d) => d.title)
    expect(titles()).toContain(v.title)
    expect(titles()).not.toContain(next.title)
    expect(sizeOf(x)).toBe(42)
    expect(kbView(k, 'b', day).libraries[0].items.find((i) => i.id === 'X')?.versions).toEqual([v])
    expect(kbView(k, 'a', day).libraries[0].usedMB).toBe(20 + 42 / MB)
    x.published = 2
    expect(titles()).not.toContain(v.title)
    expect(titles()).not.toContain(next.title)
    expect(kbHits(k, 'b', next.start).map((d) => d.title)).toContain(next.title)
  })
  it('连续合并不改原文，相似问排重不区分大小写', () => {
    const parts = ['a', 'b', 'c'].map((text) => ({ text, page: 1 }))
    expect(() => mergeParts(parts, [0, 2])).toThrow()
    expect(mergeParts(parts, [1, 0])[0].text).toBe('a\nb')
    expect(parts[0].text).toBe('a')
    expect(qaError('Hello', 'hi', [' hello '])).toMatch(/重复/)
    expect(qaError('hello', ' ', [])).toMatch(/不能为空/)
  })
})
