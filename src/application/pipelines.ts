import { catalog, system } from '../domain/system'
import { type Meta, type Role } from '../domain/model'
import { kbView } from '../domain/knowledge'
import { beijing } from '../domain/documents'
import { check } from '../domain/graph'
import {
  changed,
  copy,
  current,
  identity,
  permitted,
  same,
  type Flow,
  type Graph,
  type Operator,
  type Plan,
  type Studio,
} from '../domain/pipeline'
import { eventError, simulate, matchesTime } from '../domain/flowPreview'
import type { WriteTable } from '../infra/database'
import { writeTarget } from './handoff'
import { allows, memberError, type Membership } from '../domain/flowAccess'
import { execution, runId, stamp, type Fault } from '../domain/execution'
export type FlowCommand =
  | { op: 'group'; name: string }
  | { op: 'organize'; id: string; revision: number; group: string }
  | { op: 'delete'; id: string; revision: number }
  | { op: 'save'; id: string; revision: number; graph: Graph; fault?: boolean }
  | { op: 'publish'; id: string; revision: number; fault?: string }
  | { op: 'toggle'; id: string; revision: number; enabled: boolean }
  | { op: 'operator'; operator: Operator }
  | { op: 'plan'; plan: Plan }
  | {
      op: 'receive'
      id: string
      revision: number
      token: string
      manual?: boolean
      fault?: Fault
      event?: unknown
      time?: string
    }
  | { op: 'members'; id: string; revision: number; members: Membership }
  | { op: 'deliver'; job: string; fault: string }
