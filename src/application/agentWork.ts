import { applyWriting, type WritingCommand } from './agentWriting'
import { finishWriting } from '../domain/agentWriting'
import { access, agents, type Agent } from '../domain/agents'
import {
  advanceTask,
  planTask,
  result,
  taskError,
  type Task,
  type TaskInput,
  type WorkChannel,
  type WorkRecord,
} from '../domain/agentTasks'
import type { Meta, Role } from '../domain/model'
import type { WriteTable } from '../infra/database'
import { choices, pickSource, sourceLevel, usable } from './agentSources'
export type WorkTarget = {
  id: string
  object: string
  channel: WorkChannel
  revision: number
  version: number
}
type TaskCommand = WorkTarget &
  (
    | { op: 'submitTask'; input: TaskInput; fault: boolean }
    | { op: 'retryTask' | 'cancelTask' }
    | { op: 'formatTask'; format: string }
  )
export type WorkCommand = TaskCommand | WritingCommand
export function allowed(a: Agent, r: Role, ch: WorkChannel) {
  if (!['站内', 'SDK', '调试', '预览'].includes(ch)) return false
  return (
    access(a, r) >= (ch === '调试' || ch === '预览' ? 2 : 1) &&
    (ch === '调试' || !!a.versions.length) &&
    (ch === '调试' || ch === '站内' || a.sdk)
  )
}
export function readableWork(m: Meta, a: Agent, r: Role, w: WorkRecord) {
  return (
    w.user === r &&
    allowed(a, r, w.channel) &&
    (!w.source ||
      (sourceLevel(m, r, w.source) >= 2 &&
        usable(m, w.channel === '调试' ? r : a.owner, w.source.library)))
  )
}
export function visibleWork(m: Meta, a: Agent, r: Role) {
  return {
    articles: (a.articles ?? []).filter((w) => readableWork(m, a, r, w)),
    tasks: (a.tasks ?? [])
      .filter((w) => readableWork(m, a, r, w))
      .map((w) => {
        // 补料沿用接收时的发布范围。制度已经选定时只展示原版本。
        const source = w.source
        const version = w.channel !== '调试' && a.versions[w.version - 1]
        const options = source
          ? [
              {
                key: w.inputs.at(-1)!.sourceKey,
                label: source.scope + ' / ' + source.title + ' · v' + source.v,
              },
            ]
          : version
            ? choices(m, r, a.owner, version.config)
            : undefined
        return { ...w, options }
      }),
  }
}
export async function applyWork(
  m: Meta,
  table: WriteTable,
  user: Role,
  cmd: WorkCommand,
  now = Date.now(),
) {
  const a = agents(m).find((a) => a.id === cmd.id)
  const { channel, object: id, version } = cmd
  if (!a || !id || !m.sessions[user].active || !allowed(a, user, channel))
    throw Error('应用或渠道不可用')
  const debug = channel === '调试'
  const config = debug ? a.draft : a.versions[version - 1]?.config
  const session = m.sessions[user].revision
  const current = debug ? a.revision : a.versions.length
  const initial = { id, user, channel, version, session, revision: 1, created: now, updated: now }
  if (
    cmd.op !== 'submitTask' &&
    cmd.op !== 'retryTask' &&
    cmd.op !== 'cancelTask' &&
    cmd.op !== 'formatTask'
  ) {
    const article = a.articles?.find((w) => w.id === id)
    if (a.kind !== '写作' || (article && !readableWork(m, a, user, article)))
      throw Error('稿件不可用')
    return applyWriting(m, table, a, user, cmd as WritingCommand, article, now)
  }
  if (a.kind !== '任务' || !config?.task) throw Error('任务配置不可用')
  const t = a.tasks?.find((x) => x.id === id)
  if (
    t &&
    (!readableWork(m, a, user, t) ||
      t.channel !== channel ||
      version !== t.version ||
      cmd.revision !== t.revision)
  )
    throw Error('任务已更新或不可用，请重载')
  if (!t && (cmd.revision !== 0 || version !== current)) throw Error('应用版本已更新，请重新确认')
  if (cmd.op === 'submitTask') {
    const input = cmd.input
    if (!input.goal.trim()) throw Error('请输入任务目标')
    if (t?.state === '已取消') throw Error('已取消的任务不可变更')
    const error = taskError(t?.config ?? config.task)
    if (error) throw Error(error)
    const source = input.sourceKey
      ? (t?.source ??
        (await pickSource(m, table, user, debug ? user : a.owner, config, input.sourceKey, true)))
      : undefined
    const job: Task = t ?? {
      ...initial,
      config: structuredClone(config.task),
      inputs: [],
      attempt: 0,
      due: 0,
      state: '待补充',
      steps: [],
      results: [],
      fault: false,
    }
    planTask(job, input, now, cmd.fault)
    job.source = source
    if (!t) (a.tasks ??= []).push(job)
  } else {
    if (!t) throw Error('任务不存在')
    if (cmd.op === 'cancelTask' && ['待补充', '待执行', '执行中', '失败'].includes(t.state)) {
      cancelTask(t)
    } else if (cmd.op === 'retryTask' && t.state === '失败') {
      t.attempt++
      t.fault = false
      t.state = '待执行'
      t.due = now + 450
      for (const s of t.steps)
        if (s.state === '失败') {
          s.state = '未执行'
          s.detail = ''
        }
    } else if (
      cmd.op === 'formatTask' &&
      t.state === '已完成' &&
      cmd.format.trim() &&
      cmd.format !== t.results.at(-1)?.format
    ) {
      result(t, now, cmd.format)
    } else throw Error('任务状态或格式没有变化')
  }
  if (t) {
    t.session = session
    t.updated = now
    t.revision++
  }
  return '任务已保存'
}
function cancelTask(t: Task) {
  t.state = '已取消'
  t.due = 0
  for (const s of t.steps)
    if (s.state === '执行中') {
      s.state = '未执行'
      s.detail = '已中止'
    }
}
export function stopUnavailable(m: Meta, a: Agent) {
  for (const w of a.articles ?? [])
    if (
      w.candidate &&
      (!readableWork(m, a, w.user, w) ||
        !m.sessions[w.user].active ||
        m.sessions[w.user].revision !== w.session)
    ) {
      delete w.candidate
      w.due = 0
    }

  for (const t of a.tasks ?? [])
    if (
      t.due &&
      (!readableWork(m, a, t.user, t) ||
        !m.sessions[t.user].active ||
        m.sessions[t.user].revision !== t.session)
    ) {
      cancelTask(t)
      t.revision++
    }
}
type WorkKey = WorkTarget & {
  epoch: string
  user: Role
  due: number
  attempt: number
  input: number
}
export const workKey = (k: WorkKey) => JSON.stringify(k)
export function pendingWork(m: Meta, now = Infinity, paused?: ReadonlySet<string>) {
  const keys: WorkKey[] = []
  for (const a of agents(m))
    for (const t of [...(a.tasks ?? []), ...(a.articles ?? [])]) {
      if (!t.due || t.due > now) continue
      const key = {
        epoch: m.epoch,
        id: a.id,
        object: t.id,
        channel: t.channel,
        user: t.user,
        version: t.version,
        revision: t.revision,
        due: t.due,
        attempt: t.attempt,
        input: 'inputs' in t ? t.inputs.length : t.editions.length,
      }
      if (!paused?.has(workKey(key))) keys.push(key)
    }
  return keys
}
export function settleWork(m: Meta, k: WorkKey, failed = false, now = Date.now()) {
  if (!pendingWork(m, now).some((x) => workKey(x) === workKey(k))) return false
  const a = agents(m).find((x) => x.id === k.id)!
  const t = [...(a.tasks ?? []), ...(a.articles ?? [])].find((x) => x.id === k.object)!
  stopUnavailable(m, a)
  if (t.due) {
    if ('editions' in t) finishWriting(t, failed)
    else {
      advanceTask(t, now, failed)
      t.revision++
    }
    t.updated = now
  }
  m.seq++
  return true
}
