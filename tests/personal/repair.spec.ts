import { unzipSync, strFromU8 } from 'fflate'
import { test } from '../localBrowser'
import { expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const click = (p: Page, name: string) => btn(p, name).last().click({ timeout: 4000 })
const menu = async (p: Page, name: string) => {
  await p.locator('button.account').click()
  await p.getByRole('menuitem', { name }).click({ timeout: 3000 })
}
test('R1 引用失效后旧聊天文件永久作废', async ({ page: p }) => {
  await p.goto('/agent/G/chat')
  const box = p.getByLabel('提问', { exact: true })
  await box.fill('本次归档要交什么？')
  await box.press('Enter')
  await expect(p.locator('.ag-cite')).toContainText('第 12 页')

  const edit = '/legacy-agent/edit?mjAppid=G&appType=对话'
  await p.goto(edit)
  await click(p, '聊天历史')
  await click(p, '导出')
  const event = p.waitForEvent('download')
  await click(p, '确认导出')
  const xml = strFromU8(
    unzipSync(await readFile(await (await event).path()))['xl/worksheets/sheet1.xml'],
  )
  expect(xml).toContain('行程单和费用凭证')
  await p.goto('/knowledge/A/X/preview')
  await click(p, '更多操作 文档')
  await click(p, '设置生效时间')
  await p.getByLabel('指定时间').check()
  await p.getByLabel('生效时间', { exact: true }).fill('2024-12-17T12:00')
  await p.getByLabel('失效时间').fill('2024-12-17T13:00')
  await click(p, '保存')
  await expect(p.getByLabel('失效时间')).toHaveCount(0)
  await p.goto(edit)
  await click(p, '聊天历史')
  await expect(p.locator('body')).toContainText('来源版本暂不可访问')
  await menu(p, '下载中心')
  const rows = p.locator('dialog tbody')
  await expect(rows).toContainText('受限资料')
  await expect(rows).toContainText('已作废')
  await expect(btn(p, '领取')).toHaveCount(0)
  await p.goto('/knowledge/A/X/preview')
  await click(p, '更多操作 文档')
  await click(p, '设置生效时间')
  await p.getByLabel('永久有效').check()
  await click(p, '保存')
  await expect(p.getByLabel('永久有效')).toHaveCount(0)
  await p.goto(edit)
  await click(p, '聊天历史')
  await expect(p.locator('tbody')).toContainText('行程单和费用凭证')
  await menu(p, '下载中心')
  await expect(rows).toContainText('已作废')
  await expect(btn(p, '领取')).toHaveCount(0)
})
test('R1 一批一条，回访只重试失败文件，保留跳过原因', async ({ page: p }) => {
  await p.goto('/knowledge/A/0/folder')
  for (const v of ['出差样例甲', '费用凭证清单', '如何申请出差？'])
    await p.getByLabel('选择 ' + v, { exact: true }).check()
  await click(p, '批量操作')
  await click(p, '下载原文件')
  await p.getByLabel('模拟一项下载失败').check()
  await click(p, '确认执行')
  await expect(p.getByRole('dialog').last()).toContainText('失败 1')
  await p.reload()
  await menu(p, '下载中心')
  const row = p.locator('dialog tbody tr')
  await expect(row).toHaveCount(1)
  await expect(row).toContainText('成功 1 · 失败 1 · 跳过 1')
  await row.locator('summary').click()
  await expect(row).toContainText('类型不适用')
  await expect(btn(p, '领取')).toHaveCount(1)
  await click(p, '仅重试失败项')
  await expect(row).toContainText('成功 2 · 失败 0 · 跳过 1')
  await expect(row).toContainText('重试 × 1')
  await expect(row).toContainText('上次失败 模拟下载失败')
  await expect(btn(p, '领取')).toHaveCount(2)
  const event = p.waitForEvent('download')
  await btn(p, '领取').first().click()
  expect((await event).suggestedFilename()).toMatch(/pdf$/i)
  await expect(row).toHaveCount(1)
})
test('R1 两个标签确认同一模拟设备登出只写一次审计', async ({ page: p, context }) => {
  const q = await context.newPage()
  for (const t of [p, q]) {
    await t.goto('/home')
    await menu(t, '我的设备')
    await click(t, '登出所有其他设备')
    await expect(btn(t, '确认')).toBeVisible()
  }
  await click(p, '确认')
  await expect(q.getByRole('dialog', { name: '我的设备' })).toContainText('在线 1')
  await click(q, '确认')
  await expect(btn(q, '确认')).toHaveCount(0)
  const audit = await q.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const r = indexedDB.open('ais-knowledge-demo')
      r.onsuccess = () => resolve(r.result)
    })
    const r = db.transaction('audit').objectStore('audit').getAll()
    return new Promise(
      (resolve) =>
        (r.onsuccess = () => {
          db.close()
          resolve(r.result.filter((x) => x.action === 'personal.disconnect'))
        }),
    )
  })
  expect(audit).toEqual([
    expect.objectContaining({
      device: 'tablet',
      actor: 'a',
      result: '已离线',
      at: expect.stringMatching(/Z$/),
    }),
  ])
  expect(audit, '仅计真实发生的登出').toHaveLength(1)
})
test('R1 业务文件失败回访，重试生成关联任务并领取', async ({ page: p }) => {
  await p.goto('/operation/model-monitor')
  await click(p, '导出调用明细')
  await p.getByLabel('模拟本次生成失败').check()
  await click(p, '确认生成')
  await expect(p.getByRole('dialog')).toContainText('生成失败，请重试')
  await p.keyboard.press('Escape')
  await p.reload()
  await menu(p, '下载中心')
  const rows = p.locator('dialog tbody tr')
  await expect(rows).toHaveCount(1)
  await expect(rows).toContainText('生成失败')
  await p.keyboard.press('Escape')
  await menu(p, '任务队列')
  await expect(p.locator('.railList')).toContainText('调用明细.xlsx')
  await p.keyboard.press('Escape')
  await menu(p, '下载中心')
  await click(p, '重试')
  await expect(rows).toHaveCount(2)
  await expect(rows.first()).toContainText('已完成')
  await expect(rows.first()).toContainText('↳')
  await expect(btn(p, '重试')).toHaveCount(0)
  const event = p.waitForEvent('download')
  await click(p, '领取')
  const xml = strFromU8(
    unzipSync(await readFile(await (await event).path()))['xl/worksheets/sheet1.xml'],
  )
  expect(xml).toContain('调用 ID')
  expect(xml.match(/<row /g)).toHaveLength(5)
  await expect(rows).toHaveCount(2)
})