const time = () => new Date(Date.now() + 28800000).toISOString().slice(0, 19)
export function operatorIssue(o: Operator) {
  if (!o.name.trim()) return '请输入算子名称'
  if (o.enabled && o.kind === 'notify') {
    if (!o.group) return '请选择接收群组'
    if (
      !['项目群', '运营群'].includes(o.group) ||
      o.robot !== '知识助手' ||
      o.alias !== 'local://notice'
    )
      return '请选择可用的本地通知配置'
  }
  return ''
}
function ensure(g: Graph, studio: Studio, m: Meta, role: Role, now = Date.now()) {
  const libraries = kbView(m.knowledge, role).libraries
  const issues = check(
    g,
    { role, libraries, catalog: catalog(system(m)), operators: studio.operators },
    now,
  )
  if (issues.length) throw Error('检查未通过 · ' + issues[0].reason)
  return libraries
}
export async function applyFlow(m: Meta, t: WriteTable, role: Role, x: FlowCommand, file?: File) {
  const studio = m.studio!
  if (x.op === 'group') {
    if (role !== 'a') throw Error('无分组管理权限')
    const name = x.name.trim()
    if (!name || name === '全部' || name.length > 24)
      throw Error('请使用 1–24 字的分组名称，不能为“全部”')
    const groups = (studio.groups ??= [])
    if (groups.includes(name)) throw Error('分组名称重复')
    groups.push(name)
    return '已新建分组'
  }
  const flowId =
    x.op === 'deliver' ? studio.jobs.find((j) => j.id === x.job)?.flow : 'id' in x ? x.id : ''
  const original = studio.flows.find((f) => f.id === flowId)
  if (x.op === 'organize' || x.op === 'delete') {
    if (
      !original ||
      role !== 'a' ||
      !allows(original, role, 'manage') ||
      !allows(original, role, 'edit')
    )
      throw Error('无流程管理权限')
    if (original.revision !== x.revision) throw Error('版本冲突，请重新打开')
    if (x.op === 'organize') {
      if (x.group && !studio.groups?.includes(x.group)) throw Error('分组不存在')
      original.group = x.group || undefined
      original.revision++
      return '已更新流程分组'
    }
    if (original.history.length || studio.jobs.some((j) => j.flow === original.id))
      throw Error('请保留已有发布版本或运行记录的流程，可使用停用')
    studio.flows.splice(studio.flows.indexOf(original), 1)
    return '已删除流程草稿'
  }
  const required = {
    save: 'edit',
    publish: 'publish',
    toggle: 'publish',
    members: 'manage',
    receive: 'run',
    deliver: 'run',
  } as const
  const allowed =
    x.op === 'operator'
      ? role === 'a'
      : x.op === 'plan'
        ? studio.flows.some((f) => allows(f, role, 'edit'))
        : original
          ? allows(original, role, required[x.op])
          : role === 'a' && x.op === 'save'
  if (!allowed) throw Error('无流程操作权限')
  if (x.op === 'members') {
    if (!original || x.revision !== (original.memberRevision ?? 0))
      throw Error('流程成员已更新，请重新打开')
    const issue = memberError(x.members)
    if (issue) throw Error(issue)
    original.members = x.members
    original.memberRevision = x.revision + 1
    return '流程成员已更新'
  }
  if (x.op === 'operator') {
    const o = x.operator,
      prev = studio.operators.find((v) => v.kind === o.kind)
    if (!prev || prev.revision !== o.revision) throw Error('算子配置已更新，请重载')
    const issue = operatorIssue(o)
    if (issue) throw Error(issue)
    Object.assign(prev, o, {
      users: [...new Set(o.users.filter((r) => r === 'a' || r === 'editor'))],
      revision: o.revision + 1,
    })
    return '算子配置已保存'
  }
  if (x.op === 'plan') {
    const p = x.plan
    if (
      !['clean', 'label'].includes(p.kind) ||
      !permitted(studio.operators, p.kind, role) ||
      !p.name.trim()
    )
      throw Error('请核对方案名称和算子使用权')
    if (studio.plans.some((v) => v.kind === p.kind && v.name === p.name.trim()))
      throw Error('同名方案已存在，请更名')
    studio.plans.push({ kind: p.kind, name: p.name.trim(), owner: role, options: copy(p.options) })
    return '已保存为算子配置方案'
  }
  if (x.op === 'deliver') {
    const job = studio.jobs.find((j) => j.id === x.job && j.key)
    if (!job || job.exec) throw Error('运行不可用')
    if (job.receipts?.length || job.state === '运行成功') return '已交付，未重复写入'
    role = job.actor ?? 'a'
    if (!original || !allows(original, role, 'run')) throw Error('发起人权限已变化')
    const release = studio.flows.find((f) => f.id === job.flow)?.history.find((h) => h.n === job.n)
    if (!release || !file || file.size !== 2097152) throw Error('样例或流程版本不可用')
    const graph = release.graph
    // 已接收的单次计划即使到期也能交付，但当前权限和版本基准仍须复查。
    const libraries = ensure(graph, studio, m, role, Date.parse(job.at + '+08:00'))
    const rows = simulate(graph, libraries, {
      title: '出差样例甲',
      format: 'PDF',
      bytes: file.size,
      score: 7,
      scenario: x.fault,
    })
    const failure = rows.find((r) => r.state === '失败')
    if (failure) throw Error(failure.reason)
    const writing = graph.nodes.filter(
      (n) => n.kind === 'write' && rows.some((r) => r.id === n.id && r.state === '成功'),
    )
    if (!writing.length) {
      job.state = '运行成功'
      return '样例已处理，本次没有知识库写入'
    }
    job.receipts = []
    for (const n of writing)
      job.receipts.push(
        await writeTarget(
          m,
          t,
          job,
          role,
          n,
          libraries.find((l) => l.id === n.target)!,
          rows,
          file,
          job.id + ':0:' + n.id,
          0,
        ),
      )
    job.state = '运行成功'
    return '知识库已接收，文档发布进度请查看目录'
  }
  let flow: Flow | undefined = studio.flows.find((f) => f.id === x.id)
  if (x.op === 'save') {
    if (x.fault) throw Error('模拟保存失败，输入已保留')
    const problem = identity(x.graph)
    if (problem) throw Error(problem)
    if (!flow && !x.revision) {
      if (!x.id || x.id === 'new') throw Error('流程标识无效')
      flow = {
        id: x.id,
        revision: 0,
        enabled: false,
        owner: role,
        created: beijing().slice(0, 10),
        saved: '',
        draft: x.graph,
        history: [],
      }
      studio.flows.unshift(flow)
    }
  }
  if (!flow || flow.revision !== x.revision)
    throw Error('版本冲突，已保留输入。最近保存 ' + (flow?.saved.replace('T', ' ') ?? '未知'))
  if (x.op === 'save') {
    if (flow.revision && same(flow.draft, x.graph)) return '草稿未变化'
    flow.draft = x.graph
    flow.saved = time()
    flow.revision++
    return '草稿已保存'
  }
  const live = current(flow)
  if (x.op === 'publish') {
    if (live && !changed(flow)) return '当前内容已发布'
    ensure(flow.draft, studio, m, role)
    if (x.fault === '发布失败') throw Error('模拟发布失败，已保留草稿')
    const n = (live?.n ?? 0) + 1
    flow.history.push({ actor: role, n, graph: copy(flow.draft), at: time() })
    flow.revision++
    return x.fault === '响应超时' ? '响应超时，请先核对历史版本' : '已发布 p' + n
  }
  if (!live) throw Error('请先发布流程')
  if (x.op === 'toggle') {
    if (x.enabled) ensure(live.graph, studio, m, role)
    flow.enabled = x.enabled
    flow.revision++
    return x.enabled ? '已启用，等待新触发' : '已停用，已接收任务保留'
  }
  if (!flow.enabled) throw Error('流程已停用')
  const first = live.graph.nodes[0]
  let key = x.token
  if (first.kind === 'event') {
    const issue = eventError(x.event)
    if (issue) throw Error(issue)
    key = 'event:' + (x.event as { id: string }).id.trim()
  } else if (first.kind === 'timer') {
    if (
      !x.time ||
      !Number.isFinite(Date.parse(x.time + '+08:00')) ||
      x.time <= beijing() ||
      !matchesTime(first, x.time)
    )
      throw Error('请选择有效的下一次计划时刻')
    key = 'time:' + x.time
  } else if (!first.formats.includes('PDF')) throw Error('当前触发器不接受 PDF 样例')
  if (first.kind === 'upload' && (first.options.maxMB ?? 1024) < 2)
    throw Error('样例超过上传大小限制')
  const prior = studio.jobs.find((j) => j.flow === x.id && j.key === key)
  if (prior) return '此输入已接收 · ' + prior.id
  ensure(live.graph, studio, m, role)
  if (x.fault === '批量部分失败' && live.graph.nodes.some((n) => n.kind === 'write' && n.update))
    throw Error('批量样例需要新建模式')
  const id = runId()
  // 手动交付没有执行器，需独立保留毫秒时间以区分同秒接收的运行。
  const acceptedAt = Date.now()
  studio.jobs.unshift({
    acceptedAt,
    flow: flow.id,
    key,
    id,
    actor: role,
    at: stamp(acceptedAt),
    state: '等待中',
    n: live.n,
    exec: x.manual ? undefined : execution(live.graph, role, id, x.fault, acceptedAt),
  })
  return '已接收 ' + id + ' · p' + live.n
}
