import { createHash } from 'node:crypto'
import { readFile, lstat } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

const root = fileURLToPath(new URL('../', import.meta.url))
const manifest = JSON.parse(await readFile(join(root, 'manifest.json'), 'utf8'))
if (
  manifest.platform !== process.platform + '-' + process.arch ||
  manifest.node !== process.version
)
  throw Error('运行环境与清单不一致，请使用本包运行时。')
for (const name of [
  '启动.command',
  'runtime/node',
  'scripts/serve.mjs',
  'dist/index.html',
  '演示手册.txt',
]) {
  if (!Object.hasOwn(manifest.files, name)) throw Error('清单缺少 ' + name)
}
for (const [file, expected] of Object.entries(manifest.files)) {
  const path = join(root, file)
  if (
    !path.startsWith(root) ||
    !(await lstat(path)).isFile() ||
    createHash('sha256')
      .update(await readFile(path))
      .digest('hex') !== expected
  )
    throw Error('文件校验失败，请从原始压缩包重新解压。异常文件为 ' + file)
}
console.log(
  '通过文件校验，共 ' +
    Object.keys(manifest.files).length +
    ' 项。版本 ' +
    manifest.source.slice(0, 7),
)
if (process.argv.includes('--offline')) {
  const {
    status,
    stdout: info,
    stderr,
  } = spawnSync('/usr/sbin/scutil', ['--nwi'], { encoding: 'utf8' })
  // 断开后 macOS 可能省略接口汇总行。同步检查路由表，排除仅限单接口的 IPv6 虚拟路由。
  const noDefaultRoute = ['inet', 'inet6'].every((family) => {
    const routes = spawnSync('/usr/sbin/netstat', ['-rn', '-f', family], { encoding: 'utf8' })
    if (routes.status !== 0 || routes.stderr || !routes.stdout.includes('Destination')) return false
    return routes.stdout.split('\n').every((row) => {
      const [destination, , flags] = row.trim().split(/\s+/)
      return destination !== 'default' || (family === 'inet6' && flags?.includes('I'))
    })
  })
  const known =
    /No network information|Network information|No IPv4 states found|Network interfaces:/i.test(
      info,
    )
  if (
    status !== 0 ||
    stderr ||
    !known ||
    !noDefaultRoute ||
    /^Network interfaces:[ \t]*\S/m.test(info)
  ) {
    console.error('当前仍有网络连接或无法确认状态。断开 Wi-Fi、网线及其他外网连接后再检查。')
    process.exitCode = 2
  } else
    console.log(
      '当前系统未报告活动外网接口。请保持断网，双击「启动.command」，按演示手册完成验收。',
    )
}
