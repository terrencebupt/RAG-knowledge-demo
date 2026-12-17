import { expect, type Page } from '@playwright/test'
import { test } from '../localBrowser'
import { mkdir, writeFile } from 'node:fs/promises'
const output = 'artifacts/dev04/'
test.beforeAll(() => mkdir(output, { recursive: true }).then(() => {}))
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const input = (p: Page) => p.getByRole('combobox', { name: '搜索知识库文章' })
const dialog = (p: Page) => p.getByRole('dialog', { name: '全局知识库搜索' })
const options = (p: Page) => p.getByRole('listbox').getByRole('option')
const selected = (p: Page) => dialog(p).locator('[aria-selected=true]')
const open = async (p: Page) => {
  await button(p, '搜索知识').click()
  await expect(input(p)).toBeFocused()
}
async function home(p: Page) {
  await p.goto('/home')
  await expect(p.locator('.home-banner')).toBeVisible()
}
async function query(p: Page, text: string, n: number) {
  await input(p).fill(text)
  if (n) await expect(options(p)).toHaveCount(n)
  else await expect(p.getByText('未找到相关文章')).toBeVisible()
}
async function asReader(page: Page) {
  await page.addInitScript(() => sessionStorage.setItem('ais.role', 'b'))
  await home(page)
}
test('A01 根地址、品牌和首页回顶、刷新复位', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveURL(/\/home$/)
  await home(page)
  await page.setViewportSize({ width: 1280, height: 420 })
  await button(page, '展开').click()
  for (const control of [
    page.locator('.brand-block'),
    page.getByText('知识管理平台', { exact: true }),
    page.getByRole('link', { name: '首页', exact: true }),
  ]) {
    const main = page.locator('main')
    await main.evaluate((el) => (el.scrollTop = 100))
    await expect.poll(() => main.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
    await control.click()
    await expect(main).toHaveJSProperty('scrollTop', 0)
    await expect(button(page, '收起')).toBeVisible()
  }
  await open(page)
  await page.reload()
  await expect(button(page, '展开')).toBeVisible()
  await expect(dialog(page)).toHaveCount(0)
})
test('A02 鼠标、键盘收展与 11 项提示', async ({ page }) => {
  await home(page)
  for (let i = 0; i < 3; i++) {
    await button(page, '展开').click()
    await expect(page.locator('nav h3')).toHaveText(['概览', '知识消费', '知识生产', '知识治理'])
    await expect(page.locator('.rail')).toHaveCSS('width', '280px')
    await button(page, '收起').click()
  }
  await button(page, '用户菜单').focus()
  await page.keyboard.press('Tab')
  await expect(button(page, '展开')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(button(page, '收起')).toBeFocused()
  await page.keyboard.press('Space')
  await expect(button(page, '展开')).toBeFocused()
  await expect(page.locator('.rail')).toHaveCSS('width', '49px')
  const names = [
    '首页',
    '工作台',
    '智能体',
    '知识库',
    '知识加工',
    '知识健康分析',
    '知识资产分析',
    '模型消费分析',
    '反馈分析',
    '反馈明细',
    '问答明细',
  ]
  for (const [index, name] of names.entries()) {
    const item = page.locator('nav a').nth(index)
    await expect(item).toHaveAccessibleName(name)
    await item.hover()
    await expect(page.getByRole('tooltip')).toHaveText(name)
    await page.mouse.move(800, 600)
    await item.focus()
    await expect(page.getByRole('tooltip')).toHaveText(name)
    await item.blur()
    await expect(page.getByRole('tooltip')).toHaveCount(0)
  }
  await expect(page.locator('nav .active')).toHaveAttribute('aria-label', '首页')
})
test('A03 问候跨整点、午夜、空姓名和长姓名', async ({ page }) => {
  const date = (time: string) => new Date('2026-12-14T' + time + ':00+08:00')
  await page.clock.install({ time: date('04:58') })
  await page.clock.pauseAt(date('04:59'))
  await home(page)
  const hello = page.locator('.portal-home h1')
  for (const [time, before, after] of [
    ['04:59', '晚上', '早上'],
    ['10:59', '早上', '中午'],
    ['13:59', '中午', '下午'],
    ['17:59', '下午', '晚上'],
    ['23:59', '晚上', '晚上'],
  ]) {
    if (time !== '04:59')
      await page.clock.fastForward(date(time).getTime() - (await page.evaluate(() => Date.now())))
    await expect(hello).toHaveText(before + '好，演示用户')
    await page.clock.fastForward(60000)
    await expect(hello).toHaveText(after + '好，演示用户')
  }
  await expect(page.locator('header p')).toHaveText('今天也辛苦了 · 2026年12月15日 星期二')
  await page.clock.resume()
  for (const name of ['  ', '演示姓名'.repeat(60)]) {
    await page.evaluate(async (name) => {
      const db = await new Promise<IDBDatabase>((resolve) => {
        const r = indexedDB.open('ais-knowledge-demo')
        r.onsuccess = () => resolve(r.result)
      })
      const tx = db.transaction('meta', 'readwrite')
      const store = tx.objectStore('meta')
      const request = store.get('active')
      request.onsuccess = () =>
        store.put({ ...request.result, displayNames: { a: name } }, 'active')
      await new Promise((resolve) => (tx.oncomplete = resolve))
      db.close()
    }, name)
    await page.reload()
    await button(page, '展开').click()
    if (!name.trim()) {
      await expect(hello).toHaveText('你好')
      await expect(page.locator('.avatar')).toHaveText('访')
      await expect(page.locator('.account-name')).toContainText('访客')
    } else {
      await expect(hello).toHaveAttribute('title', '晚上好，' + name)
      for (const selector of ['.account-name', '.portal-home h1']) {
        const el = page.locator(selector)
        await expect(el).toHaveCSS('text-overflow', 'ellipsis')
        expect(await el.evaluate((e) => e.scrollWidth > e.clientWidth)).toBe(true)
      }
    }
  }
})
test('A04 两处空态、缺图保留占位和说明', async ({ page }) => {
  const coords = () =>
    page
      .locator('.portal-home img,.portal-home h2,.state-panel span')
      .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON()))
  await home(page)
  const expected = [await coords()]
  await button(page, '展开').click()
  expected.push(await coords())
  for (const file of ['banner', 'books']) {
    await page.route('**/' + file + '.svg', (r) =>
      r.fulfill({ contentType: 'image/svg+xml', body: '<svg' }),
    )
    await page.reload()
    await expect(page.locator('img[src="/' + file + '.svg"]')).toHaveCSS('visibility', 'hidden')
    for (let i = 0; i < 2; i++) {
      if (i) await button(page, '展开').click()
      await expect(page.locator('.state-panel span')).toHaveText(['暂无 Banner', '暂无推荐知识'])
      expect(await coords()).toEqual(expected[i])
    }
    await page.unroute('**/' + file + '.svg')
  }
})
test('A05.1–2 两种侧栏、快捷键、焦点和空面板', async ({ page, context }) => {
  await home(page)
  for (const wide of [false, true]) {
    if (wide) await button(page, '展开').click()
    await open(page)
    const box = await dialog(page).boundingBox()
    expect(box?.x).toBe(416)
    expect(box?.width).toBe(680)
    expect(Math.abs(box!.y - 51)).toBeLessThan(1)
    expect(Math.abs(box!.height - 208.6)).toBeLessThan(1)
    await expect(dialog(page)).toContainText('0/100')
    await expect(dialog(page)).toContainText('输入关键词，搜索全部知识库文章')
    await expect(dialog(page).locator('footer')).toContainText('新标签页')
    if (!wide) await page.screenshot({ path: output + 'guide.png' })
    await input(page).press('Meta+Enter')
    expect(context.pages()).toHaveLength(1)
    await page.keyboard.press('Escape')
    await expect(button(page, '搜索知识')).toBeFocused()
    const origin = button(page, wide ? '收起' : '展开')
    await origin.focus()
    for (const key of ['Meta+k', 'Control+k', 'Tab', 'Shift+Tab']) {
      await page.keyboard.press(key)
      await expect(input(page)).toBeFocused()
    }
    await page.mouse.click(1200, 650)
    await expect(origin).toBeFocused()
  }
})

