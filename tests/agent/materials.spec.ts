import { expect } from '@playwright/test'
import { test } from '../localBrowser'
test('材料更正的两种排列给出同一结论、同一制度定位', async ({ page: p }) => {
  await p.addInitScript(() => sessionStorage.setItem('ais.role', 'b'))
  await p.goto('/agent/G/chat')
  const answers: string[] = []
  for (const list of ['行程单和费用凭证', '费用凭证和行程单']) {
    await p.locator('.ag-new').click()
    for (const text of [
      '我只交了行程单，归档要交什么？',
      '更正，我已经提交了' + list + '。',
      '那缺哪一项？',
    ]) {
      const box = p.getByLabel('提问', { exact: true })
      await box.fill(text)
      await box.press('Enter')
      await expect(p.locator('.ag-turn').last()).toContainText(text)
      await expect(p.locator('.ag-turn').last().locator('.ag-cite')).toContainText('第 12 页')
    }
    const t = p.locator('.ag-turn').last()
    await expect(t).toContainText('两项都已提交')
    await expect(t).not.toContainText('还缺')
    answers.push(await t.innerText())
    await p.screenshot({ path: 'artifacts/dev12/correction' + answers.length + '.png' })
  }
  expect(answers[1]).toEqual(answers[0])
})
