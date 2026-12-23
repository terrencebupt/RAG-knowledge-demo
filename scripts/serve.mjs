import { createServer } from 'node:http'
import { readFile, realpath } from 'node:fs/promises'
import { resolve, extname, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
const port = Number(process.env.AIS_PREVIEW_PORT ?? 4173)
if (!Number.isInteger(port) || port < 1024 || port > 65535)
  throw Error('预览端口应为 1024–65535 的整数')
const root = await realpath(fileURLToPath(new URL('../dist/', import.meta.url)))
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pdf': 'application/pdf',
  '.json': 'application/json',
  '.bcmap': 'application/octet-stream',
  '.pfb': 'application/octet-stream',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
}
const server = createServer(async (req, res) => {
  const fail = (code) => {
    res.writeHead(code, { 'Content-Type': 'text/plain' })
    res.end(String(code))
  }
  if (!['GET', 'HEAD'].includes(req.method)) return fail(405)
  if (req.headers.host !== '127.0.0.1:' + port) return fail(400)
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname)
    const html =
      req.headers.accept?.includes('text/html') &&
      !extname(path) &&
      !/^\/(assets|samples)(\/|$)/.test(path)
    const file = await realpath(resolve(root, html ? 'index.html' : '.' + path))
    if (!file.startsWith(root + sep) || !types[extname(file)]) return fail(404)
    const bytes = await readFile(file)
    res.writeHead(200, {
      'Content-Type': types[extname(file)],
      'Content-Length': bytes.length,
      'Content-Security-Policy':
        "default-src 'self'; object-src 'none'; connect-src 'self'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data: blob:; frame-ancestors 'none'; base-uri 'none'",
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    })
    res.end(req.method === 'HEAD' ? undefined : bytes)
  } catch {
    fail(404)
  }
})
server.on('error', (err) => {
  console.error(
    err.code === 'EADDRINUSE' ? '端口 ' + port + ' 已被占用，请先关闭已有实例。' : err.message,
  )
  process.exitCode = 1
})
server.listen(port, '127.0.0.1', () =>
  console.log('AIS 本地验证台 http://127.0.0.1:' + port + '/home    Ctrl+C 停止'),
)
