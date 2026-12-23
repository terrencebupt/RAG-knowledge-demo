import { expect, type Page } from '@playwright/test'
import { test } from '../localBrowser'
const go = (p: Page, path: string) => p.goto('/knowledge/' + path)
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const shot = (p: Page, name: string) =>
  p.screenshot({ path: 'artifacts/kb-review/' + name + '.png' })
const sections = [
  'AIS 开放接口文档',
  '知识检索',
  '知识库接入 Dify',
  '绑定知识库 API',
  '创建知识库',
  '检索召回测试',
  '错误编码',
  'HTTP 状态码',
  '业务编码',
]

test('K36 接口文档目录联动、字段、同码异义、复制及本库 ID', async ({ page: p }) => {
  await p.addInitScript(() =>
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (value: string) => {
          document.body.dataset.copied = value
        },
      },
    }),
  )
  await p.setViewportSize({ width: 1512, height: 785 })
  await go(p, 'A/open-api')
  const nav = p.getByRole('navigation', { name: '接口文档目录' })
  await expect(nav.getByRole('button')).toHaveText(sections)
  await shot(p, 'api')
  const doc = p.getByRole('article', { name: '开放接口说明' })
  for (const name of sections) {
    const entry = nav.getByRole('button', { name, exact: true })
    await entry.click()
    await expect(doc.getByRole('heading', { name, exact: true })).toBeInViewport()
    await expect(entry).toHaveAttribute('aria-current', 'location')
    if (name === '业务编码') await shot(p, 'codes')
  }
  const tables = doc.getByRole('table')
  for (const [i, n] of [2, 9, 7, 14].entries())
    await expect(tables.nth(i).locator('tbody tr')).toHaveCount(n)
  for (const code of ['429', '8407'])
    await expect(doc.getByRole('cell', { name: code, exact: true })).toHaveCount(2)
  await button(p, '回到顶部').click()
  await expect(doc.locator('#api-intro')).toBeInViewport()
  await button(p, '复制完整请求地址').click()
  await expect(p.locator('body')).toHaveAttribute(
    'data-copied',
    'https://ais.example.invalid/openapi/paas/v1/knowledge/retrieval',
  )
  await button(p, '复制请求参数').click()
  const request = JSON.parse((await p.locator('body').getAttribute('data-copied'))!)
  expect(Object.keys(request)).toHaveLength(9)
  expect(request.containerId).toEqual(['sample-library'])
  const result = JSON.parse(await doc.locator('pre').innerText())
  expect(Object.keys(result.data.paragraphs[0])).toHaveLength(14)
  await button(p, '复制本地知识库 ID').click()
  await expect(p.locator('body')).toHaveAttribute('data-copied', 'A')
  await go(p, 'S/open-api')
  await expect(nav.getByRole('button')).toHaveText(sections)
  await button(p, '复制本地知识库 ID').click()
  await expect(p.locator('body')).toHaveAttribute('data-copied', 'S')
  await p.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }))
  await button(p, '复制检索接口').click()
  await expect(doc.getByRole('textbox')).toHaveValue('POST /openapi/paas/v1/knowledge/retrieval')
  await p.setViewportSize({ width: 1280, height: 720 })
  await button(p, '业务编码').click()
  await expect(doc.locator('#api-codes')).toBeInViewport()
  expect(await doc.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBeTruthy()
})
test('K34–35 调试参数、提示词插入与本标签发布隔离', async ({ page: p, context }) => {
  await go(p, 'A/debug')
  const limit = p.getByLabel('召回量')
  await p.getByLabel('调节候选条数').press('End')
  await expect(limit).toHaveValue('200')
  await button(p, '问答调试').click()
  await limit.fill('201')
  await button(p, '发布配置').click()
  await expect(p.getByRole('alert')).toContainText('1 到 200')
  await limit.fill('42')
  await p.getByLabel('邻近片数').fill('1')
  const prompt = p.getByLabel('编写 Prompt')
  await prompt.fill('资料：')
  await button(p, '${context}').click()
  await button(p, '${question}').click()
  await expect(prompt).toHaveValue('资料：${context}${question}')
  await button(p, '发布配置').click()
  await expect(p.locator('.console')).toContainText('已发布')
  await p.reload()
  await expect(limit).toHaveValue('42')
  await button(p, '问答调试').click()
  await expect(prompt).toHaveValue('资料：${context}${question}')
  await expect(p.getByLabel('邻近片数')).toHaveValue('1')
  await button(p, '本次归档要交什么？').click()
  await p.getByLabel('深度思考').check()
  await button(p, '发送').click()
  await p.locator('.result > details summary').click()
  await expect(p.locator('.result > details p')).toContainText('本次归档需交')
  await expect(p.locator('.result > details p')).toContainText('本次归档要交什么？')
  await expect(p.locator('.result')).toContainText('深度思考模拟')
  const evidence = p.locator('.result section').first()
  await expect(evidence.locator('details p')).toContainText('归档要求')
  await expect(evidence.locator(':scope > p')).not.toContainText('归档要求')
  await shot(p, 'debug')
  await button(p, '收起参数面板').click()
  await expect(limit).toBeHidden()
  await button(p, '展开参数面板').click()
  await expect(limit).toHaveValue('42')
  const q = await context.newPage()
  await go(q, 'A/debug')
  await expect(q.getByLabel('召回量')).toHaveValue('20')
  await go(p, 'S/debug')
  await expect(limit).toHaveValue('20')
  await button(p, '问答调试').click()
  await expect(p.getByLabel('邻近片数')).toHaveCount(0)
})
test('K07、K23 快捷入口和选择范围按本页生效', async ({ page: p }) => {
  await go(p, 'A/home')
  await expect(p.locator('.tiles button')).toHaveCount(4)
  await button(p, '模板库').click()
  await expect(p.getByRole('dialog')).toContainText('模板')
  await p.keyboard.press('Escape')
  await button(p, '新建空白文档').click()
  await expect(p.getByLabel('文档标题', { exact: true })).toBeVisible()
  await go(p, 'A/home')
  await button(p, '上传文件').click()
  await expect(p.getByRole('dialog')).toContainText('上传')
  await p.keyboard.press('Escape')
  await button(p, '选择范围').click()
  await button(p, '只选文件夹').click()
  const checked = p.locator('.folder-table tbody input:checked')
  const count = await checked.count()
  expect(count).toBeGreaterThan(0)
  await button(p, '选择范围').click()
  await button(p, '反选本页').click()
  await expect(checked).toHaveCount(10 - count)
  await go(p, 'S/home')
  await expect(button(p, '创建结构表')).toBeVisible()
  await expect(button(p, '上传文件')).toHaveCount(0)
})
test('K38 解析说明、分块边界与单库报告返回', async ({ page: p }) => {
  await go(p, 'A/analyze')
  await p.getByText('文件格式与解析方式').click()
  await expect(p.locator('.formats')).toContainText('配套样例')
  await p.getByLabel('调整每块字符数').press('End')
  await expect(p.getByLabel('分块长度', { exact: true })).toHaveValue('4000')
  await p.getByLabel('调整相邻块重复字符数').press('End')
  await expect(p.getByLabel('重叠长度', { exact: true })).toHaveValue('3999')
  for (const [path, count] of [
    ['analysis/visits', 5],
    ['health', 4],
  ] as const) {
    await go(p, 'A/' + path)
    await expect(p.locator('.report nav a')).toHaveCount(count)
    await expect(p.locator('.report nav .router-link-exact-active')).toHaveCount(1)
    if (count === 5) {
      await button(p, '刷新统计').click()
      await shot(p, 'analysis')
    }
    await p.getByRole('link', { name: '返回知识库' }).click()
    await expect(p).toHaveURL(/knowledge\/A\/home$/)
  }
})

test('K07、K36 窄屏展开全局栏后快捷入口对齐，参数类型保持完整', async ({ page: p }) => {
  await p.setViewportSize({ width: 1280, height: 720 })
  await go(p, 'A/home')
  const toggle = p.locator('.rail-toggle')
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click()
  await expect(p.locator('.rail')).toHaveCSS('width', '280px')
  const tiles = p.locator('.tiles button')
  await expect(tiles).toHaveCount(4)
  expect(
    await tiles.evaluateAll(
      (nodes) => new Set(nodes.map((node) => node.getBoundingClientRect().top)).size,
    ),
  ).toBe(1)
  await p.getByRole('link', { name: 'API 接口', exact: true }).click()
  const headers = p.locator('.api-page table').first()
  await expect(headers.getByText('string').first()).toHaveCSS('white-space', 'nowrap')
  expect(await headers.evaluate((el) => el.scrollWidth <= el.parentElement!.clientWidth + 1)).toBe(
    true,
  )
  await button(p, '业务编码').click()
  await expect(p.locator('#api-codes')).toBeInViewport()
  await shot(p, 'narrow')
})
