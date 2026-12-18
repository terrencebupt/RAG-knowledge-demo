import type { Agent } from '../domain/agents'
import {
  appendEdition,
  compose,
  candidateValid,
  outlineError,
  type Outline,
  type Article,
  type Rewrite,
} from '../domain/agentWriting'
import type { Meta, Role } from '../domain/model'
import type { WriteTable } from '../infra/database'
import type { WorkTarget } from './agentWork'
import { pickSource } from './agentSources'
export type WritingCommand = WorkTarget &
  (
    | { op: 'compose'; outline: Outline }
    | { op: 'saveArticle'; texts: string[] }
    | { op: 'rewrite'; request: Rewrite; attempt: number }
    | { op: 'accept' | 'reject'; attempt: number }
    | { op: 'finalize' | 'reopen' }
    | { op: 'confirmSource'; paragraph: string }
    | { op: 'restore'; n: number }
  )
export async function applyWriting(
  m: Meta,
  table: WriteTable,
  a: Agent,
  user: Role,
  cmd: WritingCommand,
  w: Article | undefined,
  now: number,
) {
  const { object: id, channel, version } = cmd
  const debug = channel === '调试',
    session = m.sessions[user].revision
  if (cmd.op === 'compose') {
    if (w || cmd.revision !== 0 || version !== (debug ? a.revision : a.versions.length))
      throw Error('应用或稿件已更新，请刷新')
    const config = debug ? a.draft : a.versions[version - 1]?.config
    const c = config?.writing,
      o = cmd.outline
    if (!c) throw Error('模板不可用')
    const error = outlineError(c, o)
    if (error) throw Error(error)
    const source = o.sourceKey
      ? await pickSource(m, table, user, debug ? user : a.owner, config, o.sourceKey, false)
      : undefined
    const entry: Article = {
      id,
      user,
      channel,
      version,
      session,
      created: now,
      updated: now,
      revision: 0,
      attempt: 0,
      due: 0,
      config: structuredClone(c),
      outline: structuredClone(o),
      source,
      editions: [],
    }
    appendEdition(entry, compose(c, o, source), '确认大纲', now)
    ;(a.articles ??= []).push(entry)
    return '初稿已保存'
  }
  if (!w || w.version !== version || w.channel !== channel || w.revision !== cmd.revision)
    throw Error('稿件已更新，请对照最新修订')
  const latest = w.editions.at(-1)!
  if (cmd.op === 'restore') {
    const old = w.editions.find((e) => e.n === cmd.n)
    if (!old || old.n === latest.n) throw Error('请选择历史版本')
    appendEdition(w, old.parts, '恢复 v' + old.n, now)
  } else if (cmd.op === 'reopen' && latest.final) {
    appendEdition(w, latest.parts, '定稿后再编辑', now)
  } else if (latest.final) throw Error('定稿只读')
  else if (cmd.op === 'saveArticle') {
    if (cmd.texts.length !== latest.parts.length) throw Error('段落已变化')
    const parts = latest.parts.map((p, i) =>
      p.text === cmd.texts[i] ? p : { ...p, text: cmd.texts[i], pending: p.reference },
    )
    if (!parts.some((p, i) => p !== latest.parts[i])) throw Error('正文没有修改')
    appendEdition(w, parts, '人工编辑', now)
  } else if (cmd.op === 'confirmSource') {
    if (!w.source || !latest.parts.some((p) => p.id === cmd.paragraph && p.pending))
      throw Error('引用已变化')
    appendEdition(
      w,
      latest.parts.map((p) => (p.id === cmd.paragraph ? { ...p, pending: false } : p)),
      '人工核对依据',
      now,
    )
  } else if (cmd.op === 'rewrite') {
    const { target } = cmd.request
    if (
      cmd.attempt !== w.attempt ||
      w.due ||
      (target && !latest.parts.some((p) => p.id === target))
    )
      throw Error('改写请求已变化')
    w.attempt++
    w.session = session
    w.candidate = {
      ...cmd.request,
      attempt: w.attempt,
      base: latest.n,
      before: structuredClone(latest.parts),
      after: [],
      state: '生成中',
    }
    w.due = now + 1300
    return ''
  } else if (cmd.op === 'accept' || cmd.op === 'reject') {
    const c = w.candidate
    if (!c || c.attempt !== cmd.attempt || w.session !== session) throw Error('候选已失效')
    if (cmd.op === 'reject') {
      delete w.candidate
      w.due = 0
      return '已保留原稿'
    }
    if (c.state !== '待采纳' || !candidateValid(w, c)) throw Error('候选已过期')
    appendEdition(w, c.after, '采纳' + c.mode, now)
  } else if (cmd.op === 'finalize') {
    if (w.candidate) throw Error('请先处理候选')
    appendEdition(w, latest.parts, '确认定稿', now, true)
  } else throw Error('稿件状态已变化')
  return '稿件已保存为 v' + w.revision
}
