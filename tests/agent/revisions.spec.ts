import { expect, type Page } from '@playwright/test'
import { test } from '../localBrowser'
import { asB, btn, choose, click, draft, publish, use } from './workFixture'

const both = '行程单、费用凭证'
const list = (p: Page) => p.getByLabel('提交材料清单 M', { exact: true })
const shot = (p: Page, name: string) =>
  p.screenshot({ path: 'artifacts/dev12-r1/' + name + '.png' })
async function task(page: Page, materials = '') {
  await publish(page, 'T')
  const a = await asB(page)
  await a.goto(use('T'))
  await choose(a)
  if (materials) await list(a).fill(materials)
  await click(a, '提交任务')
  await click(a, '确认提交')
  if (materials) await expect(a.locator('.ag-table')).toBeVisible({ timeout: 12000 })
  else await expect(a.locator('.ag-warning').first()).toContainText('缺少提交材料清单 M')
  return a
}
test('DEV12-R1 E42 定稿和恢复均锁定弹窗原版本，重新审阅后可以定稿', async ({ page }) => {
  await publish(page, 'W')
  const a = await asB(page),
    b = await asB(page)
  await a.goto(use('W'))
  await draft(a)
  await b.goto(use('W'))
  await b.locator('.aw-history').click()
  for (const n of [2, 3]) {
    if (n === 3) await a.getByLabel('历史修订').selectOption('1')
    await click(a, n === 2 ? '定稿' : '恢复此版')
    await expect(a.getByRole('dialog')).toContainText('v1')
    const text = '尚待审阅的第 ' + n + ' 版'
    await b.getByLabel('正文 1').fill(text)
    await click(b, '保存稿件')
    await expect(a.getByRole('alert')).toContainText('原确认已取消')
    await expect(a.getByRole('dialog')).toHaveCount(0)
    await expect(a.getByLabel('正文 1')).toHaveValue(text)
    if (n === 2) await shot(a, 'stale-confirm')
    await b.reload()
    await expect(b.locator('.aw-content')).toContainText('草稿 · v' + n)
  }
  await click(a, '定稿')
  await expect(a.getByRole('dialog')).toContainText('v3')
  await click(a, '确认定稿')
  await expect(b.locator('.aw-content')).toContainText('已定稿 · v4')
})
test('DEV12-R1 E37 双标签补料保留输入、离开保护和历史，重新确认后追加修订', async ({ page }) => {
  const a = await task(page),
    b = await asB(page)
  await b.goto(use('T'))
  await b.locator('.aw-history').click()
  await list(a).fill(both)
  await click(a, '确认修改')
  await expect(btn(a, '确认提交')).toBeVisible()
  await click(b, '使用附件样例 M')
  await click(b, '确认修改')
  await click(b, '确认提交')
  await expect(a.getByRole('dialog')).toHaveCount(0)
  await expect(a.getByRole('alert')).toContainText('另一标签已更新任务')
  await expect(a.locator('.ag-table')).toContainText('待补', { timeout: 12000 })
  await expect(list(a)).toHaveValue(both)
  await shot(a, 'pending-conflict')
  await click(a, '新建任务')
  await click(a, '继续编辑')
  await expect(list(a)).toHaveValue(both)
  await click(a, '核对后重新提交')
  await click(a, '确认提交')
  await expect(b.locator('.ag-table .aw-good')).toHaveCount(2, { timeout: 12000 })
  await expect(b.locator('.aw-content')).toContainText('输入 r3')
  await b.getByLabel('结果修订').selectOption('1')
  await expect(b.locator('.ag-table')).toContainText('待补')
})
test('DEV12-R1 E39 修改材料时禁用旧结果转换，放弃后可继续转换', async ({ page }) => {
  const a = await task(page, '行程单')
  await click(a, '修改材料')
  await list(a).fill(both)
  await expect(btn(a, '转为分项清单')).toBeDisabled()
  await expect(list(a)).toHaveValue(both)
  await click(a, '放弃修改')
  await click(a, '转为分项清单')
  await expect(a.locator('.aw-content ol')).toContainText('待补')
  await click(a, '修改材料')
  await expect(list(a)).toHaveValue('行程单')
})
test('DEV12-R1 E38 后置撤回在汇总、检查表和分项清单均不记为已提供', async ({ page }) => {
  const a = await task(page, both + '，均已撤回。')
  await expect(a.locator('.ag-table tbody tr td:last-child')).toHaveText([/核实/, /核实/])
  await expect(a.locator('.aw-progress')).toContainText('已提供 0 / 2 项')
  await a.locator('details summary').first().click()
  await a.locator('.ag-table').scrollIntoViewIfNeeded()
  await shot(a, 'withdraw')
  await click(a, '转为分项清单')
  await expect(a.locator('.aw-content ol li')).toHaveText([/核实/, /核实/])
})
test('DEV12-R1 G 更正和提问同轮发送，下一轮保留正确结论和证据', async ({ page }) => {
  const a = await asB(page)
  await a.goto('/agent/G/chat')
  const turn = a.locator('.ag-turn').last()
  for (const text of [
    '我只交了行程单，归档要交什么？',
    '更正，我已经提交了行程单和费用凭证。那缺哪一项？',
    '那缺哪一项？',
  ]) {
    const box = a.getByLabel('提问', { exact: true })
    await box.fill(text)
    await box.press('Enter')
    await expect(turn.locator('.ag-question')).toHaveText(text)
    await expect(turn.locator('.ag-cite')).toContainText('第 12 页')
    if (text.includes('缺哪一项')) await expect(turn).toContainText('两项都已提交')
  }
  await shot(a, 'follow')
})
