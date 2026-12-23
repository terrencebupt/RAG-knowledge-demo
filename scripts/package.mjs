import { mkdir, cp, readFile, writeFile, chmod, rename, readdir, mkdtemp } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { join, basename } from 'node:path'
import { platform, arch } from 'node:process'
const target = platform + '-' + arch
if (target !== 'darwin-arm64')
  throw Error('当前独立运行时仅支持 Apple Silicon。其他平台请用 npm run preview。')
await mkdir('release', { recursive: true })
const digest = async (p) =>
  createHash('sha256')
    .update(await readFile(p))
    .digest('hex')
const release = 'node-v24.21.0-darwin-arm64'
const archive = 'tmp/' + release + '.tar.xz'
const checksum = '6239d4cf92d864487ec8cd3615038f7b67e7f58b77b21cd2f09ea9fbd68065fe'
if ((await digest(archive)) !== checksum) throw Error('运行时下载不完整或校验失败')
const out = await mkdtemp('release/AIS-')
await mkdir(join(out, 'runtime'))
execFileSync('/usr/bin/tar', [
  '-xf',
  archive,
  '-C',
  join(out, 'runtime'),
  '--strip-components=1',
  release + '/bin/node',
  release + '/LICENSE',
])
await rename(join(out, 'runtime/bin/node'), join(out, 'runtime/node'))
await Promise.all([
  cp('dist', join(out, 'dist'), { recursive: true }),
  cp('scripts/serve.mjs', join(out, 'scripts/serve.mjs')),
])
const runtime = join(out, 'runtime/node')
await chmod(runtime, 0o755)
const node = execFileSync(runtime, ['--version'], { encoding: 'utf8' }).trim()
if (node !== 'v24.21.0') throw Error('运行时版本与预期不一致')
const lock = JSON.parse(await readFile('package-lock.json', 'utf8'))
const licenses = []
for (const [key, info] of Object.entries(lock.packages)) {
  if (!key || info.dev || key.includes('@napi-rs/') || key.endsWith('/canvas')) continue
  const name = key.replace(/^.*node_modules\//, '')
  let files
  try {
    files = await readdir(key)
  } catch {
    continue
  }
  const legal = files.filter((f) => /^(license|licence|copyright|notice)([.-]|$)/i.test(f))
  licenses.push(name + ' ' + info.version + ' · ' + info.license)
  for (const file of legal) {
    const dest = join(out, 'licenses', name + '-' + info.version, basename(file))
    await cp(join(key, file), dest, { recursive: true })
  }
}
await writeFile(join(out, '第三方组件.txt'), licenses.join('\n'))
await writeFile(
  join(out, '启动.command'),
  '#!/bin/sh\ncd "$(dirname "$0")" || exit 1\nexec ./runtime/node scripts/serve.mjs\n',
  { mode: 0o755 },
)
await cp('scripts/check-bundle.mjs', join(out, 'scripts/check-bundle.mjs'))
await writeFile(
  join(out, '断网检查.command'),
  '#!/bin/sh\ncd "$(dirname "$0")" || exit 1\nexec ./runtime/node scripts/check-bundle.mjs --offline\n',
  { mode: 0o755 },
)
const manual = await readFile('docs/05-演示说明.md', 'utf8')
const plain = manual.replace(/^#+ /gm, '').replaceAll('**', '').replaceAll('`', '')
await writeFile(join(out, '演示手册.txt'), plain)
await writeFile(
  join(out, '使用说明.txt'),
  plain.split('二、十分钟演示路线')[0] + '\n完整步骤见同目录「演示手册.txt」。\n',
)
const manifest = {
  platform: target,
  node,
  lock: await digest('package-lock.json'),
  source:
    process.env.SOURCE_REVISION ||
    execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
  runtimeSHA256: checksum,
  schema: 2,
  seed: 1,
  files: {},
}
for (const path of await readdir(out, { recursive: true, withFileTypes: true })) {
  if (path.isFile()) {
    const file = join(path.parentPath, path.name)
    manifest.files[file.slice(out.length + 1)] = await digest(file)
  }
}
await writeFile(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2))
await writeFile('release/.latest.tmp', out)
await rename('release/.latest.tmp', 'release/latest.txt')
console.log('独立包', out, node)
