// 仅测试项目自行构建、解压到独立目录的包。不切换系统网络，不接触用户浏览器配置。
import { chromium, expect } from '@playwright/test'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'

const offline = process.argv.includes('--offline')
if (!process.env.AIS_HOME_BUNDLE) throw Error('请用 AIS_HOME_BUNDLE 指定本次解压包目录')
const dir = resolve(process.env.AIS_HOME_BUNDLE)
const out = resolve('artifacts/dev22', offline ? 'offline' : 'preflight')
await mkdir(out, { recursive: true })
const manifest = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'))
const env = { ...process.env, PATH: '/usr/bin:/bin:/usr/sbin:/sbin' }
const check = () =>
  execFileSync(
    offline ? './断网检查.command' : './runtime/node',
    offline ? [] : ['scripts/check-bundle.mjs'],
    { cwd: dir, env, encoding: 'utf8', timeout: 8000 },
  ).trim()
const port = Number(process.env.AIS_PREVIEW_PORT ?? 4173)
const origin = 'http://127.0.0.1:' + port
const startTime = new Date()
const report = {
  source: manifest.source,
  started: startTime.toISOString(),
  offline,
  begin: check(),
  sessions: [],
}
const profile = await mkdtemp(join(tmpdir(), 'ais-dev22-profile-'))
const launch = () =>
  spawn('./启动.command', [], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] })
