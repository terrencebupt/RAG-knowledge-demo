import { recoverDemo } from '../recoverDemo'
import { expect, type Page } from '@playwright/test'
import { seedStudio } from '../../src/domain/pipeline'
import { test } from '../localBrowser'
const url = '/knowledge-production/processing/runs'
const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const click = (p: Page, name: string) => btn(p, name).click({ timeout: 3500 })
const detail = (p: Page) => p.getByRole('dialog').last()
const shot = (p: Page, name: string) => p.screenshot({ path: 'artifacts/dev10/' + name + '.png' })
const rows = (p: Page) => p.locator('tbody tr')
async function counts(p: Page) {
  return p.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const r = indexedDB.open('ais-knowledge-demo')
      r.onsuccess = () => resolve(r.result)
    })
    const stores = ['versions', 'files', 'chunks', 'receipts']
    const t = db.transaction(stores)
    const values = await Promise.all(
      stores.map(
        (name) =>
          new Promise<number>((resolve) => {
            const r = t.objectStore(name).count()
            r.onsuccess = () => resolve(r.result)
          }),
      ),
    )
    db.close()
    return values
  })
}
async function search(p: Page, term: string) {
  await btn(p, '搜索知识').click()
  await p.getByRole('combobox', { name: '搜索知识库文章' }).fill(term)
}

