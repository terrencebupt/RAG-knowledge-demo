import { spec } from '../domain/flowCatalog'
import {
  advanceUnit,
  claim,
  currentStep,
  currentUnit,
  execution,
  failStep,
  nextStep,
  owns,
  releaseOf,
  runId,
  running,
  stamp,
  stop,
  unitLabel,
  type Execution,
} from '../domain/execution'
import { allows } from '../domain/flowAccess'
import { sampleInput, simulate, type Result } from '../domain/flowPreview'
import { check } from '../domain/graph'
import {
  copy,
  current,
  permitted,
  titles,
  type Flow,
  type Graph,
  type Job,
  type Receipt,
} from '../domain/pipeline'
import { attempt, startAttempt } from '../domain/documents'
import type { Meta, Role } from '../domain/model'
import type { WriteTable } from '../infra/database'
import { scopeFor, sourceFor, writeTarget } from './handoff'
import type { DocumentIntent } from './documents'

export type Control = { op: 'cancel' | 'retry' | 'verify' | 'restart'; job: string }
const activeFlow = (m: Meta, j: Job) => m.studio!.flows.find((f) => f.id === j.flow)
function sourceState(m: Meta, j: Job) {
  const x = j.exec!,
    r = x.source
  if (!r) return
  const doc = m.knowledge.libraries
    .find((l) => l.id === r.library)
    ?.items.find((i) => i.id === r.item)
  const v = doc?.versions?.at(-1)
  if (!v || !doc || !v.held || v.flowJob !== j.id || v.n !== r.version) return
  if (j.state === '运行失败' || j.state === '已取消') {
    doc.process = v.stage = j.state === '已取消' ? '已取消' : '处理失败'
    v.reason = attempt(v)!.result = j.reason ?? '流程已取消'
  } else if (j.state === '运行中') doc.process = v.stage = '解析中'
}
function sourceGraph(g: Graph, j: Job) {
  const r = j.exec?.source
  if (!r) return g
  const graph = copy(g)
  for (const n of graph.nodes)
    if (n.kind === 'write') {
      n.target = r.library
      n.folder = r.folder
      n.document = r.item
      n.update = true
      n.base = r.version
    }
  return graph
}
export function attachImport(
  m: Meta,
  role: Role,
  library: string,
  x: Extract<DocumentIntent, { op: 'upload' }>,
) {
  if (!x.workflow) return
  const f = m.studio!.flows.find((f) => f.id === x.workflow!.id),
    live = f && current(f)
  const doc =
    m.knowledge.libraries.find((l) => l.id === library)?.items.find((i) => i.id === x.target) ??
    m.knowledge.libraries.find((l) => l.id === library)?.items[0]
  const v = doc?.versions?.at(-1)
  if (
    !f ||
    !live ||
    live.n !== x.workflow.n ||
    !f.enabled ||
    !allows(f, role, 'run') ||
    live.graph.nodes[0].kind !== 'upload' ||
    !live.graph.nodes[0].formats.includes('PDF') ||
    (live.graph.nodes[0].options.maxMB ?? 1024) < 2 ||
    live.graph.nodes.filter((n) => n.kind === 'write').length !== 1 ||
    !doc ||
    !v ||
    v.format !== 'pdf' ||
    v.bytes !== 2097152 ||
    x.files.length !== 1 ||
    x.files[0].path.length
  )
    throw Error('请使用单个样例 X 和可执行的单目标上传流程')
  const id = runId()
  const exec = execution(live.graph, role, id, v.fault === '解析' ? '首次解析失败' : '正常')
  exec.source = { library, item: doc.id, version: v.n, folder: doc.parent }
  const j: Job = {
    id,
    flow: f.id,
    n: live.n,
    key: 'import:' + attempt(v)!.id,
    at: stamp(),
    actor: role,
    state: '等待中',
    exec,
  }
  v.held = true
  v.flowJob = id
  delete v.due
  if (v.fault === '解析') delete v.fault
  const problems = check(sourceGraph(live.graph, j), scopeFor(m, role), exec.created)
  if (problems.length) throw Error(problems[0].reason)
  const graph = sourceGraph(live.graph, j)
  const target = graph.nodes.find((n) => n.kind === 'write')!
  const path = simulate(graph, scopeFor(m, role).libraries)
  if (path.find((row) => row.id === target.id)?.state === '跳过')
    throw Error('本次样例不会经过写入节点，请更换流程')
  m.studio!.jobs.unshift(j)
}