async function run(phase) {
  const proc = launch()
  let context
  const metrics = { phase, requests: 0, external: 0, errors: 0, assets: 0 }
  try {
    proc.stderr.on('data', (d) => process.stderr.write(d))
    await new Promise((ok, no) => {
      const timeout = setTimeout(() => no(Error('启动超时')), 8000)
      proc.once('error', no)
      proc.once('exit', () => no(Error('启动失败，请先确认端口空闲')))
      proc.stdout.once('data', (d) => {
        clearTimeout(timeout)
        if (d.toString().includes(origin)) ok()
        else no(Error('启动信息异常'))
      })
    })
    if (phase === 1) {
      const other = launch()
      let error = ''
      other.stderr.on('data', (d) => (error += d))
      const [code] = await once(other, 'exit')
      assert.equal(code, 1)
      assert.ok(error.includes(port + ' 已被占用'))
      metrics.portConflict = true
    }
    context = await chromium.launchPersistentContext(profile, {
      channel: 'chrome',
      headless: true,
      baseURL: origin,
      serviceWorkers: 'block',
      viewport: { width: 1512, height: 729 },
      locale: 'zh-CN',
      timezoneId: 'Asia/Shanghai',
      args: ['--disable-background-networking', '--disable-component-update', '--no-first-run'],
    })
    metrics.browser = context.browser()?.version()
    await context.route('**/*', (r) => {
      const url = new URL(r.request().url())
      if (['blob:', 'data:', 'about:'].includes(url.protocol)) return r.continue()
      if (url.origin !== origin) {
        metrics.external++
        return r.abort()
      }
      metrics.requests++
      if (url.pathname.startsWith('/assets/')) metrics.assets++
      return r.continue()
    })
    context.on('response', (r) => {
      if (r.status() >= 400) metrics.errors++
    })
    context.on('requestfailed', (r) => {
      if (r.failure()?.errorText !== 'net::ERR_ABORTED') metrics.errors++
    })
    const audit = (p) => {
      p.on('pageerror', () => metrics.errors++)
      p.on('console', (m) => {
        if (m.type() === 'error') metrics.errors++
      })
      p.on('websocket', () => metrics.external++)
    }
    context.pages().forEach(audit)
    context.on('page', audit)
    const p = context.pages()[0]
    p.setDefaultTimeout(6000)
    const field = p.getByLabel('文档名称')
    const click = (name) => p.getByRole('button', { name, exact: true }).click()
    const reset = async (accept) => {
      p.once('dialog', (d) => (accept ? d.accept() : d.dismiss()))
      await click('复位')
      if (accept) await expect(p).toHaveURL(/\/home$/)
    }
    const workspace = '/demo/workspace'
    const saved = '持久化验收样例'
    if (phase === 1) {
      await p.goto('/home')
      await expect(p.locator('.home-banner')).toBeVisible()
      await p.goto(workspace)
      await expect(field).toHaveValue('出差样例甲')
      await p.evaluate(() => localStorage.setItem('dev22-other-project', 'preserve'))
      await field.fill(saved)
      await click('保存')
      await expect(p.getByRole('status')).toContainText('已保存')
      await p.reload()
      await expect(field).toHaveValue(saved)
      await reset(false)
      await p.reload()
      await expect(field).toHaveValue(saved)
      metrics.savedAfterCancel = true
    } else if (phase === 2) {
      await p.goto(workspace)
      await expect(field).toHaveValue(saved)
      await click('模拟复位失败')
      await expect(p.getByRole('status')).toContainText('已保留原数据')
      await p.reload()
      await expect(field).toHaveValue(saved)
      const q = await context.newPage()
      await q.goto('/demo/tools')
      await q.getByLabel('演示身份').selectOption('b')
      await expect(q.getByLabel('演示身份')).toHaveValue('b')
      await reset(true)
      await expect(q).toHaveURL(/\/home$/)
      await q.goto('/demo/tools')
      await expect(q.getByLabel('演示身份')).toHaveValue('a')
      metrics.rollbackAndReset = true
    } else {
      await p.goto('/home')
      await expect(p.locator('.home-banner')).toBeVisible()
      await expect(p.getByRole('dialog')).toHaveCount(0)
      await p.goto(workspace)
      await expect(field).toHaveValue('出差样例甲')
      await expect(p.getByLabel('演示身份')).toHaveValue('a')
      metrics.initialAfterRestart = true
    }
    assert.equal(await p.evaluate(() => localStorage.getItem('dev22-other-project')), 'preserve')
    metrics.otherProjectPreserved = true
  } finally {
    try {
      await context?.close()
    } finally {
      if (proc.exitCode === null && proc.signalCode === null) {
        const done = once(proc, 'exit')
        proc.kill('SIGINT')
        await done
      }
    }
  }
  assert.equal(metrics.external + metrics.errors, 0, JSON.stringify(metrics))
  assert(metrics.assets > 0)
  report.sessions.push(metrics)
  console.log('通过启动轮次', phase, metrics.requests, '个本地请求')
}
for (const n of [1, 2, 3]) await run(n)
// 独立包再启动一次，复用主链路脚本与网络审计。所有测试均使用新上下文。
const child = spawn(
  process.execPath,
  [
    'node_modules/@playwright/test/cli.js',
    'test',
    '-c',
    'playwright.site.config.ts',
    '--grep',
    'A10 |T31|T32|U80|J0[1-6]|L40、43|V30–32 独立检索',
    '--workers=3',
  ],
  {
    stdio: 'inherit',
    env: { ...process.env, AIS_HOME_BUNDLE: dir, AIS_DELIVERY_RESULTS: join(out, 'subset.json') },
  },
)
assert.equal((await once(child, 'exit'))[0], 0)
const subset = JSON.parse(await readFile(join(out, 'subset.json'), 'utf8'))
const tests = subset.suites.flatMap((s) => s.specs)
assert.equal(
  subset.stats.unexpected + subset.stats.skipped + subset.stats.flaky + subset.errors.length,
  0,
)
assert(
  tests.every(
    (s) => s.ok && s.tests.every((t) => t.results.length === 1 && t.results[0].status === 'passed'),
  ),
)
report.cases = tests.map((s) => s.title)
report.recovery = tests
  .filter((s) => s.tests.some((t) => t.annotations.some((a) => a.type === 'T32')))
  .map((s) => s.title)
assert.equal(report.recovery.length, 10)
assert(report.cases.length >= 21)
for (const name of ['A10', 'T31', 'T32', 'U80', 'J01', 'J02', 'J03', 'J04', 'J05', 'J06'])
  assert(
    report.cases.some((t) => t.includes(name)),
    name,
  )
report.end = check()
report.durationMs = Date.now() - startTime.getTime()
await writeFile(join(out, 'delivery.json'), JSON.stringify(report, null, 2) + '\n')
console.log('验收完成', report.durationMs, 'ms')
