import { expect, type Locator } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import { test } from '../localBrowser'
import { choose, click, shot, use, publish, draft, btn } from './workFixture'

test('DEV12 五档桌面列表、配置、执行、候选和定稿可滚动操作', async ({ page: p }) => {
  test.setTimeout(60000)
  const rows: Record<string, unknown>[] = []
  async function measure(screen: string, control: Locator) {
    await expect(control).toBeVisible()
    for (const [width, height] of [
      [1280, 720],
      [1440, 900],
      [1512, 785],
      [1920, 1080],
      [1512, 729],
    ]) {
      await p.setViewportSize({ width, height })
      await control.scrollIntoViewIfNeeded()
      await expect(control).toBeInViewport({ ratio: 0.95 })
      const delta = await p.evaluate(() =>
        Math.max(
          ...Array.from(
            document.querySelectorAll('html, .ag, .aw main, .aw-card, .ag-editor main'),
          ).map((el) => el.scrollWidth - el.clientWidth),
        ),
      )
      expect(delta).toBeLessThanOrEqual(1)
      const pos = await control.boundingBox()
      rows.push({ screen, width, height, delta, pos })
      if (width === 1280) await shot(p, 'small-' + screen)
    }
  }
  await p.goto('/agent')
  await measure('list', p.locator('.ag-create').last())
  for (const [id, tab, name] of [
    ['T', '任务配置', '添加步骤'],
    ['W', '写作配置', '添加章节'],
  ]) {
    await p.goto('/demo/apps/' + id + '/edit')
    await click(p, tab)
    await measure('edit-' + id, btn(p, name))
    await publish(p, id, false)
  }
  await p.goto(use('T'))
  await choose(p)
  await p.getByLabel('提交材料清单 M', { exact: true }).fill('行程单\n' + '其他附件'.repeat(110))
  await click(p, '提交任务')
  await expect(p.getByRole('dialog')).toBeVisible()
  await p.keyboard.press('Escape')
  await expect(p.getByRole('dialog')).toHaveCount(0)
  await click(p, '提交任务')
  await click(p, '确认提交')
  await measure('progress', p.locator('.aw-progress').first())
  await measure('result', p.locator('.ag-cite'))
  await p.locator('.ag-cite').click()
  await expect(p).toHaveURL(/X\/preview.*page=12/)
  await p.goBack()
  await expect(p.locator('.ag-table')).toContainText('费用凭证')
  await p.goto(use('W'))
  await draft(p)
  await click(p, '生成候选')
  await measure('rewrite', btn(p, '采纳'))
  await click(p, '拒绝')
  await click(p, '定稿')
  await click(p, '确认定稿')
  await measure('history', btn(p, '再次编辑'))
  await writeFile('artifacts/dev12/desktop.json', JSON.stringify(rows, null, 2))
})
