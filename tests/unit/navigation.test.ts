import { describe, expect, it } from 'vitest'
import { main, admin, groups, calendar, canEnter, modules } from '../../src/app/navigation'
import { routes } from '../../src/app/routes'
describe('公共导航与首页', () => {
  it('唯一地址与分组顺序', () => {
    expect(new Set(routes.map((i) => i.path)).size).toBe(routes.length)
    expect(groups(main).map((g) => g.items.length)).toEqual([2, 1, 2, 6])
    expect(groups(admin).map((g) => g.items.length)).toEqual([9, 4, 3, 6, 2, 3])
    expect(modules.flatMap((m) => Object.keys(m.options))).toHaveLength(10)
    for (const { path } of [...main, ...admin])
      expect(routes.find((r) => r.path === path)?.meta?.menu).toBe(path)
  })
  it('阅读者无后台权限，管理员无库权限', () => {
    expect(main.filter((i) => canEnter('b', i.path)).map((i) => i.path)).toEqual([
      '/home',
      '/workbench',
      '/agent',
      '/knowledge',
    ])
    expect(admin.every((i) => canEnter('c', i.path) && !canEnter('b', i.path))).toBe(true)
    expect(canEnter('c', '/knowledge')).toBe(false)
    expect(canEnter('a', '/setting/missing')).toBe(false)
    expect(admin.every((item) => item.icon)).toBe(true)
  })
  it('问候时段、空姓名和日期', () => {
    for (const [index, hour] of [0, 5, 11, 14, 18, 23].entries()) {
      const at = new Date(2026, 11, 14, hour)
      expect(calendar(at, ' 演示用户 ')).toEqual({
        hello: ['晚上', '早上', '中午', '下午', '晚上', '晚上'][index] + '好，演示用户',
        date: '2026年12月14日 星期一',
      })
    }
    expect(calendar(new Date(2027, 0, 1), '  ')).toEqual({
      hello: '你好',
      date: '2027年1月1日 星期五',
    })
  })
})