test('A06.1 首尾选择、鼠标打开、返回与最近词', async ({ page }) => {
  await asReader(page)
  await verifyOpenAndReturn(page)
})
async function verifyOpenAndReturn(page: Page) {
  await open(page)
  await query(page, '报销', 2)
  await input(page).press('ArrowUp')
  await expect(selected(page)).toContainText('差旅报销流程')
  await input(page).press('ArrowDown')
  await input(page).press('ArrowDown')
  await expect(selected(page)).toContainText('报销附件清单')
  await input(page).press('Enter')
  await expect(page.locator('article h1')).toBeFocused()
  await expect(page.locator('article')).toContainText('行程单、费用凭证和申请说明')
  await expect(page.getByRole('tooltip')).toHaveCount(0)
  await page.screenshot({ path: output + 'preview.png' })
  await page.goBack()
  await expect(dialog(page)).toHaveCount(0)
  await open(page)
  await expect(input(page)).toHaveValue('报销')
  await expect(selected(page)).toContainText('报销附件清单')
  await options(page).first().click()
  await expect(page.locator('article h1')).toHaveText('差旅报销流程')
  await page.goBack()
  await open(page)
  await expect(selected(page)).toContainText('差旅报销流程')
  await input(page).press('Escape')
  await open(page)
  await expect(input(page)).toHaveValue('')
  await expect(dialog(page).locator('.history button')).toHaveCount(1)
  await button(page, '报销').click()
  await expect(selected(page)).toContainText('差旅报销流程')
  await page.reload()
  await expect(button(page, '展开')).toBeVisible()
  await expect(dialog(page)).toHaveCount(0)
  await open(page)
  await expect(dialog(page).locator('.history')).toHaveCount(0)
  await input(page).press('Escape')
}
test('A06.2 标题摘要、大小写、四条结果和滚动恢复', async ({ page }) => {
  await asReader(page)
  await open(page)
  await query(page, '票据', 1)
  await expect(selected(page)).toContainText('报销附件清单')
  await query(page, ' vpn ', 1)
  await expect(selected(page)).toContainText('VPN 使用指南')
  await query(page, '目的地', 0)
  await query(page, '演示', 4)
  await input(page).press('ArrowDown')
  await page.screenshot({
    path: output + 'results-masked.png',
    mask: [input(page)],
    maskColor: '#f4f4f5',
  })
  expect(Math.abs((await dialog(page).boundingBox())!.height - 531.4)).toBeLessThan(1)
  for (let i = 0; i < 4; i++) await input(page).press('ArrowDown')
  await expect(selected(page)).toContainText('会议室预约')
  const list = dialog(page).locator('.hits')
  const offset = await list.evaluate((el) => el.scrollTop)
  expect(offset).toBeGreaterThan(0)
  await input(page).press('Enter')
  await expect(page.locator('article h1')).toHaveText('会议室预约')
  await page.goBack()
  await open(page)
  await expect(selected(page)).toContainText('会议室预约')
  await expect(list).toHaveJSProperty('scrollTop', offset)
  await expect(input(page)).toBeFocused()
})
test('A06.3 合成输入、慢查询与关闭期间的过期响应', async ({ page }) => {
  await asReader(page)
  await open(page)
  await query(page, '报销', 2)
  const field = input(page)
  await field.dispatchEvent('compositionstart')
  await field.evaluate((el) => {
    const target = el as HTMLInputElement
    target.value = '会议'
    target.dispatchEvent(new InputEvent('input', { isComposing: true, bubbles: true }))
    for (const key of ['Enter', 'Escape'])
      target.dispatchEvent(new KeyboardEvent('keydown', { key, isComposing: true, bubbles: true }))
  })
  await expect(options(page)).toHaveCount(0)
  await expect(field).toBeFocused()
  await field.dispatchEvent('compositionend', { data: '会议' })
  await expect(selected(page)).toContainText('会议室预约')
  // Hold the first transaction completion in this isolated page.
  await page.evaluate(() => {
    const original = IDBTransaction.prototype.addEventListener
    IDBTransaction.prototype.addEventListener = new Proxy(original, {
      apply(target, tx, args) {
        if (args[0] === 'complete') {
          IDBTransaction.prototype.addEventListener = original
          const resolve = args[1]
          args[1] = (event: Event) => {
            document.addEventListener('resume-query', () => resolve.call(tx, event), { once: true })
            document.body.dataset.held = 'true'
          }
        }
        return Reflect.apply(target, tx, args)
      },
    })
  })
  await field.fill('报销')
  await expect(page.locator('body')).toHaveAttribute('data-held', 'true')
  await field.press('Enter')
  await query(page, '会议室', 1)
  await page.evaluate(() => document.dispatchEvent(new Event('resume-query')))
  await expect(selected(page)).toContainText('会议室预约')
  await field.fill('演示')
  await field.press('Escape')
  await page.waitForTimeout(250)
  await expect(page).toHaveURL(/home$/)
  await expect(dialog(page)).toHaveCount(0)
})
test('A07.1 空白、无匹配、清空和重查', async ({ page }) => {
  await asReader(page)
  await verifyEmptyAndRetry(page)
})
async function verifyEmptyAndRetry(page: Page) {
  await open(page)
  await input(page).fill('   ')
  await expect(dialog(page)).toContainText('3/100')
  await expect(dialog(page)).toContainText('输入关键词')
  await query(page, '火星差旅XYZ', 0)
  await expect(dialog(page)).toContainText('没有与「火星差旅XYZ」匹配的结果')
  expect((await dialog(page).boundingBox())?.height).toBe(250)
  await input(page).press('Enter')
  await button(page, '清空搜索').click()
  await expect(dialog(page)).toContainText('0/100')
  await query(page, '报销', 2)
  await page.reload()
  await expect(button(page, '展开')).toBeVisible()
  await expect(dialog(page)).toHaveCount(0)
}
test('A07.2 组合表情、截断与纯文本回显', async ({ page }) => {
  await asReader(page)
  await open(page)
  const full = '甲'.repeat(99) + '👩‍💻'
  await page.keyboard.insertText(full)
  await expect(dialog(page)).toContainText('100/100')
  await page.keyboard.insertText('乙')
  await expect(input(page)).toHaveValue(full)
  await expect(dialog(page).getByRole('alert')).toHaveText('最多输入 100 个字符')
  await input(page).press('Backspace')
  await expect(dialog(page)).toContainText('99/100')
  await expect(dialog(page).getByRole('alert')).toHaveCount(0)
  await query(page, '<b>标签</b>', 0)
  await expect(dialog(page)).toContainText('「<b>标签</b>」')
})
test('A07.3 列表失败重试，空正文返回且不记入历史', async ({ page }) => {
  await asReader(page)
  await open(page)
  await page.evaluate(() => {
    const method = IDBDatabase.prototype.transaction
    IDBDatabase.prototype.transaction = function () {
      IDBDatabase.prototype.transaction = method
      throw new DOMException('测试读取异常', 'UnknownError')
    }
  })
  await input(page).fill('报销')
  await expect(dialog(page)).toContainText('暂时无法读取演示文章')
  await expect(input(page)).toHaveValue('报销')
  await button(page, '重试').click()
  await expect(options(page)).toHaveCount(2)
  await page.route('**/articles/D02.json', (r) => r.fulfill({ json: { id: 'D02', body: '   ' } }))
  await options(page).nth(1).click()
  await expect(page.getByText('文章暂时无法打开')).toBeVisible()
  await expect(page.locator('article')).toHaveCount(0)
  await page.goBack()
  await open(page)
  await expect(selected(page)).toContainText('报销附件清单')
  await button(page, '清空搜索').click()
  await expect(dialog(page).locator('.history')).toHaveCount(0)
  await query(page, '报销', 2)
  await options(page).first().click()
  await expect(page.locator('article h1')).toHaveText('差旅报销流程')
})

