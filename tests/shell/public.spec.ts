import { test as base, expect, type Page } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
const output = 'artifacts/dev03/'
const test = base.extend<{ audit: void }>({
  audit: [
    async ({ context, baseURL }, use) => {
      const errors: string[] = []
      context.on('page', (p) => {
        p.on('pageerror', (e) => errors.push(e.message))
        p.on('console', (msg) => {
          if (msg.type() === 'error') errors.push(msg.text())
        })
        p.on('websocket', (ws) => errors.push(ws.url()))
      })
      await context.route('**/*', (route) => {
        const url = new URL(route.request().url())
        if (url.origin === baseURL || ['data:', 'blob:', 'about:'].includes(url.protocol))
          return route.continue()
        errors.push(url.href)
        return route.abort()
      })
      await use()
      expect(errors).toEqual([])
    },
    { auto: true },
  ],
})
test.beforeAll(async () => {
  await mkdir(output, { recursive: true })
})
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const link = (page: Page, name: string) => page.getByRole('link', { name, exact: true })
test('T04 首页四视口收展及侧栏坐标', async ({ page, browser }) => {
  await page.clock.setFixedTime(new Date('2026-12-14T12:00:00+08:00'))
  await page.goto('/')
  await expect(page).toHaveURL(/\/home$/)
  await expect(page.locator('h1')).toHaveText('中午好，演示用户')
  await expect(page.locator('.portal-home header p')).toContainText('2026年12月14日 星期一')
  const measurements = []
  for (const [width, height, h1, y1, h2, y2] of [
    [1280, 720, 236.6, 350.6, 190.4, 304.4],
    [1440, 900, 268.6, 382.6, 222.4, 336.4],
    [1512, 729, 283, 397, 236.8, 350.8],
    [1920, 1080, 320, 434, 318.4, 432.4],
  ]) {
    await page.setViewportSize({ width, height })
    for (const wide of [false, true]) {
      const rail = wide ? 280 : 49
      await expect(page.locator('.rail')).toHaveCSS('width', rail + 'px')
      await page.mouse.move(width - 12, 30)
      await page.evaluate(async () => {
        await document.fonts.ready
        await Promise.all([...document.images].map((img) => img.decode()))
      })
      const { actual, anchors, overflow } = await page.evaluate(() => {
        const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect()
        const b = box('.home-banner')
        const anchors = [
          '.brand-block',
          '.bell',
          '.search-box',
          'nav a',
          '.rail-toggle',
          '.account',
        ].map((s) => {
          const { x, y, width, height } = box(s)
          return [x, y, width, height]
        })
        return {
          actual: [box('.rail').width, b.x, b.y, b.width, b.height, box('.portal-home h2').y],
          anchors,
          overflow: [document.documentElement, document.querySelector('main')!].some(
            (e) => e.scrollWidth > e.clientWidth,
          ),
        }
      })
      const target = [rail, rail + 24, 80, width - rail - 48, wide ? h2 : h1, wide ? y2 : y1]
      const delta = Math.max(...target.map((v, i) => Math.abs(v - actual[i])))
      measurements.push({
        width,
        height,
        wide,
        target,
        actual,
        maxDelta: +delta.toFixed(4),
        anchors,
      })
      expect.soft(delta).toBeLessThanOrEqual(4)
      expect.soft(overflow).toBe(false)
      await expect(page.locator('.account')).toBeInViewport()
      if (width === 1512) {
        const expected = wide
          ? [
              [8, 12, 96, 32],
              [239, 12, 32, 32],
              [8, 69, 263, 32],
              [12, 153, 255, 32],
              [280, 340.5, 28, 48],
              [8, 685.5, 263, 40],
            ]
          : [
              [8, 12, 32, 32],
              [8, 52, 32, 32],
              [8, 101, 32, 32],
              [8, 153, 32, 32],
              [49, 340.5, 28, 48],
              [8, 689.5, 32, 32],
            ]
        expect
          .soft(Math.max(...anchors.flat().map((v, i) => Math.abs(v - expected.flat()[i]))))
          .toBeLessThanOrEqual(4)
        await page.screenshot({ path: output + (wide ? 'expanded' : 'collapsed') + '.png' })
      }
      await button(page, wide ? '收起' : '展开').click()
    }
  }
  await writeFile(
    output + 'geometry.json',
    JSON.stringify({ chrome: browser.version(), measurements }, null, 2),
  )
  await button(page, '展开').click()
  await page.reload()
  await expect(button(page, '展开')).toBeVisible()
})
test('主站 11 项、库内双栏和工作台参数', async ({ page }) => {
  await page.setViewportSize({ width: 1512, height: 729 })
  await page.goto('/home')
  const nav = page.locator('nav a')
  await expect(nav).toHaveCount(11)
  await link(page, '工作台').hover()
  await expect(page.getByRole('tooltip')).toHaveText('工作台')
  for (let i = 0; i < 11; i++) {
    await nav.nth(i).click()
    await expect(nav.nth(i)).toHaveClass(/active/)
    await expect(page.locator('nav .active')).toHaveCount(1)
    await expect(page.locator('main h1')).toBeVisible()
  }
  await link(page, '知识库').click()
  await page.locator('main').getByText('财务指南').click()
  await link(page, '知识健康').click()
  await expect(page.locator('nav .active')).toHaveAttribute('aria-label', '知识库')
  await link(page, '报销附件清单').click()
  await expect(page.locator('main h1')).toHaveText('报销附件清单')
  await expect(page.locator('main')).toHaveCSS('width', '1139px')
  await button(page, '展开').click()
  await expect(page.locator('main')).toHaveCSS('width', '908px')
  await link(page, '工作台').click()
  await page.getByText('我的待办').click()
  await expect(nav).toHaveCount(10)
  for (const [label, query] of [
    ['待我处理', 'scope=pending'],
    ['文档', 'type=doc'],
    ['我创建的', 'creator=me'],
    ['他人创建的', 'creator=others'],
  ]) {
    await link(page, label).click()
    await expect(page).toHaveURL(new RegExp(query + '$'))
    await expect(page.locator('nav .active')).toHaveText(label)
  }
  await page.reload()
  await expect(page.locator('nav .active')).toHaveText('他人创建的')
  await page.goto('/workbench/modules/my-todos?scope=unknown')
  await expect(page).toHaveURL(/scope=all$/)
})
test('后台长菜单、角色详情、表格翻页与返回', async ({ page }) => {
  await page.goto('/home')
  await button(page, '展开').click()
  await button(page, '用户菜单').click()
  await expect(page.getByRole('menuitem')).toHaveCount(10)
  await page.getByRole('menuitem', { name: '管理中心' }).click()
  await expect(page.locator('nav a')).toHaveCount(27)
  await expect(page.locator('nav h3')).toHaveCount(6)
  for (const item of await page.locator('nav a').all()) {
    await item.click()
    await expect(page.locator('nav a.active')).toHaveCount(1)
    await expect(page.locator('main h1')).toHaveText((await item.innerText()).trim())
  }
  await link(page, '资源包').scrollIntoViewIfNeeded()
  await expect(button(page, '用户菜单')).toBeInViewport()
  await page.keyboard.press('Control+k')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await link(page, '角色管理').click()
  await button(page, '甲 · 维护者').click()
  await expect(page.locator('nav .active')).toHaveText('角色管理')
  await button(page, '下一页').click()
  await expect(page.getByLabel('跳转页码')).toHaveValue('2')
  for (const invalid of ['1.5', '5']) {
    await page.getByLabel('跳转页码').fill(invalid)
    await page.getByLabel('跳转页码').press('Enter')
    await expect(page.getByRole('alert')).toContainText('整数页码')
    await expect(page.getByLabel('跳转页码')).toHaveValue('2')
  }
  await page.getByLabel('每页条数').selectOption('20')
  await expect(page.getByLabel('跳转页码')).toHaveValue('1')
  await button(page, '下一页').click()
  await link(page, '返回首页').click()
  await expect(page.locator('.home-banner')).toBeVisible()
  await page.goBack()
  await expect(page.getByLabel('跳转页码')).toHaveValue('2')
  await expect(page.getByLabel('每页条数')).toHaveValue('20')
})
test('未授权直达、未知地址和阅读者菜单', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('ais.role', 'b'))
  for (const path of [
    '/setting/role/a',
    '/knowledge/A/X/preview',
    '/knowledge/finance/setting',
    '/flow/add/P',
  ]) {
    await page.goto(path)
    await expect(page.getByText('资料暂不可访问')).toBeVisible()
    await expect(page.locator('.tree,table,canvas,.node')).toHaveCount(0)
  }
  for (const path of ['/demo/pdf', '/demo/flow']) {
    await page.goto(path)
    await expect(page.getByText('资料暂不可访问')).toBeVisible()
    await expect(page.locator('canvas,.node')).toHaveCount(0)
  }
  await page.goto('/missing')
  await link(page, '返回首页').click()
  await expect(page.locator('nav a')).toHaveCount(4)
  await button(page, '用户菜单').click()
  await expect(page.getByRole('menuitem', { name: '管理中心' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(button(page, '用户菜单')).toBeFocused()
})
test('表单校验、上下层 Esc、后退取消和确认', async ({ page }) => {
  await page.goto('/home')
  await link(page, '工作台').click()
  await button(page, '用户菜单').click()
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Enter')
  const first = page.getByLabel('新演示密码')
  await expect(first).toBeFocused()
  await first.fill('tmp')
  await button(page, '确认').click()
  await expect(first).toHaveAttribute('aria-invalid', 'true')
  await expect(first).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(button(page, '继续编辑')).toBeFocused()
  await page.keyboard.press('Control+k')
  await expect(page.locator('dialog[open]')).toHaveCount(2)
  await page.keyboard.press('Escape')
  await expect(first).toHaveValue('tmp')
  await expect(first).toBeFocused()
  await page.goBack()
  await button(page, '继续编辑').click()
  await expect(page).toHaveURL(/workbench$/)
  await expect(first).toHaveValue('tmp')
  await page.goBack()
  await button(page, '放弃更改').click()
  await expect(page.locator('.home-banner')).toBeVisible()
  await expect(page.locator('dialog[open]')).toHaveCount(0)
})
test('通知半选、禁选、时间校验与持久化', async ({ page }) => {
  await page.goto('/inbox')
  const all = page.getByLabel('全选本页')
  await page.getByLabel('开始日期').fill('2026-12-17')
  await page.getByLabel('结束日期').fill('2026-12-12')
  await button(page, '查询').click()
  await expect(page.getByLabel('结束日期')).toBeFocused()
  await expect(page.locator('tbody tr')).toHaveCount(3)
  await button(page, '重置').click()
  await button(page, '文档归档提醒').click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(button(page, '文档归档提醒')).toBeFocused()
  await expect(page.getByLabel('选择文档归档提醒')).toBeDisabled()
  await page.getByLabel('选择待办处理提醒').check()
  await expect(all).toHaveJSProperty('indeterminate', true)
  await all.check()
  await button(page, '标为已读 (2)').click()
  await button(page, '确认').click()
  await expect(all).toBeDisabled()
  await page.reload()
  await expect(link(page, '通知，0 条未读')).toBeVisible()
  await expect(button(page, '全部标为已读')).toBeDisabled()
})
test('全局搜索、浏览器返回及列表已提交条件恢复', async ({ page }) => {
  await page.goto('/knowledge/finance/0/folder')
  const filter = page.getByLabel('搜索名称')
  await filter.fill('附件')
  await button(page, '查询').click()
  await filter.fill('未提交')
  await button(page, '报销附件清单').click()
  await button(page, '← 返回').click()
  await expect(filter).toHaveValue('附件')
  await expect(button(page, '报销附件清单')).toBeFocused()
  await page.keyboard.press('Meta+k')
  const input = page.getByRole('combobox', { name: '搜索知识库文章' })
  await input.fill('报销')
  await page.keyboard.press('Control+k')
  await expect(page.getByRole('listbox').getByRole('option')).toHaveCount(2)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/finance\/D02\/preview$/)
  await page.goBack()
  await expect(page.locator('dialog[open]')).toHaveCount(0)
  await button(page, '搜索知识').click()
  await expect(input).toHaveValue('报销')
  await expect(page.getByRole('listbox').getByRole('option').nth(1)).toHaveAttribute(
    'aria-selected',
    'true',
  )
  await page.keyboard.press('Escape')
  await expect(button(page, '搜索知识')).toBeFocused()
})