function pinReceipt(j: Job, r: Receipt) {
  const list = (j.receipts ??= [])
  if (!list.some((v) => v.delivery === r.delivery)) list.push(r)
}
function retry(m: Meta, j: Job, f: Flow, role: Role, restart: boolean) {
  const x = j.exec!
  if (!f.enabled) throw Error('流程已停用，不能重试')
  if (x.retryId) return '已有后续运行 · ' + x.retryId
  if (x.pending || j.state !== (restart ? '已取消' : '运行失败')) throw Error('运行状态已变化')
  const release = releaseOf(m.studio!, j)
  if (!release || x.needsRevision) throw Error('请修改配置并发布新版本后重新触发')
  const units = x.units.filter((u) =>
    restart ? ['已取消', '未执行'].includes(u.state) : u.state === '失败',
  )
  if (!units.length) throw Error('没有可重试的文件')
  const graph = sourceGraph(release.graph, j)
  const scope = scopeFor(m, role)
  if (x.source) sourceFor(m, j, role)
  const issues = check(graph, scope, x.created)
  if (issues.length && !j.receipts?.length) throw Error(issues[0].reason)
  const id = runId(),
    now = Date.now()
  const exec = execution(
    graph,
    role,
    x.root,
    '正常',
    now,
    units.map((u) => u.slot),
  )
  exec.retryOf = j.id
  exec.source = x.source
  exec.units = units.map((unit) => {
    const u = copy(unit)
    u.state = '等待中'
    for (const [i, step] of u.steps.entries()) {
      if (i < u.cursor) continue
      step.state = '未执行'
      step.elapsed = 0
      delete step.reason
    }
    return u
  })
  if (x.source && !j.receipts?.length) {
    const { doc, v } = sourceFor(m, j, role)
    if (!v.held) throw Error('当前版本已处理')
    v.flowJob = id
    startAttempt(v, role, now)
    delete v.due
    doc.process = v.stage
  }
  x.retryId = id
  m.studio!.jobs.unshift({
    id,
    actor: role,
    n: j.n,
    flow: j.flow,
    at: stamp(now),
    key: id,
    state: '等待中',
    exec,
    receipts: copy(j.receipts ?? []),
  })
  return '已创建关联运行 · ' + id
}
export async function control(m: Meta, t: WriteTable, role: Role, command: Control) {
  const j = m.studio!.jobs.find((j) => j.id === command.job),
    x = j?.exec,
    f = j && activeFlow(m, j)
  if (!j || !x || !f || !allows(f, role, 'run')) throw Error('无执行权限或运行已失效')
  const now = Date.now()
  if (command.op === 'retry' || command.op === 'restart')
    return retry(m, j, f, role, command.op === 'restart')
  if (!running(j)) throw Error('运行已经结束')
  if (command.op === 'cancel') {
    if (x.pending) throw Error('正在核对写入结果，暂不可取消')
    if (j.state === '等待中') {
      stop(j, now)
      sourceState(m, j)
      return '已取消等待任务'
    }
    x.cancel = true
    x.due = now
    return '将在下一个安全点停止'
  }
  if (!x.pending) throw Error('无需核对回执')
  authorized(m, j)
  if (x.pending.checks++ === 0) return '结果仍未知，未重新写入，请再次核对'
  const receipt: Receipt | undefined = await t('commands').get([
    m.epoch,
    'delivery',
    x.pending.delivery,
  ])
  const step = currentStep(x)
  delete x.pending
  if (receipt) {
    pinReceipt(j, receipt)
    step.state = '成功'
    step.output = '已核对接收 · ' + receipt.count + ' 片'
    nextStep(j, now)
    return '目标已接收，仅补记回执'
  }
  step.state = '未执行'
  x.fault = '正常'
  x.due = now + 200
  return '已确认未接收，按原交付标识继续'
}
type Lease = NonNullable<Execution['lease']> & { id: string }
function authorized(m: Meta, j: Job) {
  const f = activeFlow(m, j)
  const role = j.exec!.actor
  if (
    (m.directory && !m.directory.people.some((p) => p.id === role && p.enabled)) ||
    !f ||
    !allows(f, role, 'run')
  )
    throw Error('发起人的执行权限已变化')
}
function context(m: Meta, j: Job) {
  const x = j.exec!,
    release = releaseOf(m.studio!, j)
  if (!release) throw Error('发布快照不可用')
  const graph = sourceGraph(release.graph, j)
  const step = currentStep(x),
    n = graph.nodes.find((n) => n.id === step.id)
  return { graph, n, step, slot: currentUnit(x).slot }
}
export function take(m: Meta, owner: string, now = Date.now()) {
  const lease = claim(m.studio!, owner, now)
  if (!lease) return
  const job = m.studio!.jobs.find((j) => j.id === lease.id)!
  const x = job.exec!
  const { graph, n, slot } = context(m, job)
  const input = sampleInput()
  const needsData =
    !x.cancel && job.state === '运行中' && !!n && !(x.fault === '批量部分失败' && slot === 2)

  if (x.source) {
    const r = x.source
    const doc = m.knowledge.libraries
      .find((l) => l.id === r.library)
      ?.items.find((i) => i.id === r.item)
    for (const node of graph.nodes)
      if (node.kind === 'write') {
        node.title = doc?.name ?? ''
        delete node.titleRef
      }
  }
  const work = copy(graph)
  if (slot)
    for (const node of work.nodes)
      if (node.kind === 'write') {
        node.title = (node.title || input.title) + ' · ' + (slot + 1)
        delete node.titleRef
      }
  if (
    n?.kind === 'parse' &&
    (x.fault === '首次解析失败' || (x.fault === '批量部分失败' && slot === 1))
  )
    input.scenario = '解析损坏'
  if (n?.kind === 'write' && ['空间不足', '写入中断'].includes(x.fault)) input.scenario = x.fault
  return {
    lease,
    graph: work,
    accepted: new Set(
      currentUnit(x)
        .steps.filter((v) => v.state === '成功')
        .map((v) => v.id),
    ),
    input,
    libraries: needsData ? scopeFor(m, x.actor).libraries : [],
    needsData,
    needsFile: needsData && n?.kind === 'write' && !x.source,
  }
}
export async function prepareStep(work: NonNullable<ReturnType<typeof take>>) {
  const row = work.needsData ? simulate(work.graph, work.libraries, work.input, work.accepted) : []
  let file: File | undefined
  if (work.needsFile) {
    const res = await fetch('/samples/X-v1.pdf')
    if (!res.ok) throw Error('无法读取本地原件')
    file = new File([await res.blob()], '出差样例甲.pdf', { type: 'application/pdf' })
  }
  return { row, file }
}
function fail(m: Meta, j: Job, reason: string, now: number) {
  failStep(j, reason, now)
  sourceState(m, j)
}
export async function settle(
  m: Meta,
  t: WriteTable,
  lease: Lease,
  now: number,
  rows: Result[],
  file?: File,
  error?: string,
) {
  const j = m.studio!.jobs.find((v) => v.id === lease.id)
  if (!j || !owns(j, lease, now)) return false
  const x = j.exec!,
    unit = currentUnit(x)
  delete x.lease
  if (x.cancel) {
    stop(j, now)
    sourceState(m, j)
    return true
  }
  if (error) {
    fail(m, j, error, now)
    return true
  }
  authorized(m, j)
  if (j.state === '等待中') {
    j.state = '运行中'
    x.started = now
    x.due = now + 480
    unit.state = '运行中'
    currentStep(x).state = '运行中'
    sourceState(m, j)
    return true
  }
  const { graph, n, step, slot } = context(m, j)
  unit.state = '运行中'
  if (x.fault === '批量部分失败' && slot === 2) {
    for (const v of unit.steps) v.state = '跳过'
    advanceUnit(j, now, '跳过')
    return true
  }
  const row = rows.find((r) => r.id === step.id)
  step.elapsed = Math.max(1, now - (x.due ?? now) + 390)
  step.input = n?.input ? '上游 · ' + n.input.type : unitLabel(slot)
  if (row?.state === '跳过') {
    step.state = '跳过'
    nextStep(j, now)
    return true
  }
  if (n && !permitted(m.studio!.operators, n.kind, x.actor))
    throw Error('算子已停用或执行人没有使用权')
  if (n && (spec(n.kind) || ['clean', 'verify', 'label'].includes(n.kind))) {
    const issue = check(graph, scopeFor(m, x.actor), x.created).find((i) => i.id === n.id)
    if (issue) throw Error(issue.reason)
  }
  if (x.fault === '配置失效' && unit.cursor === 1) {
    x.needsRevision = true
    fail(m, j, '配置失效，请发布新版本后重新运行', now)
    return true
  }
  if (x.fault === '模型超时' && unit.cursor === 1) {
    fail(m, j, '模拟模型超时', now)
    return true
  }
  if (x.source && !j.receipts?.length) sourceFor(m, j, x.actor)
  if (
    n?.kind === 'write' &&
    !scopeFor(m, x.actor).libraries.some(
      (l) => l.id === n.target && l.state === '使用中' && l.level >= 4,
    )
  )
    throw Error('目标库已不可写，请核对权限和库状态')
  if (row?.state === '失败' || row?.state === '未执行') {
    fail(m, j, row.reason ?? '节点失败', now)
    return true
  }
  if (n?.kind === 'write') {
    const scope = scopeFor(m, x.actor),
      l = scope.libraries.find((l) => l.id === n.target)
    const problem = check(graph, scope, x.created).find((i) => i.id === n.id)
    if (!l || problem) throw Error(problem?.reason ?? '目标权限已变化')
    const delivery = [x.root, slot, n.id, l.id, n.folder, n.document || 'new', n.base].join('/')
    const unknown = x.fault.startsWith('回执超时')
    if (x.fault !== '回执超时 · 未接收') {
      const receipt = await writeTarget(m, t, j, x.actor, n, l, rows, file, delivery, slot)
      if (!unknown) pinReceipt(j, receipt)
      step.output = '知识库接收 ' + receipt.count + ' 片'
    }
    if (unknown) {
      x.pending = { delivery, since: now, checks: 0 }
      delete x.due
      step.state = '核对中'
      step.output = '正在核对写入结果'
      return true
    }
  } else if (n?.kind === 'notify' || step.id === 'notice') {
    x.notification = x.root + ':notify:' + slot + ':' + step.id
    if (x.fault === '必需通知失败') {
      fail(m, j, '必需通知发送失败，保留已有交付', now)
      return true
    }
    if (x.fault === '可选通知失败') x.warning = '可选通知失败，其他步骤已完成'
    step.output = x.warning ?? '模拟通知已完成，未外发'
  } else {
    step.output =
      n?.kind === 'split'
        ? row?.out.count + ' 片'
        : n?.kind === 'parse'
          ? 'MD 文件、JSON 文件'
          : n?.kind === 'end'
            ? '所选路径结束'
            : n
              ? titles[n.kind] + (spec(n.kind) ? ' · 本地模拟完成' : '完成')
              : '完成'
  }
  step.state = '成功'
  nextStep(j, now)
  return true
}