test('T08–10 工作台、组合回车、独立会话确认与弹窗拦截', async ({ page, context }) => {
  await asReader(page)
  await button(page, '展开').click()
  await page.getByRole('link', { name: '工作台', exact: true }).click()
  await open(page)
  await query(page, ' 报销 ', 2)
  await input(page).press('ArrowDown')
  for (const key of ['Meta+Enter', 'Control+Enter']) {
    const popup = page.waitForEvent('popup')
    await input(page).press(key)
    const child = await popup
    await expect(child.locator('article h1')).toHaveText('报销附件清单')
    await expect(child).toHaveURL(/finance\/D02\/preview$/)
    expect(context.pages()).toHaveLength(2)
    expect(
      await child.evaluate(() => [
        window.opener === null,
        sessionStorage.getItem('ais.role'),
        sessionStorage.getItem('ais.articleTicket'),
        sessionStorage.getItem('ais.sidebar.b'),
      ]),
    ).toEqual([true, 'b', null, null])
    await child.close()
    await expect(selected(page)).toContainText('报销附件清单')
  }
  await expect(page).toHaveURL(/workbench$/)
  await input(page).press('Escape')
  await open(page)
  await expect(dialog(page).locator('.history button')).toHaveText(['报销'])
  await button(page, '报销').click()
  await expect(selected(page)).toContainText('差旅报销流程')
  await input(page).press('ArrowDown')
  await page.evaluate(() => {
    window.open = () => null
  })
  await input(page).press('Meta+Enter')
  await expect(dialog(page)).toContainText('未能打开新标签页')
  await expect(selected(page)).toContainText('报销附件清单')
  await input(page).press('Enter')
  await expect(page.locator('article h1')).toHaveText('报销附件清单')
  await page.goBack()
  await expect(page).toHaveURL(/workbench$/)
  await open(page)
  await expect(selected(page)).toContainText('报销附件清单')
  await expect(dialog(page).getByRole('alert')).toHaveCount(0)
})
test('A09 四视口收展下的长结果、长正文和返回', async ({ page, browser }) => {
  await home(page)
  await page.route('**/articles/D04.json', (r) =>
    r.fulfill({ json: { id: 'D04', body: '会议室预约演示段落。\n'.repeat(130) } }),
  )
  const results = []
  for (const [width, height] of [
    [1280, 720],
    [1440, 900],
    [1512, 729],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height })
    for (const wide of [false, true]) {
      const rail = wide ? 280 : 49
      const banner = await page.locator('.home-banner').boundingBox()
      const measured = [
        (await page.locator('.rail').boundingBox())!.width,
        banner!.x,
        banner!.y,
        banner!.width,
        banner!.height,
        (await page.locator('.portal-home h2').boundingBox())!.y,
      ]
      const targetHeight = Math.min((width - rail - 48) / 5, 320)
      const expected = [rail, rail + 24, 80, width - rail - 48, targetHeight, 114 + targetHeight]
      const delta = Math.max(...expected.map((v, i) => Math.abs(v - measured[i])))
      expect(delta).toBeLessThanOrEqual(4)
      await expect(button(page, '用户菜单')).toBeInViewport()
      await page.locator('nav a').last().scrollIntoViewIfNeeded()
      await expect(page.locator('nav a').last()).toBeInViewport()
      await open(page)
      await query(page, '演示', 4)
      for (let i = 0; i < 3; i++) await input(page).press('ArrowDown')
      await expect(selected(page)).toBeInViewport({ ratio: 0.99 })
      const offset = await dialog(page)
        .locator('.hits')
        .evaluate((el) => el.scrollTop)
      await expect(dialog(page).locator('footer')).toBeInViewport()
      await input(page).press('Enter')
      const article = page.locator('article')
      await expect(article).toBeVisible()
      const scroll = await page.locator('main').evaluate((el) => {
        el.scrollTop = el.scrollHeight
        return el.scrollTop
      })
      expect(scroll).toBeGreaterThan(0)
      expect(
        await page.evaluate(() =>
          [document.documentElement, document.querySelector('main')!].some(
            (e) => e.scrollWidth > e.clientWidth,
          ),
        ),
      ).toBe(false)
      await open(page)
      await input(page).press('Escape')
      await expect(page.locator('main')).toHaveJSProperty('scrollTop', scroll)
      await page.goBack()
      await open(page)
      await expect(selected(page)).toContainText('会议室预约')
      await expect(dialog(page).locator('.hits')).toHaveJSProperty('scrollTop', offset)
      await input(page).press('Escape')
      results.push({
        width,
        height,
        wide,
        measured,
        maxDelta: +delta.toFixed(4),
        listScroll: offset,
        articleScroll: scroll,
      })
      await button(page, wide ? '收起' : '展开').click()
    }
  }
  await writeFile(
    output + 'geometry.json',
    JSON.stringify({ chrome: browser.version(), results }, null, 2),
  )
})