test('搜索和账号浮层定位、焦点循环与遮罩关闭', async ({ page }) => {
  await page.setViewportSize({ width: 1512, height: 729 })
  await page.goto('/home')
  await button(page, '用户菜单').click()
  const menu = await page.getByRole('dialog').boundingBox()
  expect(menu?.width).toBe(224)
  expect(Math.abs(menu!.height - 368)).toBeLessThanOrEqual(4)
  await page.keyboard.press('Escape')
  for (const state of ['展开', '收起']) {
    await button(page, '搜索知识').click()
    const dialog = page.getByRole('dialog')
    const box = await dialog.boundingBox()
    expect(box?.width).toBe(680)
    expect(box?.x).toBe(416)
    expect(Math.abs(box!.y - 51)).toBeLessThanOrEqual(4)
    expect(Math.abs(box!.height - 209)).toBeLessThanOrEqual(4)
    for (const key of ['Tab', 'Shift+Tab', 'Meta+k', 'Control+k']) {
      await page.keyboard.press(key)
      await expect(page.getByRole('combobox')).toBeFocused()
    }
    await page.mouse.click(1200, 600)
    await expect(button(page, '搜索知识')).toBeFocused()
    await button(page, state).click()
  }
})
test('共享会话撤权，移除详情、浮层、历史和搜索结果', async ({ page, context }) => {
  await page.addInitScript(() => sessionStorage.setItem('ais.role', 'b'))
  await page.goto('/knowledge/finance/D02/preview')
  await expect(page.locator('main h1')).toHaveText('报销附件清单')
  await button(page, '搜索知识').click()
  await page.getByRole('combobox').fill('报销')
  await expect(page.getByRole('listbox').getByRole('option')).toHaveCount(2)
  const manager = await context.newPage()
  await manager.addInitScript(() => sessionStorage.setItem('ais.role', 'c'))
  await manager.goto('/demo/tools')
  await button(manager, '撤销财务范围').click()
  await expect(button(manager, '恢复财务范围')).toBeVisible()
  await page.bringToFront()
  await expect(page.getByText('资料暂不可访问')).toBeVisible()
  await expect(page.locator('dialog[open],.tree,article')).toHaveCount(0)
  await button(page, '搜索知识').click()
  await expect(page.getByRole('combobox')).toHaveValue('')
  await page.getByRole('combobox').fill('报销')
  await expect(page.getByText('未找到相关文章')).toBeVisible()
  await page.getByRole('combobox').fill('演示')
  await expect(page.getByRole('listbox').getByRole('option')).toHaveCount(2)
  await expect(page.locator('body')).not.toContainText('财务指南')
  await manager.goto('/knowledge/office/D03/preview')
  await expect(manager.getByText('资料暂不可访问')).toBeVisible()
})
test('退出确认、选择身份及返回首页', async ({ page }) => {
  await page.goto('/home')
  await button(page, '用户菜单').click()
  await page.getByRole('menuitem', { name: '退出登录' }).click()
  await expect(button(page, '取消')).toBeFocused()
  await button(page, '退出').click()
  await expect(page.getByText('选择演示身份')).toBeVisible()
  await page.reload()
  await page.getByLabel('演示身份').selectOption('b')
  await button(page, '进入知识管理平台').click()
  await expect(page.locator('h1')).toContainText('阅读用户')
  await expect(page.locator('nav a')).toHaveCount(4)
})