async function receive(p: Page, scenario = '正常') {
  await p.goto('/flow')
  await click(p, '触发样例')
  await click(p, '选择样例 X')
  await p.getByLabel('运行场景').selectOption(scenario)
  await click(p, '确认接收')
  await expect(detail(p)).toContainText('已接收 RUN-')
  await detail(p).getByRole('link').click()
  await expect(rows(p)).toHaveCount(6)
  await btn(p, '查看详情').first().click()
}
async function again(p: Page, button = '重试') {
  await click(p, button)
  await click(p, '确认' + button)
  await expect(detail(p)).toContainText('原运行 RUN-')
}
test('L40、43 导入原件失败后复用工作版本，双标签重试和唯一搜索结果', async ({ page: p }) => {
  await recoverDemo(p)
  await p.goto('/knowledge/create')
  await p.locator('#kb-name').fill('加工联调库')
  await click(p, '提交')
  await expect(p.locator('main h1')).toHaveText('加工联调库')
  const library = new URL(p.url()).pathname.split('/')[2]
  const stats = () =>
    p.evaluate(
      (id) =>
        new Promise((resolve) => {
          const r = indexedDB.open('ais-knowledge-demo')
          r.onsuccess = () => {
            const db = r.result,
              t = db.transaction('meta'),
              req = t.objectStore('meta').get('active')
            req.onsuccess = () => {
              const lib = req.result.knowledge.libraries.find((l: { id: string }) => l.id === id)
              resolve([lib.items.length, lib.items[0]?.versions.length ?? 0, lib.events.length])
              db.close()
            }
          }
        }),
      library,
    )
  const initial = (await stats()) as number[]
  await p.locator('main').getByRole('button', { name: '上传文件' }).first().click()
  await click(p, '12 页 PDF')
  await detail(p).getByLabel('文档名称').fill('北区加工档案')
  await p.getByLabel('知识加工流程').selectOption('P')
  await p.getByLabel('处理场景').selectOption('传输')
  await click(p, '确认导入')
  await expect(detail(p)).toContainText('未保存原件')
  expect(await stats()).toEqual(initial)
  expect(await counts(p)).toEqual([0, 0, 0, 0])
  await p.getByLabel('处理场景').selectOption('解析')
  await click(p, '确认导入')
  await expect(p.getByRole('dialog')).toHaveCount(0)
  await expect(rows(p)).toContainText('处理失败')
  expect(await counts(p)).toEqual([1, 1, 0, 0])
  await expect(p.locator('.library-tree')).toContainText('2 MB / 10 GB')
  expect(await stats()).toEqual([1, 1, initial[2] + 1])
  await search(p, '北区加工档案')
  await expect(p.getByText('未找到相关文章')).toBeVisible()
  await p.keyboard.press('Escape')
  const feed = '/workbench/modules/SpaceDynamics-feed'
  const reader = await p.context().newPage()
  await reader.addInitScript(() => sessionStorage.setItem('ais.role', 'b'))
  await reader.goto('/workbench')
  await expect(reader.locator('[data-kind="动态"]')).toBeVisible()
  await expect(reader.locator('main')).not.toContainText('北区加工档案')
  await reader.close()
  await p.getByRole('link', { name: '加工记录' }).click()
  await expect(detail(p)).toContainText('运行失败')
  await shot(p, 'failure')
  const other = await p.context().newPage()
  await other.goto(p.url())
  await Promise.all([click(p, '重试'), click(other, '重试')])
  await Promise.all([click(p, '确认重试'), click(other, '确认重试')])
  await other.close()
  await p.bringToFront()
  await expect(rows(p)).toHaveCount(7)
  await expect(detail(p)).toContainText('运行成功')
  await expect(detail(p)).toContainText('v1 · 3 片')
  await expect(detail(p)).toContainText('处理完成')
  expect(await stats()).toEqual([1, 1, initial[2] + 1])
  await shot(p, 'retry')
  await detail(p).getByRole('link', { name: '查看文档' }).click()
  await expect(p.locator('main')).toContainText('第 2 次')
  await expect(p.locator('.library-tree')).toContainText('2 MB / 10 GB')
  expect(await counts(p)).toEqual([1, 1, 3, 1])
  await search(p, '北区加工档案')
  await expect(p.getByRole('option', { name: /北区加工档案/ })).toHaveCount(1)
  await p.keyboard.press('Escape')
  await p.getByLabel('选择页码').selectOption('12')
  await expect(p.locator('canvas')).toHaveAttribute('aria-label', /本次归档需交行程单/)
  await p.goto(feed)
  await expect(rows(p).filter({ hasText: '北区加工档案' })).toHaveCount(1)
  await p.goto(url)
  const day = (await rows(p).first().locator('td').nth(2).innerText()).slice(0, 10)
  await p.getByLabel('开始日期').fill(day)
  await click(p, '查询')
  await expect(p.locator('.run-stats strong')).toHaveText(['2', '1', '1'])
  await shot(p, 'pair')
})
test('L34、48 运行中刷新与任务队列回查，跨标签接管只交付一次', async ({ page: p }) => {
  await receive(p)
  await expect(detail(p)).toContainText('运行中')
  await p.reload()
  await p.locator('button.account').click()
  await p.getByRole('menuitem', { name: '任务队列' }).click()
  await detail(p).getByRole('link', { name: /RUN-/ }).first().click()
  await expect(detail(p)).toContainText('资料入库 · p3')
  const other = await p.context().newPage()
  await other.goto(p.url())
  await p.close()
  await expect(detail(other)).toContainText('运行成功')
  await expect(rows(other)).toHaveCount(6)
  expect(await counts(other)).toEqual([1, 1, 3, 1])
})
test('L48 回执未知时在另一标签复位，旧任务与交付一并清除', async ({ page: p }) => {
  await receive(p, '回执超时 · 已接收')
  await expect(detail(p)).toContainText('正在核对写入结果')
  const other = await p.context().newPage()
  await other.goto('/demo/workspace')
  other.once('dialog', (d) => d.accept())
  await click(other, '复位')
  await expect(other).toHaveURL(/\/home$/)
  await expect(p).toHaveURL(/\/home$/)
  await p.goto(url)
  await expect(rows(p)).toHaveCount(5)
  expect(await counts(p)).toEqual([0, 0, 0, 0])
})
test('L45 加工成功后单节点复核，发布失败保留 v1，库内重试切换 v2', async ({ page: p }) => {
  const reader = await p.context().newPage()
  await reader.addInitScript(() => sessionStorage.setItem('ais.role', 'b'))
  await reader.goto('/knowledge/A/X/preview')
  await p.goto('/knowledge/A/X/preview')
  await click(p, '历史版本')
  await click(p, '更新文件')
  await click(p, '12 页 PDF')
  await p.getByLabel('知识加工流程').selectOption('P')
  await p.getByLabel('处理场景').selectOption('发布')
  await p.getByLabel('模拟单节点复核').check()
  await click(p, '确认更新')
  await expect(p.locator('.status')).toContainText('处理失败', { timeout: 10000 })
  await expect(reader.locator('main')).toContainText('v1')
  await p.getByRole('link', { name: '加工记录' }).first().click()
  await expect(detail(p)).toContainText('运行成功')
  await expect(detail(p)).toContainText('v2 · 3 片')
  await expect(detail(p)).toContainText('处理失败')
  await detail(p).getByRole('link', { name: '查看文档' }).click()
  await click(p, '重试')
  await expect(reader.locator('main')).toContainText('v2')
  expect(await counts(p)).toEqual([1, 1, 3, 1])
  await p.goto(url)
  await expect(rows(p).first()).toContainText('运行成功')
})
test('L35 等待取消、重新发起和安全点取消', async ({ page: p }) => {
  await receive(p)
  await expect(detail(p)).toContainText('等待中')
  await click(p, '取消运行')
  await click(p, '确认取消运行')
  await expect(detail(p)).toContainText('已取消')
  await again(p, '重新发起')
  await expect(detail(p)).toContainText('运行中')
  await click(p, '取消运行')
  await click(p, '确认取消运行')
  await expect(detail(p)).toContainText('已取消')
  expect(await counts(p)).toEqual([0, 0, 0, 0])
})
for (const state of ['已接收', '未接收']) {
  test('L41 回执超时后先核对 · ' + state, async ({ page: p }) => {
    await receive(p, '回执超时 · ' + state)
    await expect(detail(p)).toContainText('正在核对写入结果')
    await expect(btn(p, '取消运行')).toHaveCount(0)
    await click(p, '核对回执')
    await expect(detail(p)).toContainText('结果仍未知')
    expect(await counts(p)).toEqual(state === '已接收' ? [1, 1, 3, 1] : [0, 0, 0, 0])
    if (state === '已接收') await shot(p, 'verify')
    await p.reload()
    await btn(p, '查看详情').first().click()
    await click(p, '核对回执')
    await expect(detail(p)).toContainText('运行成功')
    await expect(detail(p)).toContainText('v1 · 3 片')
    expect(await counts(p)).toEqual([1, 1, 3, 1])
  })
}
for (const required of [true, false]) {
  const fault = required ? '必需通知失败' : '可选通知失败'
  test('L36、41 ' + fault + '保留交付', async ({ page: p }) => {
    await receive(p, fault)
    await expect(detail(p)).toContainText(required ? '运行失败' : '运行成功')
    await expect(detail(p)).toContainText(required ? '必需通知发送失败' : '可选通知失败')
    expect(await counts(p)).toEqual([1, 1, 3, 1])
    if (required) {
      await again(p)
      await expect(detail(p)).toContainText('运行成功')
      expect(await counts(p)).toEqual([1, 1, 3, 1])
    }
  })
}
test('L42 批次仅重试失败文件', async ({ page: p }) => {
  await receive(p, '批量部分失败')
  await expect(detail(p)).toContainText('运行失败', { timeout: 10500 })
  await expect(detail(p).locator('section')).toHaveCount(3)
  await expect(detail(p).locator('section').last()).toContainText('跳过')
  await again(p)
  await expect(detail(p)).toContainText('运行成功')
  await expect(detail(p).locator('section')).toHaveCount(1)
  await expect(detail(p)).toContainText('样例 X · 2')
  expect(await counts(p)).toEqual([2, 2, 6, 2])
})
test('L39、42 配置失效须返回草稿，不能定位到同序号的其他节点', async ({ page: p }) => {
  await receive(p, '配置失效')
  await expect(detail(p)).toContainText('运行失败')
  await expect(btn(p, '重试')).toHaveCount(0)
  await click(p, '返回编辑')
  await expect(detail(p)).toContainText('原节点已删除或替换')
  await click(p, '打开当前草稿')
  await expect(p).toHaveURL(/flow\/add\/P/)
  await p.goBack()
  await expect(rows(p).first()).toContainText('运行失败')
})
test('L43 独立解析失败不占容量，重试后仅一次写入', async ({ page: p }) => {
  await receive(p, '首次解析失败')
  await expect(detail(p)).toContainText('运行失败')
  expect(await counts(p)).toEqual([0, 0, 0, 0])
  await again(p)
  await expect(detail(p)).toContainText('运行成功')
  await expect(rows(p).nth(1)).toContainText('运行失败')
  expect(await counts(p)).toEqual([1, 1, 3, 1])
})
test('L37–39 按创建日期和名称查询、重置、零结果与跨页统计', async ({ page: p }) => {
  await p.goto(url)
  const metrics = p.locator('.run-stats strong')
  await expect(metrics).toHaveText(['5', '1', '1'])
  await shot(p, 'logs')
  await click(p, '模拟加载失败')
  await expect(p.locator('main')).toContainText('日志加载失败')
  await click(p, '重新加载')
  await expect(rows(p)).toHaveCount(5)
  const date = (await rows(p).first().locator('td').nth(2).innerText()).slice(0, 10)
  await p.getByLabel('开始日期').fill(date)
  await p.getByLabel('结束日期').fill(date)
  await p.getByLabel('流程名称').fill('资料入库')
  await expect(rows(p)).toHaveCount(5)
  await click(p, '查询')
  await expect(metrics).toHaveText(['3', '0', '1'])
  await p.getByLabel('流程名称').fill('无匹配')
  await p.getByLabel('流程名称').press('Enter')
  await expect(metrics).toHaveText(['0', '0', '0'])
  await click(p, '重置')
  await expect(metrics).toHaveText(['5', '1', '1'])
  await p.evaluate(
    (seed) =>
      new Promise<void>((resolve, reject) => {
        const r = indexedDB.open('ais-knowledge-demo')
        r.onsuccess = () => {
          const db = r.result,
            tx = db.transaction('meta', 'readwrite'),
            store = tx.objectStore('meta'),
            request = store.get('active')
          tx.onabort = () => reject(tx.error)
          request.onsuccess = () => {
            const m = request.result
            m.studio ??= seed
            for (let i = 0; i < 16; i++)
              m.studio.jobs.push({ ...m.studio.jobs[0], id: 'PAGE-' + i })
            store.put(m, 'active')
          }
          tx.oncomplete = () => {
            db.close()
            resolve()
          }
        }
      }),
    seedStudio(),
  )
  await p.reload()
  await expect(rows(p)).toHaveCount(20)
  await click(p, '下一页')
  await expect(rows(p)).toHaveCount(1)
  await expect(metrics).toHaveText(['21', '17', '1'])
})
test('L46–47 成员选择、管理者保护、团队授权与日志只读', async ({ page: p }) => {
  await p.goto('/flow/add/P')
  await click(p, '流程成员')
  await click(p, '添加成员')
  await expect(btn(p, '确认添加')).toBeDisabled()
  await detail(p).getByRole('button', { name: '取消' }).click()
  await btn(p, '移除').first().click()
  await expect(detail(p)).toContainText('至少保留一位')
  await click(p, '取消')
  await click(p, '流程成员')
  await click(p, '添加成员')
  await p.getByLabel('业务团队（乙、丙）').check()
  await click(p, '确认添加')
  await p.getByLabel('查看日志').last().check()
  await shot(p, 'members')
  await click(p, '保存成员')
  await click(p, '确认保存')
  await expect(p.getByRole('dialog')).toHaveCount(0)
  await p.evaluate(() => sessionStorage.setItem('ais.role', 'b'))
  await p.goto(url)
  await expect(rows(p)).toHaveCount(4)
  await rows(p).filter({ hasText: '运行失败' }).getByRole('button').click()
  await expect(btn(p, '返回编辑')).toHaveCount(0)
  await p.evaluate(() => sessionStorage.setItem('ais.role', 'c'))
  await p.goto(url)
  await expect(p.locator('main')).toContainText('资料暂不可访问')
})

test('L40 两个标签确认重试均进入同一后续运行，仍可回查原失败', async ({ page: p, context }) => {
  await receive(p, '首次解析失败')
  await expect(detail(p)).toContainText('运行失败')
  const original = await detail(p).locator('.soft strong').first().innerText()
  const other = await context.newPage()
  await other.goto(url)
  await btn(other, '查看详情').first().click()
  await expect(detail(other)).toContainText(original)
  await Promise.all([click(p, '重试'), click(other, '重试')])
  await Promise.all([click(p, '确认重试'), click(other, '确认重试')])
  for (const tab of [p, other]) {
    await expect(detail(tab)).toContainText('原运行 ' + original)
    await expect(rows(tab)).toHaveCount(7)
  }
  const next = await detail(p).locator('.soft strong').first().innerText()
  expect(next).not.toBe(original)
  await expect(detail(other).locator('.soft strong').first()).toHaveText(next)
  await click(p, '原运行 ' + original)
  await expect(detail(p)).toContainText('后续运行 ' + next)
  await expect(detail(p)).toContainText('运行失败')
  await expect(detail(other)).toContainText('运行成功')
})
