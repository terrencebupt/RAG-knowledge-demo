// Keep only local fixture records, relative resource paths and timings. No trace or host paths.
import { readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import assert from 'node:assert/strict'
const root = 'artifacts/dev02'
const json = async (name) => JSON.parse(await readFile(join(root, name + '.json'), 'utf8'))
const [pack, report] = await Promise.all([json('package'), json('playwright')])
assert.equal(
  pack.lock,
  createHash('sha256')
    .update(await readFile('package-lock.json'))
    .digest('hex'),
)
assert.equal(report.stats.expected, 8)
for (const k of ['unexpected', 'flaky', 'skipped']) assert.equal(report.stats[k], 0)
const specs = report.suites.flatMap((s) => s.specs)
const result = {
  source: pack.source,
  runtime: pack.node,
  platform: pack.platform,
  lock: pack.lock,
  schema: pack.schema,
  seed: pack.seed,
  started: report.stats.startTime,
  elapsedMs: report.stats.duration,
  checks: {},
}
for (let i = 1; i <= 8; i++) {
  const id = 'M2V0' + i
  const test = specs.find((s) => s.title.startsWith(id)).tests[0]
  const run = test.results[0]
  assert.equal(run.status, 'passed')
  const log = await json(id + '-network')
  assert.equal(log.mode, 'bundle')
  assert.equal(log.external.length + log.errors.length, 0)
  const paths = [...new Set(log.requests)]
  assert(paths.some((p) => p.endsWith('.js')))
  for (const path of paths.filter((p) => p.startsWith('/assets/'))) {
    assert(pack.files['dist' + path], path)
  }
  const records = await json(id)
  result.checks[id] = {
    browser: log.browser,
    durationMs: run.duration,
    status: run.status,
    external: log.external,
    errors: log.errors,
    paths,
    records,
  }
}
await writeFile(join(root, 'report.json'), JSON.stringify(result, null, 2) + '\n')
console.log('已核对独立包版本与 8 项浏览器验证，记录位于 ' + root + '/report.json')