test('新标签正文失败、重试确认和来源历史隔离', async ({ page, context }) => {
  await asReader(page)
  await open(page)
  await query(page, '票据', 1)
  await context.route(
    '**/articles/D02.json',
    (r) => r.fulfill({ json: { id: 'D01', body: '错配正文' } }),
    { times: 1 },
  )
  const popup = page.waitForEvent('popup')
  await input(page).press('Control+Enter')
  const child = await popup
  await expect(child.getByText('文章暂时无法打开')).toBeVisible()
  await expect(child.getByText('错配正文')).toHaveCount(0)
  await button(page, '清空搜索').click()
  await expect(dialog(page).locator('.history')).toHaveCount(0)
  await button(child, '重试').click()
  await expect(child.locator('article h1')).toHaveText('报销附件清单')
  await expect(dialog(page).locator('.history button')).toHaveText(['票据'])
  await open(child)
  await expect(dialog(child).locator('.history')).toHaveCount(0)
  await child.close()
  const saved = await page.evaluate(() =>
    JSON.stringify([sessionStorage, localStorage, history.state, location.href]),
  )
  expect(saved).not.toContain('票据')
})
test('连续跨文章跳转后，分别返回对应搜索来源', async ({ page }) => {
  await asReader(page)
  await open(page)
  await query(page, '报销', 2)
  await options(page).last().click()
  await expect(page.locator('article h1')).toHaveText('报销附件清单')
  await open(page)
  await query(page, 'vpn', 1)
  await input(page).press('Enter')
  await expect(page.locator('article h1')).toHaveText('VPN 使用指南')
  await page.goBack()
  await expect(page.locator('article h1')).toHaveText('报销附件清单')
  await open(page)
  await expect(input(page)).toHaveValue('vpn')
  await input(page).press('Escape')
  await page.goBack()
  await open(page)
  await expect(input(page)).toHaveValue('报销')
  await expect(selected(page)).toContainText('报销附件清单')
  await button(page, '清空搜索').click()
  await expect(dialog(page).locator('.history button')).toHaveText(['vpn', '报销'])
})

if (process.env.AIS_HOME_BUNDLE) {
  test('A10 独立包两轮搜索与刷新复位', async ({ page }) => {
    await asReader(page)
    for (let i = 0; i < 2; i++) {
      await verifyOpenAndReturn(page)
      await verifyEmptyAndRetry(page)
    }
  })
}
