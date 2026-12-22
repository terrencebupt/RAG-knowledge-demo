import { system, catalog, sensitiveHit } from '../domain/system'
import { groupsOf, validPrincipal } from '../domain/permissions'
import { ranks } from '../domain/agents'
import { resolveFeedback, type Resolution } from '../domain/feedback'
import {
  access,
  agents,
  bound,
  categories,
  createAgent,
  fields,
  mergeConfig,
  official,
  pagesFor,
  type Section,
  unique,
  validateConfig,
  type Config,
  type Kind,
  type Members,
  type Turn,
} from '../domain/agents'
import { beijing } from '../domain/documents'
import { roles, type Meta, type Role } from '../domain/model'
import { permittedLink, usable } from './agentSources'
import { cancelRevoked, clearResult } from './agentAnswers'

type Change = { revision: number } & (
  | { op: 'save'; page: Section | '对话调试'; config: Config }
  | { op: 'members'; members: Members; open: boolean }
  | { op: 'delete' | 'publish' | 'sdk' }
)
export type AgentCommand = { id: string } & (
  | Change
  | { op: 'create'; kind: Kind }
  | {
      op: 'send'
      turn: string
      thread: string
      question: string
      channel: Turn['channel']
      debug?: Config
      fault?: string
    }
  | { op: 'stop' | 'retry'; turn: string; attempt: number }
  | {
      op: 'rate'
      turn: string
      revision: number
      positive: boolean
      categories: string[]
      note: string
    }
  | {
      op: 'process'
      turn: string
      revision: number
      note: string
      reason?: string
      action?: Resolution['action']
    }
)
export function applyAgent(m: Meta, r: Role, cmd: AgentCommand, now = Date.now()) {
  if (!m.sessions[r].active) throw Error('会话已失效')
  const apps = agents(m),
    a = apps.find((x) => x.id === cmd.id)
  if (cmd.op === 'create') {
    if (!['a', 'b', 'editor'].includes(r)) throw Error('没有创建权限')
    if (!a) {
      const p = system(m).prompts.at(-1)!
      const next = createAgent(cmd.id, cmd.kind, r, undefined, now)
      Object.assign(next.draft, { global: structuredClone(p), model: p.model, prompt: p.prompt })
      next.prompts[0].text = p.prompt
      apps.push(next)
    }
    return '已创建未发布应用'
  }
  if (!a || !access(a, r)) throw Error('应用不可用')
  const level = access(a, r)
  if (cmd.op === 'send') {
    const debug = cmd.channel === '调试'
    if (
      a.kind !== '对话' ||
      (debug ? level < 2 || !cmd.debug : !a.versions.length) ||
      (['SDK', '预览'].includes(cmd.channel) && !a.sdk) ||
      (cmd.channel === '预览' && level < 2)
    )
      throw Error('应用或渠道不可用')
    const question = cmd.question.trim()
    if (!question) throw Error('请输入问题')
    const duplicate = a.turns.find((t) => t.id === cmd.turn)
    if (duplicate) {
      if (
        duplicate.user !== r ||
        duplicate.thread !== cmd.thread ||
        duplicate.channel !== cmd.channel ||
        duplicate.question !== question
      )
        throw Error('重复提交的内容不一致')
      return '已接收'
    }
    if (
      a.turns.some(
        (t) =>
          t.thread === cmd.thread &&
          (t.user !== r || t.channel !== cmd.channel || t.state === '等待中'),
      )
    )
      throw Error('会话不可用或仍在回答中')
    const blocked = sensitiveHit(m, question)
    if (blocked?.input) return blocked.reply || '输入包含受限词，未提交'
    const config = debug ? cmd.debug! : a.versions.at(-1)!.config
    const error = validateConfig(config, '参数配置', catalog(system(m)))
    if (error) throw Error(error)
    if (debug && bound(config).some((id) => !usable(m, r, id))) throw Error('调试来源已失效')
    a.turns.push({
      id: cmd.turn,
      user: r,
      sessionRevision: m.sessions[r].revision,
      thread: cmd.thread,
      question,
      channel: cmd.channel,
      version: a.versions.length,
      appName: config.name,
      debug: debug ? structuredClone(config) : undefined,
      time: now,
      due: now + 1000,
      attempt: 1,
      fault: cmd.fault ?? '',
      state: '等待中',
      answer: '',
      sources: [],
      context: [],
      candidates: [],
    })
    return blocked?.web ? '已限制联网检索，仅查询有权本地知识' : ''
  }
  if ('turn' in cmd) {
    const t = a.turns.find((t) => t.id === cmd.turn)
    if (!t || (t.user !== r && cmd.op !== 'process')) throw Error('无法访问当前轮次')
    if (cmd.op === 'stop' || cmd.op === 'retry') {
      if (t.attempt !== cmd.attempt) throw Error('轮次已更新')
      if (cmd.op === 'stop' && t.state === '等待中') {
        clearResult(t, '已停止')
        return '已停止'
      }
      if (
        cmd.op === 'retry' &&
        t.state === '失败' &&
        !a.turns.some((x) => x.thread === t.thread && x.due)
      ) {
        if ((['SDK', '预览'].includes(t.channel) && !a.sdk) || (!official(t) && level < 2))
          throw Error('渠道不可用')
        clearResult(t, '等待中')
        t.sessionRevision = m.sessions[r].revision
        t.attempt++
        t.due = now + 1000
        return '正在重试'
      }
      throw Error('当前状态不能执行该操作')
    }
    const f = t.feedback
    if (!official(t) || t.state !== '已完成') throw Error('仅正式回答可评价')
    if (cmd.op === 'rate') {
      const list = cmd.positive
          ? []
          : unique(cmd.categories).sort((a, b) => categories.indexOf(a) - categories.indexOf(b)),
        note = cmd.positive ? '' : cmd.note.trim()
      if (!cmd.positive && (!list.length || list.some((x) => !categories.includes(x))))
        throw Error('请选择反馈分类')
      if (list.includes('其他') && !note) throw Error('请填写其他原因')
      if (
        f &&
        cmd.positive === f.positive &&
        note === f.note &&
        list.length === f.categories.length &&
        list.every((category) => f.categories.includes(category))
      )
        return '评价已保存'
      if ((f?.revision ?? 0) !== cmd.revision) throw Error('评价已更新，请重新确认')
      t.feedback = {
        id: f?.id ?? crypto.randomUUID(),
        at: f?.at ?? now,
        revision: cmd.revision + 1,
        positive: cmd.positive,
        note,
        categories: list,
        updated: now,
        status: cmd.positive ? '无需处理' : '待处理',
        log: [
          ...(f?.log ?? []),
          [beijing(now), roles[r], cmd.positive ? '点赞' : '点踩', ...list, note]
            .filter(Boolean)
            .join(' · '),
        ],
      }
      return '感谢你的反馈'
    }
    if (cmd.op !== 'process' || level < 3 || !f || f.positive || f.revision !== cmd.revision)
      throw Error('无处理权限或反馈已更新')
    const action = cmd.action ?? '领取'
    return resolveFeedback(f, r, { ...cmd, action }, level >= 3, [], now)
  }
  if (level < 2 || (cmd.op !== 'save' && level < 3)) throw Error('没有管理权限')
  if (a.revision !== cmd.revision) throw Error('版本冲突，请核对最新保存稿后重载')
  const touch = () => {
    a.revision++
    a.updated = now
  }
  switch (cmd.op) {
    case 'save': {
      const debug = cmd.page === '对话调试'
      if (cmd.page === '对话调试' ? a.kind !== '对话' : !pagesFor(a.kind).includes(cmd.page))
        throw Error('配置页不可用')
      const c = mergeConfig(
        a.draft,
        cmd.config,
        cmd.page === '对话调试' ? [...fields.参数配置, ...fields.知识配置] : fields[cmd.page],
      )
      const error = validateConfig(c, debug ? '参数配置' : cmd.page, catalog(system(m)))
      if (error) throw Error(error)
      if ((debug || cmd.page === '知识配置') && bound(c).some((id) => !usable(m, r, id)))
        throw Error('请移除失效来源')
      if (cmd.page === '导航配置' && c.links.some((x) => !permittedLink(m, r, x)))
        throw Error('导航目标无效')
      c.name = c.name.trim()
      c.description = c.description.trim()
      if (
        c.promptSource &&
        !catalog(system(m)).prompts.some((p) => p.id === c.promptSource) &&
        c.promptSource !== a.draft.promptSource
      )
        throw Error('提示词已失效，请重选')
      if (
        cmd.page === '基础配置' &&
        c.tags.some((id) =>
          catalog(system(m)).labels.some(
            (t) => t.id === id && (!t.enabled || !t.scopes.includes('应用')),
          ),
        )
      )
        throw Error('标签已失效，请重选')
      c.tags = unique(c.tags)
      c.questions = unique(c.questions)
      c.libraries = unique(c.libraries)
      c.links.sort((x, y) => x.order - y.order || x.at.localeCompare(y.at))
      if (c.prompt !== a.draft.prompt) a.prompts.push({ text: c.prompt, by: r, at: now })
      const before = bound(a.draft),
        after = bound(c)
      a.draft = c
      touch()
      return cmd.page === '知识配置'
        ? '已保存，新增 ' +
            after.filter((i) => !before.includes(i)).length +
            '，移除 ' +
            before.filter((i) => !after.includes(i)).length +
            '，有效来源 ' +
            after.length
        : '已保存草稿'
    }
    case 'members': {
      if (
        m.directory &&
        Object.keys(cmd.members).some(
          (k) => !validPrincipal(a, k) || !ranks.includes(cmd.members[k as keyof Members]!),
        )
      )
        throw Error('成员或角色已变化，请重新载入')
      if (cmd.members[a.owner] || cmd.members.c) throw Error('所有者和后台身份不可修改')
      if (
        level !== 4 &&
        (cmd.members[r] !== a.members[r] ||
          groupsOf(a, r).some(
            (k) => a.members[k as keyof Members] !== cmd.members[k as keyof Members],
          ))
      )
        throw Error('不能修改自己的授权')
      const before = Object.keys(a.members) as (keyof Members)[]
      const after = Object.keys(cmd.members) as (keyof Members)[]
      const added = after.filter((k) => !a.members[k]).length
      const removed = before.filter((k) => !cmd.members[k]).length
      const changed = before.filter((k) => cmd.members[k] && cmd.members[k] !== a.members[k]).length
      a.members = cmd.members
      a.open = cmd.open
      cancelRevoked(m, a)
      touch()
      return '成员与可见范围已生效，新增 ' + added + '，移除 ' + removed + '，变更 ' + changed
    }
    case 'publish': {
      const c = a.draft
      for (const page of pagesFor(a.kind)) {
        const error = validateConfig(c, page, catalog(system(m)))
        if (error) throw Error(page + ' · ' + error)
      }
      if (a.kind !== '对话' && bound(c).some((id) => !usable(m, a.owner, id) || !usable(m, r, id)))
        throw Error('知识配置 · 请移除失效来源')
      if (
        (a.kind === '写作' ? !c.writing?.allowEmpty : a.kind === '任务' || c.rag) &&
        !bound(c).some((id) => usable(m, a.owner, id) && usable(m, r, id))
      )
        throw Error('知识配置 · 请至少关联一个有效来源')
      if (c.links.some((x) => !permittedLink(m, r, x))) throw Error('导航配置 · 目标已失效')
      if (JSON.stringify(c) === JSON.stringify(a.versions.at(-1)?.config)) return '与当前发布版一致'
      a.versions.push({ config: structuredClone(c), by: r, at: now })
      touch()
      return '已发布 a' + a.versions.length
    }
    case 'sdk':
      a.sdk = !a.sdk
      cancelRevoked(m, a)
      touch()
      return a.sdk ? 'SDK 已启用' : 'SDK 已停用'
    case 'delete':
      if (level !== 4) throw Error('仅所有者可以删除')
      a.deleted = true
      a.sdk = false
      touch()
      cancelRevoked(m, a)
      return '应用已删除'
  }
}
