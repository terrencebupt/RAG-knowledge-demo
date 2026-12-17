import { describe, expect, it } from 'vitest'
import { searchInput, remember, matchArticles } from '../../src/domain/search'
import { docs, seed, visible } from '../../src/domain/model'
describe('文章搜索', () => {
  it('保留完整字素，计入空白和组合字符', () => {
    expect(searchInput('  👩‍💻e\u0301').count).toBe(4)
    const full = '甲'.repeat(99) + '👩‍💻'
    expect(searchInput(full + '乙')).toEqual({ value: full, count: 100, limited: true })
    expect(searchInput(full).limited).toBe(false)
  })
  it('匹配标题或摘要，保持顺序，区分同名文章', () => {
    const copy = { ...docs[0], id: 'D05' }
    expect(matchArticles([...docs, docs[0], copy], ' 报销 ').map((r) => r.id)).toEqual([
      'D01',
      'D02',
      'D05',
    ])
    expect(matchArticles(docs, ' vpn ')).toEqual([docs[2]])
    expect(matchArticles(docs, '票据')).toEqual([docs[1]])
    for (const s of ['目的地', '办公支持', '程演示', '  '])
      expect(matchArticles(docs, s)).toEqual([])
  })
  it('先过滤可见范围', () => {
    const m = seed()
    m.finance = false
    expect(matchArticles(visible('b', m), '演示').map((r) => r.id)).toEqual(['D03', 'D04'])
    expect(matchArticles(visible('c', m), '演示')).toEqual([])
  })
  it('最近五项去空白和大小写重复', () => {
    const words = ['演示', 'VPN', '申请', '差旅', '票据', '预约', ' vpn ', ' '].reduce(
      remember,
      [] as string[],
    )
    expect(words).toEqual(['vpn', '预约', '票据', '差旅', '申请'])
  })
})
