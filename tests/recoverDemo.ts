import { expect, test, type Page } from '@playwright/test'

// T32：每条主链路独立验证中断回滚和重试复位，之后在原上下文跑业务操作。
export async function recoverDemo(p: Page) {
  await test.step('T32 · 写入标记，复位中止后重读，重试成功后回到初始样例', async () => {
    const path = '/demo/workspace'
    await p.goto(path)
    const title = p.getByLabel('文档名称')
    await title.fill('回滚校验标记')
    const click = (name: string) => p.getByRole('button', { name, exact: true }).click()
    await click('保存')
    await expect(p.getByRole('status')).toContainText('已保存')
    await click('模拟复位失败')
    await expect(p.getByRole('status')).toContainText('已保留原数据')
    await p.reload()
    await expect(title).toHaveValue('回滚校验标记')
    p.once('dialog', (d) => d.accept())
    await click('复位')
    await expect(p).toHaveURL(/\/home$/)
    await p.goto(path)
    await expect(title).toHaveValue('出差样例甲')
    test.info().annotations.push({ type: 'T32', description: '已验证回滚与复位重试' })
  })
}
