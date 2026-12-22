import { expect, type Locator } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { test } from '../localBrowser'

// 01、01A–E、01G–H 对应的 CSS 像素值。其它宽度验证适配约束。
const sizes = [
  [1280, 720],
  [1440, 900],
  [1512, 729],
  [1920, 1080],
  [1512, 785],
] as const
type Box = Partial<Record<'x' | 'y' | 'width' | 'height', number>>
for (const [width, height] of sizes) {
  test(
    'DEV21 T04 跨页布局、双栏、宽表、长菜单与弹层 ' + width + '×' + height,
    async ({ page: p, browser }) => {
      test.setTimeout(90000)
      const dir = 'artifacts/dev21/' + width + 'x' + height
      await mkdir(dir, { recursive: true })
      await p.setViewportSize({ width, height })
      await p.clock.setFixedTime(new Date('2026-12-15T12:00:00+08:00'))
      const measurements: { state: string; target: Box; actual: Box; delta: number }[] = []
      const snapshots: string[] = []
      const scrolls: Record<string, number> = {}
      const el = (s: string) => p.locator(s).first()
      const btn = (name: string) => p.getByRole('button', { name, exact: true }).first()
      const dialog = el('dialog[open]')
      let state = ''
      async function measure(selector: string, target: Box) {
        const loc = el(selector)
        await expect(loc).toBeVisible()
        const actual = (await loc.boundingBox())!
        const delta = Math.max(
          ...(Object.keys(target) as (keyof Box)[]).map((k) => Math.abs(actual[k] - target[k]!)),
        )
        measurements.push({ state: state + ' ' + selector, target, actual, delta })
        expect.soft(delta, state + ' ' + selector).toBeLessThanOrEqual(4)
      }
      async function overflow(where: Locator) {
        const dx = await where.evaluate((e) => e.scrollWidth - e.clientWidth)
        expect.soft(dx, state + ' ' + where).toBeLessThanOrEqual(1)
      }
      async function capture(suffix = '') {
        await overflow(el('html'))
        await overflow(el('main.shell-body'))
        await expect(el('.account')).toBeInViewport({ ratio: 0.98 })
        if (process.env.AIS_VISUAL_EVIDENCE) {
          const file = state + suffix + '.png'
          await p.mouse.move(width - 5, height - 5)
          await p.screenshot({ path: dir + '/' + file, animations: 'disabled' })
          snapshots.push(file)
        }
      }
      async function layer(w: number, h: number, drawer = false) {
        await measure('dialog[open]', {
          width: w,
          height: h,
          x: drawer ? width - w : (width - w) / 2,
          y: drawer ? 0 : (height - h) / 2,
        })
        await overflow(dialog.locator('.layer-body'))
        await expect(dialog.locator('.layer-title')).toBeInViewport({ ratio: 1 })
        const body = dialog.locator('.layer-body')
        await body.evaluate((e) => (e.scrollTop = e.scrollHeight))
        await expect(
          dialog.locator(drawer ? 'header .icon-btn' : 'footer button').last(),
        ).toBeInViewport({ ratio: 0.99 })
        await expect(dialog.locator('.layer-title')).toBeInViewport({ ratio: 1 })
        await body.evaluate((e) => (e.scrollTop = 0))
      }
      const pages = [
        ['home', '/home', '.portal-home'],
        ['workbench', '/workbench', '.wb-block'],
        ['agents', '/agent', '.ag-create'],
        ['libraries', '/knowledge', '.list .card'],
        ['create', '/knowledge/create', '.builder'],
        ['flow', '/flow', '.flow-card'],
        ['document', '/knowledge/A/D02/preview', '.doc .switcher'],
        ['health', '/knowledge-health/analytics', '.dashboard .stat'],
        ['assets', '/operation/knowledge-assets?group=统计样例', '.insights .metric'],
        ['monitor', '/operation/model-monitor', '.insights .metric'],
        ['analysis', '/operation/feedback-analysis?sample=统计样例', '.chart'],
        ['feedback', '/operation/feedback?sample=统计样例', '.op-grid tbody tr'],
        ['history', '/operation/history?sample=统计样例', '.op-grid tbody tr'],
        ['system', '/setting/system', '.brand'],
        ['model', '/setting/model', '.sys article'],
        ['termBase', '/setting/termBase', 'input[placeholder="术语库名称"]'],
        ['prompt', '/setting/prompt', 'input[placeholder="标题检索"]'],
        ['template', '/setting/template', 'input[placeholder="标题检索"]'],
        ['rule', '/setting/admission/rule-lab', '.sys tbody tr'],
        ['flow-editor', '/flow/add/P', '[data-node="2"]'],
        ['agent-editor', '/legacy-agent/edit?mjAppid=G&appType=对话', '.ag-heading'],
      ]
      for (const [name, path, ready] of pages) {
        await p.goto(path)
        await expect(el(ready)).toBeVisible()
        await p.evaluate(() => document.fonts.ready)
        for (const wide of [false, true]) {
          const rail = wide ? 280 : 49,
            content = width - rail - 48,
            frame = Math.min(1232, content),
            x = rail + (width - rail - frame) / 2
          state = name + (wide ? '-open' : '-closed')
          // 上一个状态可能为触达末列滚动过主区，坐标对照需回到页首。
          await el('main.shell-body').evaluate((e) => e.scrollTo(0, 0))
          const toggle = el('.rail-toggle')
          if ((await toggle.getAttribute('aria-expanded')) !== String(wide)) await toggle.click()
          await measure('.rail', { width: rail, height })
          await measure('.rail-toggle', { x: rail, width: 28, height: 48, y: height / 2 - 24 })
          if (name === 'home') {
            const banner = Math.min(320, content / 5)
            await measure('.home-banner', { x: rail + 24, y: 80, width: content, height: banner })
            await measure('.portal-home h2', { y: 114 + banner })
            await capture()
            await el('.search-box').click()
            await measure('dialog.search', {
              x: (width - 680) / 2,
              y: height * 0.07,
              width: 680,
              height: 208.6,
            })
            await capture('-search')
            await p.keyboard.press('Escape')
          } else if (name === 'workbench') {
            await measure('.wb-home .head', { x: rail + 24, width: content, height: 64 })
            await measure('.wb-home .head .action', {
              x: width - 268,
              y: 14,
              width: 116,
              height: 36,
            })
            for (const [i, y, h] of [
              [1, 64, 253],
              [2, 345, 288],
              [3, 661, 288],
              [4, 977, 406],
            ])
              await measure('.wb-block >> nth=' + (i - 1), {
                x: rail + 24,
                y,
                width: content,
                height: h,
              })
            await capture()
          } else if (name === 'agents' || name === 'libraries') {
            const agent = name === 'agents'
            await measure(agent ? '.ag-side' : '.list .columns > aside', {
              x,
              width: 220,
              ...(agent ? {} : { y: 92 }),
            })
            await measure(agent ? '.ag-grid' : '.list .grid', { x: x + 244, width: frame - 244 })
            if (width === 1512 && !wide)
              await measure(
                agent ? '.ag-create' : '.list .card',
                agent ? { width: 324, height: 88 } : { width: 318, height: 187, y: 153 },
              )
            await capture()
          } else if (name === 'create') {
            await measure('.builder', {
              y: 89,
              ...(width === 1512 && !wide ? { x: 157, width: 1248 } : {}),
            })
            if (width === 1512 && !wide) await measure('.builder > :first-child', { width: 821 })
            await capture()
          } else if (name === 'flow') {
            await measure('.metrics article', {
              y: 84,
              x: rail + 24,
              ...(width === 1512 && !wide ? { width: 342, height: 149 } : {}),
            })
            await measure('.flow-grid form', { x: rail + 244 })
            await capture()
          } else if (name === 'document') {
            if (!wide) await btn('对比').click()
            const left = rail + 324,
              half = (width - left) / 2
            await measure('.library-tree', { x: rail, width: 320 })
            await expect(el('.tree-rows [aria-current="page"]')).toBeInViewport({ ratio: 0.98 })
            await measure('.doc .toolbar', { x: left, height: 77 })
            await measure('.doc .pane', { x: left, width: half, y: 121 })
            await measure('.doc .markdown', { x: left + half, width: half, y: 121 })
            await overflow(el('.doc'))
            await expect(btn('下载文本')).toBeInViewport()
            await capture()
            await btn('历史版本').click()
            await layer(384, height, true)
            await capture('-drawer')
            await p.keyboard.press('Escape')
          } else if (path.startsWith('/operation/') || name === 'health') {
            await measure('.shell-body > .gov > .filters', { x, y: 92, width: frame })
            if (name === 'history' || name === 'feedback') {
              const table = el('.op-grid'),
                grid = table.locator('..')
              await measure('.op-grid', { width: 1296 })
              await grid.scrollIntoViewIfNeeded()
              scrolls[state] = await grid.evaluate((e) => {
                e.scrollLeft = e.scrollWidth
                return e.scrollLeft
              })
              expect(scrolls[state]).toBeGreaterThan(0)
              await expect(table.locator('th').last()).toBeInViewport({ ratio: 0.98 })
              await expect(table.locator('td:nth-last-child(2)').first()).toBeInViewport({
                ratio: 0.98,
              })
              await expect(btn('详情')).toBeInViewport({ ratio: 0.98 })
            }
            await capture()
          } else if (name === 'flow-editor') {
            await overflow(el('.designer header .push'))
            await el('[data-node="2"]').click()
            await measure('.inspector .tabs', { x: width - 460, y: 209, width: 440, height: 34 })
            const mini = (await el('.stage .mini').boundingBox())!
            await expect
              .poll(async () => (await el('.step').boundingBox())!.x)
              .toBeGreaterThan(mini.x + mini.width)
            await capture()
            await btn('关闭面板').click()
          } else if (name === 'agent-editor') {
            await measure('.ag-editor header', { height: 68 })
            await measure('.ag-editor .ag-side', { width: 208 })
            if (width === 1512 && !wide) {
              await measure('.ag-editor', { x: 141, width: 1280 })
              await measure('.ag-heading', { x: 381 })
              await measure('.ag-form textarea', { width: 768, height: 64 })
            }
            await capture()
          } else {
            await measure('.ad.sys', { x, width: frame })
            if (name === 'system') {
              await measure('.brand', { x, y: 92, width: frame })
              const nav = p.locator('.rail nav a')
              await expect(nav).toHaveCount(27)
              await nav.last().scrollIntoViewIfNeeded()
              await expect(nav.last()).toBeInViewport({ ratio: 0.99 })
              await expect(el('.brand-link')).toBeInViewport({ ratio: 0.99 })
              await capture('-menu')
              await nav.first().scrollIntoViewIfNeeded()
            } else if (name !== 'rule') {
              await measure('.sys .split > aside', { x, y: 92, width: 220 })
              await measure('.sys .split > section', { x: x + 244, y: 92, width: frame - 244 })
            }
            await capture()
            if (name === 'rule' || name === 'model') {
              await btn('编辑').click()
              if (name === 'rule') await layer(672, 341)
              else await layer(1152, 627)
              await capture('-modal')
              await p.keyboard.press('Escape')
            }
          }
          await expect(dialog).toHaveCount(0)
        }
      }
      await p.goto('/setting/package')
      const active = el('.rail nav .active')
      await expect(active).toHaveAttribute('href', '/setting/package')
      for (const wide of [false, true]) {
        const toggle = el('.rail-toggle')
        if ((await toggle.getAttribute('aria-expanded')) !== String(wide)) await toggle.click()
        await expect(active).toBeInViewport({ ratio: 0.98 })
        state = 'package' + (wide ? '-open' : '-closed')
        await capture()
      }
      await p.goto('/workbench/edit')
      state = 'board-editor'
      await measure('.board-editor .palette', { width: 220 })
      await measure('.board-editor .canvas', { x: 220, width: width - 540 })
      await measure('.board-editor .properties', { x: width - 320, width: 320 })
      await overflow(el('.board-editor'))
      if (process.env.AIS_VISUAL_EVIDENCE) {
        await p.screenshot({ path: dir + '/board-editor.png' })
        snapshots.push('board-editor.png')
      }
      await writeFile(
        dir + '/results.json',
        JSON.stringify(
          { width, height, browser: browser.version(), measurements, scrolls, snapshots },
          null,
          2,
        ),
      )
    },
  )
}
