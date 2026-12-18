import { expect, type Page } from '@playwright/test'
export const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
export const click = (p: Page, name: string) => btn(p, name).click({ timeout: 4000 })
export const shot = (p: Page, name: string) =>
  p.screenshot({ path: 'artifacts/dev12/' + name + '.png' })
export const use = (id: string) => '/demo/apps/' + id + '/use'
export async function publish(p: Page, id: string, grant = true) {
  if (id) await p.goto('/demo/apps/' + id + '/edit')
  await p.getByPlaceholder('请介绍应用的能力与适用场景').fill('出差归档演示')
  await click(p, '保存')
  await expect(p.locator('.ag-editor header')).not.toContainText('未保存')
  await click(p, '知识配置')
  await p.getByLabel('差旅制度库', { exact: false }).first().check({ timeout: 4000 })
  await click(p, '保存')
  await expect(p.locator('.ag-editor header')).not.toContainText('未保存')
  if (grant) {
    await click(p, '成员管理')
    await click(p, '添加成员')
    await p.getByLabel('乙 · 阅读者', { exact: true }).check()
    await click(p, '确认添加')
    await click(p, '保存')
    await expect(p.locator('.ag-editor header')).not.toContainText('未保存')
  }
  await click(p, '发布渠道')
  await click(p, '发布配置')
  await click(p, '确认发布')
  await expect(p.locator('.ag-editor header')).toContainText('已发布 a1')
}
export async function asB(p: Page) {
  const b = await p.context().newPage()
  await b.addInitScript(() => sessionStorage.setItem('ais.role', 'b'))
  return b
}
export async function choose(p: Page) {
  const el = p.getByLabel('制度资料 X', { exact: true })
  const v = await el
    .locator('option')
    .filter({ hasText: '出差样例甲' })
    .first()
    .getAttribute('value', { timeout: 4000 })
  await el.selectOption(v!)
}
export async function draft(p: Page) {
  const el = p.getByLabel('参考素材', { exact: true })
  const v = await el
    .locator('option')
    .filter({ hasText: '出差样例甲' })
    .first()
    .getAttribute('value', { timeout: 4000 })
  await el.selectOption(v!)
  await click(p, '确认大纲')
  await click(p, '生成初稿')
  await expect(p.getByLabel('正文 1')).toBeVisible()
}
