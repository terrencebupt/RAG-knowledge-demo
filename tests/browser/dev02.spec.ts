import { test as base, expect, type Page, type BrowserContext } from '@playwright/test'
import { spawn, type ChildProcess } from 'node:child_process'
import { cp, mkdtemp, readFile, writeFile, mkdir, rename, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { once } from 'node:events'
import { createHash } from 'node:crypto'

import { previewOrigin as origin, previewPort } from '../../playwright.config'
const proof = resolve('artifacts/dev02')
let server: ChildProcess | undefined, dir: string
const evidence = (name: string, result: unknown) =>
  writeFile(join(proof, name + '.json'), JSON.stringify(result, null, 2))
const useHost = process.env.AIS_HOST_NODE === '1'
const launch = () =>
  spawn(useHost ? process.execPath : join(dir, 'runtime/node'), ['scripts/serve.mjs'], {
    cwd: dir,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
async function start() {
  const proc = launch()
  let error = ''
  proc.stderr.on('data', (c) => (error += c))
  await new Promise<void>((ok, no) => {
    proc.once('error', no)
    proc.once('exit', () => no(Error(error || '启动器已退出')))
    proc.stdout.once('data', () => ok())
  })
  server = proc
}
async function stop() {
  if (server && server.exitCode === null) {
    const exit = once(server, 'exit')
    server.kill('SIGTERM')
    await exit
  }
  server = undefined
}
base.beforeAll(async () => {
  await mkdir(proof, { recursive: true })
  dir = await mkdtemp(join(tmpdir(), 'ais-dev02-'))
  if (useHost) {
    await cp('dist', join(dir, 'dist'), { recursive: true })
    await cp('scripts/serve.mjs', join(dir, 'scripts/serve.mjs'))
  } else {
    const pack = (await readFile('release/latest.txt', 'utf8')).trim()
    await cp(pack, dir, { recursive: true })
    const manifest = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'))
    for (const [name, digest] of Object.entries(manifest.files)) {
      expect(
        createHash('sha256')
          .update(await readFile(join(dir, name)))
          .digest('hex'),
        name,
      ).toBe(digest)
    }
    await evidence('package', manifest)
  }
  await start()
})
base.afterAll(stop)

async function offline(context: BrowserContext) {
  const requests: string[] = [],
    errors: string[] = [],
    external: string[] = []
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (['blob:', 'data:', 'about:'].includes(url.protocol)) return route.continue()
    if (url.origin !== origin) {
      external.push(url.origin)
      return route.abort()
    }
    requests.push(url.pathname)
    return route.continue()
  })
  context.on('page', (page) => {
    page.on('pageerror', (err) => errors.push(err.message))
    page.on('websocket', (socket) => external.push(socket.url()))
    page.on('console', (message) => {
      if (message.type() !== 'error') return
      // 唯一允许的资源错误来自 M2V06 主动移走 Worker。
      if (message.location().url.includes('pdf.worker') && message.text().includes('404')) return
      errors.push(message.text())
    })
  })
  return { requests, errors, external }
}
const test = base.extend<{ isolation: void }>({
  isolation: [
    async ({ context, browser }, use, info) => {
      const log = await offline(context)
      await use()
      await evidence(info.title.slice(0, 5) + '-network', {
        mode: useHost ? 'host' : 'bundle',
        browser: browser.version(),
        ...log,
      })
      expect(log.external).toEqual([])
      expect(log.errors).toEqual([])
    },
    { auto: true },
  ],
})
const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const status = (p: Page) => p.getByRole('status')
async function open(p: Page, path = '/demo/workspace') {
  await p.goto(path)
  await expect(p.locator('main h1,main h2').first()).toBeVisible()
}
async function choose(p: Page, role: string) {
  await p.getByLabel('演示身份').selectOption(role)
  await expect(p.getByRole('heading', { name: '权限与会话' })).toBeVisible()
}
const shot = (p: Page, id: string) =>
  p.screenshot({ path: join(proof, id + '.png'), fullPage: true })
async function records(p: Page) {
  return p.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((ok, no) => {
      const req = indexedDB.open('ais-knowledge-demo')
      req.onsuccess = () => ok(req.result)
      req.onerror = () => no(req.error)
    })
    const tx = db.transaction([...db.objectStoreNames])
    const data = await Promise.all(
      [...db.objectStoreNames].map(async (name) => {
        const req = tx.objectStore(name).getAll()
        const vals = await new Promise<unknown[]>((ok, no) => {
          req.onsuccess = () => ok(req.result)
          req.onerror = () => no(req.error)
        })
        return [name, name === 'files' ? vals.map((v) => (v as Blob).size) : vals]
      }),
    )
    db.close()
    return Object.fromEntries(data)
  })
}
test('M2V01 深层刷新和静态资源', async ({ page, request }) => {
  const url = '/knowledge/A/X/preview'
  await open(page, url)
  await page.reload()
  await expect(page.locator('canvas')).toBeVisible()
  await expect(page).toHaveURL(origin + url)
  await open(page, '/not-a-route')
  await expect(page.getByText('页面未找到')).toBeVisible()
  const missing = await request.get('/assets/missing.js', { headers: { accept: 'text/html' } })
  expect(missing.status()).toBe(404)
  const response = await request.get(url, { headers: { accept: 'text/html' } })
  expect(response.headers()['content-type']).toContain('text/html')
  await evidence('M2V01', {
    url,
    html: response.headers()['content-type'],
    missing: missing.status(),
  })
})
test('M2V02 两标签冲突与原子回滚', async ({ page, context }) => {
  await open(page)
  const other = await context.newPage()
  await open(other)
  await other.getByLabel('文档名称').fill('本地未提交')
  await page.bringToFront()
  await page.getByLabel('文档名称').fill('已保存版本')
  await btn(page, '保存').click()
  await expect(status(page)).toContainText('已保存')
  await other.bringToFront()
  await btn(other, '保存').click()
  await expect(status(other)).toContainText('版本冲突')
  await expect(other.getByLabel('文档名称')).toHaveValue('本地未提交')
  const before = await records(other)
  expect(before.meta[0].revision).toBe(2)
  expect(before.audit).toHaveLength(1)
  for (const [op, msg] of [
    ['中止写入', '已回滚'],
    ['模拟配额不足', '配额不足'],
  ]) {
    await btn(other, op).click()
    await expect(status(other)).toContainText(msg)
    expect(await records(other)).toEqual(before)
  }
  await evidence('M2V02', { before, after: await records(other) })
})
test('M2V03 断点接管与交付重放', async ({ page, context }) => {
  await open(page)
  await btn(page, '接收原件').click()
  await btn(page, '领取重试任务').click()
  await expect(status(page)).toContainText('15 秒')
  const before = await records(page)
  const successor = await context.newPage()
  await open(successor)
  await btn(successor, '重新领取').click()
  await expect(status(successor)).toContainText('其他执行者')
  await page.close()
  await expect(async () => {
    await btn(successor, '重新领取').click()
    await expect(status(successor)).toContainText('已领取', { timeout: 500 })
  }).toPass({ intervals: [1000, 3000], timeout: 25000 })
  await btn(successor, '交付并丢失响应').click()
  await expect(status(successor)).toContainText('回执未知')
  const lost = await records(successor)
  await btn(successor, '交付并丢失响应').click()
  await expect(status(successor)).toContainText('请先查询')
  await btn(successor, '查询回执').click()
  await expect(status(successor)).toContainText('未重复写入')
  await btn(successor, '重放 R1').click()
  await expect(status(successor)).toContainText('忽略')
  await btn(successor, '交付并丢失响应').click()
  await expect(status(successor)).toContainText('未重复写入')
  const after = await records(successor)
  expect(after.files).toEqual([2097152])
  expect(after.versions).toHaveLength(1)
  expect(after.chunks).toHaveLength(3)
  expect(after.receipts).toHaveLength(1)
  expect(after.runs).toHaveLength(2)
  expect(after.meta[0].run).toMatchObject({ state: '成功', attempt: 2 })
  expect(lost.receipts).toEqual(after.receipts)
  await evidence('M2V03', { before, lost, after })
  await shot(successor, 'workspace')
})
test('M2V04 新标签、撤权与退出', async ({ page, context }) => {
  await context.addInitScript(() => {
    window.BroadcastChannel = class extends BroadcastChannel {
      constructor(name: string) {
        super(name)
        this.addEventListener('message', (event) => {
          if (sessionStorage.getItem('drop-next') === 'grant' && event.data.kind === 'grant') {
            sessionStorage.setItem('drop-next', 'dropped')
            event.stopImmediatePropagation()
          }
        })
      }
    }
  })
  await open(page)
  await choose(page, 'b')
  const search = page.getByLabel('搜索资料')
  await search.fill('报销')
  await search.press('ArrowDown')
  const popup = context.waitForEvent('page')
  await search.press('Meta+Enter')
  const child = await popup
  await expect(child.getByRole('heading', { name: '报销附件清单' })).toBeVisible()
  await expect(child.getByLabel('演示身份')).toHaveValue('b')
  await page.bringToFront()
  await expect(search).toHaveValue('报销')
  await expect(page.locator('.highlight')).toContainText('报销附件清单')
  await page.evaluate(() => {
    window.open = () => null
  })
  await search.press('Control+Enter')
  await expect(status(page)).toContainText('未能打开')
  await search.press('Enter')
  await expect(page).toHaveURL(/finance\/D02/)
  const admin = await context.newPage()
  await open(admin)
  await choose(admin, 'c')
  await child.evaluate(() => {
    sessionStorage.setItem('drop-next', 'grant')
    window.dispatchEvent(new Event('pagehide'))
  })
  await btn(admin, '撤销财务范围').click()
  await expect(page.getByText('资料暂不可访问')).toBeVisible()
  await expect.poll(() => child.evaluate(() => sessionStorage.getItem('drop-next'))).toBe('dropped')
  await child.bringToFront()
  await child.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(child.getByText('资料暂不可访问')).toBeVisible()
  await admin.bringToFront()
  await btn(admin, '恢复财务范围').click()
  await page.bringToFront()
  await open(page, '/demo/tools')
  await expect(btn(page, '已作废')).toBeDisabled()
  const dl = page.waitForEvent('download')
  await btn(page, '领取').click()
  expect((await dl).suggestedFilename()).toBe('office.txt')
  await shot(page, 'sessions')
  await btn(page, '退出').click()
  await expect(child.getByText('当前会话已退出')).toBeVisible()
  await child.reload()
  await expect(child.getByText('当前会话已退出')).toBeVisible()
  await expect(admin.getByText('乙的资料范围')).toBeVisible()
  await evidence('M2V04', await records(admin))
})
test('M2V05 旧结构、版本变化和复位', async ({ page, context }) => {
  const old = await context.newPage()
  await old.route('**/old-fixture', (r) =>
    r.fulfill({ contentType: 'text/html', body: '<title>fixture</title>' }),
  )
  await old.goto('/old-fixture')
  await old.evaluate(
    () =>
      new Promise<void>((ok, no) => {
        localStorage.setItem('other-test', 'untouched')
        const r = indexedDB.open('ais-knowledge-demo', 1)
        r.onupgradeneeded = () => {
          const epoch = 'legacy-1'
          r.result
            .createObjectStore('meta')
            .put({ title: '旧版标题', revision: 3, epoch, bytes: 6 }, 'active')
          r.result.createObjectStore('files').put(new Blob(['legacy']), [epoch, 'raw'])
          r.result
            .createObjectStore('versions')
            .put({ id: 'v1', doc: 'X', file: 'raw' }, [epoch, 'v1'])
          r.result.createObjectStore('chunks').put({ version: 'v1', page: 1 }, [epoch, 's1'])
        }
        r.onsuccess = () => {
          const db = r.result
          db.onversionchange = () => {
            db.close()
            document.title = 'closed'
          }
          ok()
        }
        r.onerror = () => no(r.error)
      }),
  )
  await open(page)
  await expect(old).toHaveTitle('closed')
  await expect(page.getByLabel('文档名称')).toHaveValue('旧版标题')
  const before = await records(page)
  expect(before.meta[0].revision).toBe(3)
  expect(before.meta[0].epoch).toBe('legacy-1')
  expect(before.chunks[0].version).toBe(before.versions[0].id)
  expect(before.files).toEqual([6])
  expect(before.versions[0].file).toBe('raw')
  expect(before.files).toHaveLength(1)
  page.once('dialog', (d) => d.dismiss())
  await btn(page, '复位').click()
  expect(await records(page)).toEqual(before)
  await btn(page, '模拟复位失败').click()
  await expect(status(page)).toContainText('已保留')
  expect(await records(page)).toEqual(before)
  const stale = await context.newPage()
  await stale.addInitScript(() => {
    window.BroadcastChannel = class extends BroadcastChannel {
      constructor(name: string) {
        super(name)
        this.close()
      }
    }
  })
  await open(stale)
  await stale.getByLabel('文档名称').fill('过期写入')
  await page.bringToFront()
  page.once('dialog', (d) => d.accept())
  await btn(page, '复位').click()
  await expect(page).toHaveURL(/\/home$/)
  await open(page)
  await expect(page.getByLabel('文档名称')).toHaveValue('出差样例甲')
  await stale.evaluate(() => document.querySelector('form')?.requestSubmit())
  await expect(stale).toHaveURL(/\/home$/)
  await open(stale)
  await expect(stale.getByLabel('文档名称')).toHaveValue('出差样例甲')
  const after = await records(page)
  expect(after.meta[0].epoch).not.toBe(before.meta[0].epoch)
  expect(after.files).toHaveLength(0)
  expect(after.meta[0].revision).toBe(1)
  expect(await page.evaluate(() => localStorage.getItem('other-test'))).toBe('untouched')
  await evidence('M2V05', { before, after })
})
test('M2V06 中文预览、定位和 Worker 故障', async ({ page }) => {
  const path = '/demo/pdf'
  await open(page, path)
  const pdf = page.locator('canvas')
  await expect(pdf).toBeVisible()
  await btn(page, '导入预览').click()
  await btn(page, '10').click()
  await expect(btn(page, '下一页')).toBeDisabled()
  await expect(btn(page, '12')).toHaveCount(0)
  await btn(page, '查看 v1 第 12 页末片 →').click()
  await expect(pdf).toHaveAttribute('aria-label', /本次归档需交行程单和费用凭证。/)
  const lastPage = await pdf.getAttribute('aria-label')
  await shot(page, 'pdf')
  await page.getByLabel('切换版本').selectOption('v2')
  await expect(pdf).toHaveAttribute('aria-label', /电子归档编号/)
  await page.getByLabel('切换版本').selectOption('v1')
  await page.getByRole('link', { name: '返回首页' }).click()
  await expect(page.locator('canvas')).toHaveCount(0)
  await open(page, path)
  await expect(pdf).toHaveAttribute('aria-label', /01 \/ 12/)
  const pattern = '**/*pdf.worker*'
  const worker = (await readdir(join(dir, 'dist/assets'))).find(
    (name) => name.startsWith('pdf.worker') && name.endsWith('.mjs'),
  )!
  const file = join(dir, 'dist/assets', worker)
  await rename(file, file + '.missing')
  await page.reload()
  await expect(page.getByText('文档资源加载失败')).toBeVisible({ timeout: 12000 })
  await rename(file + '.missing', file)
  const restored = page.waitForResponse(pattern)
  await btn(page, '重试').click()
  const response = await restored
  expect(response.ok()).toBe(true)
  await expect(pdf).toBeVisible()
  await expect(pdf).toHaveAttribute('aria-label', /01 \/ 12/)
  await evidence('M2V06', {
    lastPage,
    workerRecovery: response.status(),
    reopened: await pdf.getAttribute('aria-label'),
  })
})
test('M2V07 画布编辑、分支和定位', async ({ page }) => {
  // DEV09 将正式路由交给业务编辑器，M2 的故障注入保留在独立验证台。
  await open(page, '/demo/flow')
  await expect(page.locator('.node')).toHaveCount(13)
  const graph = () => page.locator('.node').allTextContents()
  const initial = await graph()
  await btn(page, '缩小').click()
  const board = page.locator('.board')
  const b = await board.boundingBox()
  await page.mouse.move(b!.x + 25, b!.y + 35)
  await page.mouse.down()
  await page.mouse.move(b!.x + 85, b!.y + 110)
  await page.mouse.up()
  const delta = await page.evaluate(() => {
    const node = document.querySelector('[data-node="1"]')!.getBoundingClientRect()
    const path = document.querySelector('.world path') as SVGPathElement
    const p = path.getPointAtLength(0).matrixTransform(path.getScreenCTM()!)
    return [p.x - node.left - node.width / 2, p.y - node.bottom]
  })
  expect(delta.every((n) => Math.abs(n) < 1)).toBe(true)
  await btn(page, '定位节点 13').click()
  await expect(page.locator('[data-node="13"]')).toBeInViewport()
  await btn(page, '定位节点 2').click()
  await btn(page, '插入').click()
  await btn(page, '下移').click()
  await expect(page.getByTestId('validation')).toContainText('正常')
  const moved = await graph()
  await btn(page, '删除').click()
  await expect(page.locator('.node')).toHaveCount(13)
  await btn(page, '定位节点 4').click()
  await btn(page, '删除').click()
  await expect(page.getByTestId('validation')).toContainText('节点 9')
  await expect(btn(page, '发布检查')).toBeDisabled()
  await btn(page, '撤销').click()
  await expect(page.getByTestId('validation')).toContainText('正常')
  await btn(page, '添加循环').click()
  await expect(page.getByTestId('validation')).toContainText('循环')
  await btn(page, '撤销').click()
  await btn(page, '跨分支引用').click()
  await expect(page.getByTestId('validation')).toContainText('#7 JSON')
  await expect(btn(page, '发布检查')).toBeDisabled()
  await btn(page, '撤销').click()
  await expect(page.getByText('#9 ← #4 · JSON')).toBeVisible()
  await expect(page.getByText('#10 ← #5 · 切片')).toBeVisible()
  await evidence('M2V07', { initial, moved, delta, restored: await graph() })
  await shot(page, 'canvas')
})
test('M2V08 独立目录冷启动、占用与重启', async ({ page }) => {
  await open(page)
  const other = launch()
  let stderr = ''
  other.stderr.on('data', (c) => (stderr += c))
  const [code] = await once(other, 'exit')
  expect(code).toBe(1)
  expect(stderr).toContain(String(previewPort))
  await page.getByLabel('文档名称').fill('重启保留')
  await btn(page, '保存').click()
  await expect(status(page)).toContainText('保存')
  await stop()
  await start()
  await page.reload()
  await expect(page.getByLabel('文档名称')).toHaveValue('重启保留')
  await evidence('M2V08', {
    port: previewPort,
    occupied: stderr.trim(),
    stored: (await records(page)).meta[0].title,
  })
})
