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
await writeFile(
  join(out, '使用说明.txt'),
  '在 Apple Silicon Mac 上打开 启动.command，然后用 Chrome 打开 http://127.0.0.1:4173/home 。停止请在终端按 Ctrl+C。\n打开 http://127.0.0.1:4173/workbench 进入工作台，点配置工作台添加收藏组件并发布。可在 /demo/tools 载入待办样例。打开 /knowledge 体验知识库。可先进入差旅制度库查看目录和权限，或创建通用库。进入「全部」上传文件，选择 12 页 PDF 样例，确认导入后可在头像的任务队列查看进度。DOCX、XLSX 仅支持内置样例。\n在 /knowledge/A/0/folder 点击新建体验在线编辑与模板，或选择资料进行批量操作。访问 /knowledge/S/T1/preview 体验结构表映射、发布与导出。/knowledge/A/map-index 提供异常节点重试。数据库和 API 均为本地模拟。\n访问 /flow 进入知识加工，从「资料入库」打开编排画布。点击检查单，修正两个空动作和预标注模型后可运行调试。调试不提交文档。从「触发样例」选择样例 X，确认接收后默认自动执行。进入运行日志查看详情、重试失败项或核对回执。手动确认模式需在日志点击交付样例。所有标签关闭后暂停，重新打开后继续。\n访问 /agent 进入智能体。打开差旅助手，提问“本次归档要交什么？”，点击引用核对第 12 页。返回后可追问或评价。点应用卡片的编辑图标可以配置知识、调试、发布、管理成员和查看反馈。问答为本地模拟。\n任务和写作为本地方案。甲分别访问 /demo/apps/T/edit 和 /demo/apps/W/edit，填写说明，绑定差旅制度库并保存，添加乙为使用者后发布。乙访问 /demo/apps/T/use 选择出差样例甲，提交后补充清单 M，查看逐项结果。访问 /demo/apps/W/use 选择相同素材，确认大纲生成初稿，改写末段后核对引用再定稿。任务与稿件保存在当前浏览器，历史按身份和渠道分开。\n访问 /knowledge-health/analytics 查看健康排行，切换评分组核对样例。访问 /knowledge/A/health 可调整权重、分派问题、配置准入和质检计划。标准复核可顺序添加甲、丙两名审批人，保存后更新文档，再按身份通过审批。访问 /knowledge/A/analysis/visits 查询正式检索或选择分析样例后查询并导出 Excel。治理均为本地模拟。\n访问 /operation/feedback-analysis 查看反馈分析。选择「统计样例」，点击负面反馈中的问题，从反馈详情查看原问答。甲可在 /operation/feedback 处理记录，在 /operation/history 查询已完成的对话、调试及渠道测试。三页默认读取本地记录，独立样例的修改不会计入本地问答。\n访问 /operation/knowledge-assets 进入知识资产分析，切换统计样例可查看人员排行与增长。访问 /operation/model-monitor 核对四次模型调用。两页支持导出 Excel。用甲在差旅制度库更新出差样例甲至 v2，版本描述填写 J04 并成功发布，可在模型统计样例核对一次向量化记录。\n从 /setting/role 打开乙的权限，修改本地演示范围，并在乙的旧标签核对搜索、正文和文件状态。/setting/institution 可预览组织导入，/setting/team 管理团队。给乙勾选智能体和知识库的接收交接权限后，从 /setting/member 办理员工交接。\n从头像打开通知、任务队列和下载中心。打开站内信查阅归档提醒，下载中心可领取报表或申请模拟附件。语言按身份保存，设备和改密仅作模拟，请勿输入真实密码。\n管理中心可从 /setting/notice 发布本地公告，在站内信查看投递结果。访问 /setting/metadata 维护字段，或从 /setting/watermark 设置文档预览水印。/setting/overview 和 /setting/fee 按虚构入账时间统计，资源包仅展示。平台、密钥、登录策略均为无效模拟，不要输入真实资料。\n按 ⌘K 搜索“报销”，点左下角头像进入管理中心。切换演示身份可打开 http://127.0.0.1:4173/demo/tools 。\n仅供虚构数据演示。浏览器本地保存数据，复位会清除本项目修改。\n',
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
