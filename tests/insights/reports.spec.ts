import { recoverDemo } from '../recoverDemo'
import { test } from '../localBrowser'
import { expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { strFromU8, unzipSync } from 'fflate'
const asset = '/operation/knowledge-assets',
  sample = asset + '?group=统计样例',
  monitor = '/operation/model-monitor'
const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const click = (p: Page, name: string) => btn(p, name).click({ timeout: 4000 })
const cards = (p: Page, values: string[]) =>
  expect(p.locator('.op-cards .metric')).toHaveText(values)
const shot = (p: Page, n: string) => p.screenshot({ path: 'artifacts/dev15/' + n + '.png' })
const dialog = (p: Page) => p.getByRole('dialog')
const models = (p: Page) => p.getByRole('region', { name: '模型调用统计' })
const details = (p: Page) => p.getByRole('region', { name: '调用明细' })
async function exportSheet(p: Page, name: string) {
  await click(p, '导出' + name)
  await p.getByLabel('模拟本次生成失败').check()
  await click(p, '确认生成')
  await expect(dialog(p)).toContainText('生成失败')
  await click(p, '确认生成')
  const event = p.waitForEvent('download')
  await click(p, '领取文件')
  return strFromU8(
    unzipSync(await readFile(await (await event).path()))['xl/worksheets/sheet1.xml'],
  )
}
test('GO01 四档桌面布局，卡片和宽表在内容区内', async ({ page: p }) => {
  for (const path of [sample, monitor]) {
    await p.goto(path)
    await expect(p.locator('.metric').first()).toBeVisible()
    for (const [width, height] of [
      [1512, 785],
      [1512, 729],
      [1280, 720],
      [1440, 900],
      [1920, 1080],
    ]) {
      await p.setViewportSize({ width, height })
      if (height === 785) {
        expect(Math.round((await p.locator('.insights').boundingBox())!.x)).toBe(165)
        await shot(p, path === sample ? 'assets' : 'monitor')
      }
      expect(
        await p.locator('.shell-body').evaluate((e) => e.scrollWidth <= e.clientWidth),
      ).toBeTruthy()
    }
  }
})
test('V16–18 并计一次引用、预览切换、返回与库访问', async ({ page: p }) => {
  await p.goto(sample)
  await cards(p, ['4', '4', '2', '50%'])
  const x = p.locator('.split table').last().locator('tbody tr').first()
  await expect(x.locator('td').nth(2)).toHaveText('3')
  await expect(x.locator('td').last()).toHaveText('1')
  await click(p, '查看人数')
  await click(p, '本周')
  await p.getByRole('link', { name: '出差样例甲' }).click()
  await expect(p.locator('canvas')).toBeVisible()
  await click(p, 'Markdown')
  await click(p, '源文件')
  await p.goBack()
  await expect(x.locator('td').nth(2)).toHaveText('4')
  await expect(p.locator('.insights')).toContainText('本周去重 2 人 · 5 次')
  await p.getByRole('link', { name: '差旅制度库' }).click()
  await expect(p).toHaveURL(/knowledge\/A\/home/)
  await expect(p.locator('.library-tree')).toContainText('差旅制度库')
  await expect(p.locator('main .kb')).toBeVisible()
  await p.goBack()
  await expect(
    p.locator('.split table').first().locator('tbody tr').first().locator('td').nth(2),
  ).toHaveText('1')
  await p.goto(asset)
  await click(p, '查看人数')
  await expect(p.locator('.trends')).toContainText('去重 0 人')
})
test('V19–24 两个独立周期、人员明细、增长、失败保留和样例隔离', async ({ page: p }) => {
  await p.goto(sample)
  await click(p, '本周')
  await expect(p.locator('.trends')).toContainText('本周去重 2 人 · 3 次')
  await click(p, '查看人数')
  await expect(p.locator('.trends')).toContainText('本周去重 2 人 · 4 次')
  await expect(
    p.locator('.trends .grid-scroll').last().locator('tbody tr td:nth-child(4)'),
  ).toHaveText(['3', '1'])
  await p.getByLabel('增长开始日期').fill('2026-12-14')
  await click(p, '查询')
  await expect(p.locator('.insights')).toContainText('文档 期初 3，新增 1')
  await p.getByText('知识资产增长趋势').scrollIntoViewIfNeeded()
  await shot(p, 'trend')
  const xml = await exportSheet(p, '人员明细')
  expect(xml.match(/<row /g)).toHaveLength(3)
  expect(xml).toContain('EMP-001')
  expect(xml).not.toContain('甲 · 维护者')
  await click(p, '今日')
  await expect(p.locator('.trends')).toContainText('今日去重 2 人 · 2 次')
  await expect(p.getByLabel('增长开始日期')).toHaveValue('2026-12-14')
  const time = p.locator('.insights header .caption').first()
  const previous = await time.innerText()
  await p.getByLabel('模拟本次刷新失败').check()
  await click(p, '刷新统计')
  await expect(p.getByRole('alert')).toContainText('保留上次成功结果')
  await expect(time).toHaveText(previous)
  await click(p, '重试')
  await expect(p.getByRole('alert')).toHaveCount(0)
  for (const [g, values] of [
    ['新增草稿', ['4', '5', '2', '50%']],
    ['归档 B', ['3', '2', '1', '50%']],
    ['恢复 B', ['4', '4', '2', '50%']],
    ['归档后删除 Y', ['4', '3', '1', '33.33%']],
    ['无生效文档', ['4', '4', '0', '—']],
  ] as const) {
    await p.getByLabel('数据范围').selectOption(g)
    await cards(p, [...values])
  }
})
test('V25–28 周期、空数据、已知用量和分布范围', async ({ page: p }) => {
  await p.goto(monitor)
  await cards(p, ['400', '4', '300', '1'])
  await expect(p.locator('.legend strong')).toHaveText(['75%', '20%', '5%'])
  for (const [name, tokens] of [
    ['Embedding', '80'],
    ['Rerank', '20'],
    ['其它', ''],
  ]) {
    await click(p, name)
    if (tokens) await expect(p.locator('.donut b')).toHaveText(tokens)
    else await expect(p.locator('.distribution')).toHaveCount(0)
    await expect(models(p)).toContainText('共 3 条')
    await expect(details(p)).toContainText('共 4 条')
  }
  await click(p, '今日')
  await cards(p, ['400', '3', '300', '0'])
  for (const day of ['14', '13']) {
    for (const label of ['开始日期', '结束日期']) await p.getByLabel(label).fill('2026-12-' + day)
    await p.locator('.controls button.solid').click()
    await cards(p, day === '14' ? ['0', '1', '300', '1'] : ['0', '0', '—', '0'])
  }
  await expect(btn(p, '导出调用明细')).toBeDisabled()
  await p.getByLabel('数据范围').selectOption('缺测样例')
  await cards(p, ['100', '5', '300', '1'])
  await expect(p.locator('.op-cards')).toContainText('部分缺失')
})
test('V30–32 独立检索、抽屉、高级条件取消、分币与文件', async ({ page: p }) => {
  await p.goto(monitor)
  const code = p.getByPlaceholder('搜索模型 Code'),
    name = p.getByPlaceholder('搜索模型名称')
  const check = async (a: number, b: number) => {
    await expect(models(p)).toContainText('共 ' + a + ' 条')
    await expect(details(p)).toContainText('共 ' + b + ' 条')
  }
  await check(3, 4)
  await expect(details(p)).toContainText('合计 0.15 元')
  await code.fill('无匹配')
  await code.press('Enter')
  await check(0, 4)
  await name.fill('无匹配')
  await name.press('Enter')
  await check(0, 0)
  await code.clear()
  await check(0, 0)
  await code.press('Enter')
  await check(3, 0)
  await name.clear()
  await name.press('Enter')
  await check(3, 4)
  await code.fill('l')
  await code.press('Enter')
  await expect(models(p).locator('tbody tr td')).toHaveText([
    'L',
    '生成丙',
    'LLM',
    '2',
    '1',
    '300',
    '500',
  ])
  await click(p, '高级搜索')
  await p.getByLabel('消息 ID').fill('M1')
  await click(p, '取消')
  await click(p, '高级搜索')
  await expect(p.getByLabel('消息 ID')).toHaveValue('')
  await p.getByLabel('消息 ID').fill('M1')
  await p.getByLabel('消息 ID').press('Enter')
  await check(1, 3)
  await p.locator('.bar').first().click()
  await expect(dialog(p).locator('tbody tr')).toHaveCount(3)
  await shot(p, 'calls')
  await p.keyboard.press('Escape')
  await check(1, 3)
  const xml = await exportSheet(p, '调用明细')
  expect(xml.match(/<row /g)).toHaveLength(4)
  expect(xml).toContain('0.12')
  expect(xml).not.toContain('M2')
})
test('V29、V33 前五、两表翻页、单表失败重试、跨页导出', async ({ page: p }) => {
  await p.goto(monitor + '?group=分页样例')
  await expect(p.locator('.bar')).toHaveCount(5)
  await models(p).getByText('下一页').click()
  await expect(models(p)).toContainText('2 / 2')
  await details(p).getByText('下一页').click()
  await p.getByLabel('模拟下次明细表查询失败').check()
  await details(p).getByText('查询', { exact: true }).click()
  await expect(details(p)).toContainText('明细表读取失败')
  await expect(models(p)).toContainText('2 / 2')
  await click(p, '重试明细表')
  await expect(details(p)).toContainText('1 / 3')
  await details(p).getByText('下一页').click()
  await expect(details(p)).toContainText('2 / 3')
  const xml = await exportSheet(p, '调用明细')
  expect(xml.match(/<row /g)).toHaveLength(27)
  await click(p, '今日')
  await expect(models(p)).toContainText('1 / 2')
  await expect(details(p)).toContainText('1 / 3')
})
test('V30 丙可见 G 用量，无金额和 H 调用，后台身份不能直达', async ({ page: p }) => {
  await p.goto('/home')
  await p.evaluate(() => sessionStorage.setItem('ais.role', 'editor'))
  await p.goto(monitor)
  await cards(p, ['400', '3', '300', '0'])
  await expect(p.locator('.insights')).not.toContainText('金额')
  await expect(p.locator('.insights')).not.toContainText('办公助手')
  await details(p).getByRole('button', { name: '详情' }).first().click()
  await expect(dialog(p)).not.toContainText('金额')
  await p.keyboard.press('Escape')
  const xml = await exportSheet(p, '调用明细')
  expect(xml).not.toMatch(/金额|0\.12|M2/)
  await p.goto(asset)
  await expect(p.locator('.metric').first()).toBeVisible()
  await expect(btn(p, '导出人员明细')).toHaveCount(0)
  await p.evaluate(() => sessionStorage.setItem('ais.role', 'c'))
  await p.goto(monitor)
  await expect(p.locator('main')).toContainText('资料暂不可访问')
})
test('V56 问答 Q1 → M1 调用集合与后退恢复', async ({ page: p }) => {
  await p.goto('/operation/history?sample=统计样例')
  await p.locator('tbody tr').filter({ hasText: 'Q1' }).getByText('详情').click()
  await dialog(p).locator('summary').click()
  await p.getByText('核对模型调用明细').click()
  await expect(details(p)).toContainText('共 3 条')
  await expect(details(p)).not.toContainText('M2')
  await expect(models(p)).toContainText('共 3 条')
  await p.goBack()
  await expect(dialog(p)).toContainText('回答 Q1')
})
test('V59 J04 实际发布 v2 → 唯一 C5 → 提交验收 → 重算', async ({ page: p }) => {
  await recoverDemo(p)
  const stats = async (updated: boolean) => {
    await p.goto(sample)
    await cards(p, ['4', '4', '2', '50%'])
    await p.goto(monitor)
    await cards(p, updated ? ['450', '5', '280', '1'] : ['400', '4', '300', '1'])
    await expect(details(p)).toContainText(updated ? '0.16 元' : '0.15 元')
    if (updated) {
      await expect(details(p).locator('tbody tr').filter({ hasText: 'C5' })).toHaveCount(1)
      await expect(p.locator('.insights')).toContainText('未归属应用 · 50 Token')
    }
  }
  await stats(false)
  await p.goto('/knowledge/A/X/preview')
  await click(p, '历史版本')
  await click(p, '更新文件')
  await click(p, 'TXT')
  await p.getByLabel('版本描述').fill('J04')
  await click(p, '确认更新')
  await expect(p.locator('.status')).toContainText('处理完成', { timeout: 12000 })
  await stats(true)
  await shot(p, 'j04')
  const health = '/knowledge/A/health'
  await p.goto(health + '/issues')
  await click(p, '检索可用性')
  await p.getByPlaceholder('处理说明或原因').fill('已核对 X v2')
  await click(p, '提交处理')
  await click(p, '复检')
  await click(p, '验收通过')
  await expect(dialog(p).locator('.pill')).toHaveText('已关闭')
  await click(p, '关闭')
  await p.goto(health)
  await expect(p.locator('main')).toContainText('72.0')
  await click(p, '调整权重')
  await click(p, '保存')
  await click(p, '确认重算')
  await expect(p.locator('main')).toContainText('82.0')
  await p.goto('/knowledge-health/analytics?group=评分组')
  await expect(p.locator('.stat .metric')).toHaveText(['4', '56.7', '66.67%', '1'])
  await stats(true)
  await p.reload()
  await cards(p, ['450', '5', '280', '1'])
})
test('V18 本地阅读按事件、重新打开与文档点赞及收藏', async ({ page: p }) => {
  for (let n = 1; n <= 2; n++) {
    await p.goto('/knowledge/A/X/preview')
    await expect(p.locator('canvas')).toBeVisible()
    if (n === 1) {
      await click(p, '文档点赞')
      await expect(btn(p, '文档点赞')).toHaveAttribute('aria-pressed', 'true')
      await click(p, '收藏')
      await expect(btn(p, '收藏')).toHaveAttribute('aria-pressed', 'true')
    }
    await p.goto(asset)
    const cells = p.locator('.split table').last().locator('tbody tr').first().locator('td')
    await expect(cells.nth(0)).toHaveText('出差样例甲')
    await expect(cells.nth(2)).toHaveText(String(n))
    await expect(cells.nth(3)).toHaveText('1')
    await expect(cells.nth(4)).toHaveText('1')
    await click(p, '查看人数')
    await expect(p.locator('.trends')).toContainText('全年去重 1 人 · ' + n + ' 次')
  }
})
test('V60 六页切换、重新加载、切换角色、跨标签取消和确认复位', async ({ page: p }) => {
  const feedback = '/operation/feedback?sample=统计样例'
  await p.goto(feedback)
  await p.locator('tbody tr').filter({ hasText: 'F2' }).getByText('详情').click()
  await click(p, '领取')
  await click(p, '确认领取')
  await cards(p, ['3', '1', '2', '0'])
  for (const path of [
    '/knowledge-health/analytics?group=评分组',
    sample,
    monitor,
    '/operation/feedback-analysis?sample=统计样例',
    feedback,
    '/operation/history?sample=统计样例',
  ]) {
    await p.goto(path)
    await expect(p.locator('.metric').first()).toBeVisible()
    await p.reload()
    await expect(p.locator('.metric').first()).toBeVisible()
  }
  await p.evaluate(() => sessionStorage.setItem('ais.role', 'editor'))
  await p.goto(monitor)
  await cards(p, ['400', '3', '300', '0'])
  await p.evaluate(() => sessionStorage.setItem('ais.role', 'a'))
  await p.goto(feedback)
  await cards(p, ['3', '1', '2', '0'])
  const admin = await p.context().newPage()
  await admin.goto('/demo/workspace')
  admin.once('dialog', (d) => d.dismiss())
  await click(admin, '复位')
  await p.reload()
  await cards(p, ['3', '1', '2', '0'])
  admin.once('dialog', (d) => d.accept())
  await click(admin, '复位')
  await expect(p).toHaveURL(/\/home$/)
  await p.goto(feedback)
  await cards(p, ['3', '1', '2', '1'])
})
