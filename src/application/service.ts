import {
  system,
  catalog,
  applySystem,
  settingsView,
  sensitiveHit,
  type SystemCommand,
} from '../domain/system'
import { workbook } from '../infra/workbook'
import {
  personal,
  personalView,
  applyPersonal,
  archiveBatch,
  generateSheet,
  claimFile,
  type SheetRequest,
  type Batch,
  type PersonalCommand,
} from '../domain/personal'
import { applyDirectory, dependencies, inventory, type Command } from '../domain/directory'
import { assigned, authorized, leaf } from '../domain/permissions'
import {
  applyDocument,
  contentFor,
  nextJob,
  processDue,
  readable,
  type DocumentCommand,
} from './documents'
import { recordOpen } from '../domain/assetJournal'
import { saveBoard, saveVisit, type BoardAction } from './workbench'
import { initialBoard, inScope } from '../domain/workbench'
import { published, until } from '../domain/documents'
import { available, effective, kbHits, kbView } from '../domain/knowledge'
import { applyKnowledge, type KnowledgeCommand } from '../domain/knowledgeCommands'
import { transact } from '../infra/database'
import { managementView } from './management'
import { office } from '../domain/management'
import { dispatch, schedule, recipients } from '../domain/announcements'
import { auditRows } from '../domain/audit'
import { seed, canCommit, canCollect, type Meta, type Role, type Run } from '../domain/model'

export type Context = { role: Role; epoch: string; session: number; generation?: number }
import { applyAdvanced, draftKey, type AdvancedCommand } from './advanced'
import { queryModels, recordText, stale, type Online } from '../domain/advanced'
import { applyFlow, type FlowCommand } from './pipelines'
import { project } from '../domain/pipeline'
import { take, prepareStep, settle, attachImport, control, type Control } from './execution'
import { wakeAt } from '../domain/execution'
import {
  agentView,
  nextAnswer,
  failAnswer,
  finishAttempt,
  attemptKey,
  pendingAnswers,
  cancelRevoked,
} from './agentAnswers'
import { official } from '../domain/agents'
import { applyAgent, type AgentCommand } from './agents'
import {
  stopUnavailable,
  applyWork,
  pendingWork,
  workKey,
  settleWork,
  type WorkCommand,
} from './agentWork'
import { govern, governanceView, governanceDue, type GovernanceCommand } from './governance'
import { analysis, example, table, type Tab, type Filters } from '../domain/analysis'
import { operationView, processOperation, type OperationCommand } from './operations'
import { assets, captureMonthEnd } from '../domain/assets'
import { calls } from '../domain/consumption'
function requireAnalytics(m: Meta, ctx: Context) {
  if (!authorized(m.directory!, ctx.role, 'analytics')) throw Error('无权访问分析页面')
}
export function readAssets(ctx: Context, group: string) {
  return transact('readonly', async (m) => {
    validate(m, ctx)
    requireAnalytics(m, ctx)
    if (group === '本地记录') captureMonthEnd(m)
    return assets(m, ctx.role, group)
  })
}
export function readUsage(ctx: Context, group: string) {
  return transact('readonly', async (m) => {
    validate(m, ctx)
    requireAnalytics(m, ctx)
    return calls(m, ctx.role, group)
  })
}
export function readOperations(ctx: Context, sample: string) {
  return transact('readonly', async (m) => {
    validate(m, ctx)
    requireAnalytics(m, ctx)
    return operationView(m, ctx.role, sample)
  })
}
export function readAnalysis(ctx: Context, id: string, tab: Tab, filters: Filters, sample: string) {
  return transact('readonly', async (m) => {
    validate(m, ctx)
    const lib = m.knowledge.libraries.find((l) => l.id === id)
    if (!lib) throw Error('知识库不可用')
    const live = analysis(m, lib, ctx.role)
    return {
      access: m.knowledge.accessRevision,
      ...table(sample ? example(sample === '21') : live, tab, filters),
    }
  })
}
export type Action =
  | { kind: 'system'; command: SystemCommand }
  | { kind: 'personal'; command: PersonalCommand }
  | { kind: 'directory'; command: Command }
  | { kind: 'operation'; command: OperationCommand }
  | { kind: 'governance'; command: GovernanceCommand }
  | { kind: 'agentWork'; command: WorkCommand }
  | { kind: 'agent'; command: AgentCommand }
  | { kind: 'execution'; command: Control }
  | { kind: 'flow'; command: FlowCommand }
  | { kind: 'advanced'; command: AdvancedCommand }
  | { kind: 'board'; command: BoardAction }
  | { kind: 'document'; command: DocumentCommand }
  | { kind: 'knowledge'; command: KnowledgeCommand }
  | { kind: 'read'; ids: string[] }
  | { kind: 'save'; revision: number; title: string; commandId: string }
  | { kind: 'accept'; fault?: 'abort' | 'quota' }
  | { kind: 'lease'; owner: string }
  | { kind: 'commit'; owner: string; attempt: number; lose: boolean }
  | { kind: 'late'; run: 'R1' }
  | { kind: 'lookup' }
  | { kind: 'grant'; value: boolean }
  | { kind: 'reset'; fail: boolean; seq: number }
  | { kind: 'logout' | 'login' }

export class StaleSessionError extends Error {}
function validate(m: Meta, ctx: Context, login = false) {
  if (m.epoch !== ctx.epoch) throw new StaleSessionError('数据已复位，旧操作失效')
  const session = m.sessions[ctx.role]
  if (!m.directory?.people.some((p) => p.id === ctx.role && p.enabled))
    throw new StaleSessionError('账号已禁用，请选择其他身份')
  if ((ctx.generation ?? 0) !== (m.directory.changes[ctx.role] ?? 0))
    throw new StaleSessionError('授权已变化，请重新打开页面')
  if (session.revision !== ctx.session || (!login && !session.active))
    throw new StaleSessionError('会话已变化，请重新选择身份')
}

export const snapshot = (role: Role, paused?: ReadonlySet<string>, tabSession?: string | null) =>
  transact('readonly', async (m, t) => {
    const count = async (name: 'audit' | 'versions' | 'chunks' | 'files' | 'receipts' | 'runs') =>
      t(name).count()
    const totals = {
      versions: await count('versions'),
      files: await count('files'),
      chunks: await count('chunks'),
      audit: await count('audit'),
      receipts: await count('receipts'),
      runs: await count('runs'),
    }
    const directory = m.directory!
    const enabled = directory.people.some((p) => p.id === role && p.enabled)
    // 标签只跟随自己进入时的会话，其他标签重新登录不恢复旧页面。
    // 旧存档可能只有 revision，不能仅因迁移补齐会话版本就判定用户已重新登录。
    const login = m.sessions[role].loginRevision
    const currentSession = m.epoch + ':' + login
    const allowed =
      enabled &&
      m.sessions[role].active &&
      (login === undefined ||
        !tabSession ||
        !tabSession.startsWith(m.epoch + ':') ||
        tabSession === currentSession)
    const rights = allowed ? [...new Set(assigned(directory, role).flatMap((p) => p.rights))] : []
    const can = (id: string) => rights.includes(leaf(id))
    const manage = can('member') && rights.includes(leaf('member', '修改'))
    const admin = can('role') || can('institution') || can('team') || can('member')
    const generation = directory.changes[role] ?? 0
    const ops = office(system(m))
    const choices = catalog(system(m))
    if (!can('knowledge')) choices.templates = []
    if (!can('agent') && !can('global-prompt')) choices.prompts = []
    if (!allowed) {
      choices.fields = []
      choices.labels = []
      choices.tags = []
    }
    const account = allowed ? personalView(m, role) : undefined
    const w = m.workspace!
    const knowledge = kbView(m.knowledge, allowed ? role : 'c')
    const governance = governanceView(m, allowed ? role : 'c')
    const keys = new Set(
      knowledge.libraries.flatMap((l) =>
        l.items.filter((i) => available(l, i)).map((i) => l.id + '/' + i.id),
      ),
    )
    return {
      enabled,
      rights,
      audience: can('notice')
        ? [
            ...directory.people
              .filter((p) => p.enabled && Object.hasOwn(m.sessions, p.id))
              .map((p) => ({ name: p.name, id: p.id })),
            ...directory.teams.map((t) => ({ name: t.name, id: 'team:' + t.id })),
            ...directory.orgs.map((o) => ({ name: o.name, id: 'org:' + o.id })),
          ].map((x) => ({ ...x, users: recipients(directory, [x.id]) }))
        : [],
      office: managementView(m, system(m), role, can),
      logs: can('sys-log') ? auditRows(await t('audit').getAll()) : [],
      settings: settingsView(
        m,
        (id, scope) => allowed && authorized(directory, role, id, '查看', scope),
      ),
      catalog: choices,
      candidates: allowed
        ? {
            teams: directory.teams.map(({ id, name }) => ({ id, name })),
            orgs: directory.orgs,
            people: directory.people
              .filter((p) => p.enabled && p.id !== 'c')
              .map(({ id, name, org }) => ({ id, name, org })),
          }
        : undefined,
      directory: admin
        ? {
            ...directory,
            people: directory.people.map((p) =>
              manage
                ? p
                : {
                    ...p,
                    phone: p.phone ? '***' : '',
                    email: p.email ? '***' : '',
                    code: '***',
                    login: '***',
                  },
            ),
            history: manage ? directory.history : [],
          }
        : undefined,
      assets: manage ? inventory(m) : [],
      related: can('team')
        ? Object.fromEntries(directory.teams.map((t) => [t.id, dependencies(m, t.id)]))
        : {},
      agents: allowed ? agentView(m, role) : [],
      studio: project(m.studio!, allowed ? role : 'c', knowledge.libraries),
      board: w.boards[role] ?? initialBoard(role),
      visits: (w.visits[role] ?? []).filter((v) => keys.has(v.key)),
      governance: governance.rows,
      metrics: Object.fromEntries(
        m.knowledge.libraries
          .filter(
            (l) =>
              l.state === '使用中' &&
              knowledge.libraries.some((k) => k.id === l.id && k.level >= 5),
          )
          .map((l) => [l.id, analysis(m, l, role).metrics]),
      ),
      todos: [...w.tasks, ...governance.tasks].filter((t) => allowed && inScope(t, role, 'all')),
      context: { epoch: m.epoch, role, session: m.sessions[role].revision, generation },
      active: allowed,
      seq: m.seq,
      due: Math.min(
        schedule(ops.notices, ops.offset),
        governanceDue(m).next,
        nextAnswer(m, paused),
        pendingWork(m, Infinity, paused).reduce((n, k) => Math.min(n, k.due), Infinity),
        m.studio!.jobs.reduce((next, j) => Math.min(next, wakeAt(j)), nextJob(m)),
      ),
      boundary: Math.min(
        nextBoundary(m),
        account?.boundary ?? Infinity,
        ...(can('apikeys')
          ? ops.keys.map((k) => Date.parse(k.expires + ':00+08:00')).filter((t) => t > Date.now())
          : []),
      ),
      displayName: m.displayNames?.[role],
      knowledge,
      docs: kbHits(m.knowledge, allowed ? role : 'c').filter(
        (i) =>
          ['finance', 'office'].includes(i.libraryId) &&
          ['D01', 'D02', 'D03', 'D04'].includes(i.id),
      ),
      account,
      unread: account?.mail.filter((n) => !n.read).map((n) => n.id) ?? [],
      finance: m.finance && authorized(directory, 'b', 'knowledge', '读取正文', 'finance'),
      authRevision: m.authRevision + generation,
      downloads: ['F', 'O'].map(
        (id, i) =>
          canCollect(role, m, i === 0) &&
          !!account?.files.some((f) => f.id === id && f.state === '已完成'),
      ),
      production:
        allowed && role === 'a'
          ? {
              title: m.title,
              revision: m.revision,
              bytes: m.bytes,
              run: m.run,
              receipt: m.receipt,
              unknown: m.unknown,
              totals,
            }
          : undefined,
    }
  })
export type Snapshot = Awaited<ReturnType<typeof snapshot>>
// 复制及导出在点击确认时重新读取，避免复用已过期的界面数据。
export function readAgentTurns(ctx: Context, id: string, purpose: 'export' | 'copy') {
  return transact('readonly', async (m) => {
    validate(m, ctx)
    const app = agentView(m, ctx.role).find((a) => a.id === id)
    if (!app || (purpose === 'export' && app.level !== 4)) throw Error('应用权限已变化')
    return app.turns.filter(
      (t) =>
        t.state === '已完成' &&
        (purpose === 'export'
          ? official(t)
          : t.user === ctx.role && (app.sdk || !['SDK', '预览'].includes(t.channel))),
    )
  })
}
// 搜索、打开及跨标签确认都以事务中的最新授权为准。
export async function readCatalog({ context, authRevision, knowledge }: Snapshot) {
  return transact('readonly', async (m) => {
    validate(m, context)
    if (
      authRevision !== m.authRevision + (context.generation ?? 0) ||
      knowledge.accessRevision !== m.knowledge.accessRevision
    )
      throw new StaleSessionError('授权范围已更新')
    const hits = kbHits(m.knowledge, context.role)
    return [
      ...hits.filter((i) => ['finance', 'office'].includes(i.libraryId)),
      ...hits.filter((i) => !['finance', 'office'].includes(i.libraryId)),
    ]
  })
}
export const recordVisit = (
  ctx: Context,
  library: string,
  id: string,
  event: string,
  sample: boolean,
) =>
  transact('readwrite', async (m) => {
    validate(m, ctx)
    if (id && !sample && !saveVisit(m, ctx.role, library, id)) return false
    return recordOpen(m, ctx.role, library, id, event, sample)
  })
export const collect = (ctx: Context, finance: boolean) =>
  transact('readonly', async (m) => {
    validate(m, ctx)
    if (!canCollect(ctx.role, m, finance)) throw Error('领取资格已失效')
    return claimFile(m, ctx.role, finance ? 'F' : 'O').body
  })

export type FileRequest = SheetRequest | { batch: Batch; module: string; previous?: string }
export async function storeFile(snap: Snapshot, request: FileRequest) {
  return transact('readwrite', async (m, t) => {
    validate(m, snap.context)
    if (m.knowledge.accessRevision !== snap.knowledge.accessRevision)
      throw Error('权限已变化，请重新确认')
    const role = snap.context.role
    const result =
      'batch' in request
        ? {
            id: archiveBatch(m, role, request.batch, request.module, request.previous),
            error: undefined,
          }
        : generateSheet(m, role, request, workbook)
    await t('audit').put(
      {
        actor: role,
        at: new Date().toISOString(),
        action: 'file.generate',
        objects: [result.id],
        result: result.error ? '生成失败' : '已完成',
      },
      [m.epoch, String(++m.seq)],
    )
    return result
  })
}
export function receiveFile(ctx: Context, id: string, partId?: string) {
  return transact('readwrite', async (m, t) => {
    validate(m, ctx)
    const file = claimFile(m, ctx.role, id, partId)
    await t('audit').put(
      { actor: ctx.role, at: new Date().toISOString(), action: 'file.claim', objects: [id] },
      [m.epoch, String(++m.seq)],
    )
    return file
  })
}
export async function execute(ctx: Context, a: Action) {
  let blob: Blob | undefined
  if (a.kind === 'accept' || (a.kind === 'flow' && a.command.op === 'deliver')) {
    const response = await fetch('/samples/X-v1.pdf')
    if (!response.ok) throw Error('无法读取本地原件')
    blob = await response.blob()
    if (blob.size !== 2097152) throw Error('样本大小不正确')
  }
  return transact('readwrite', async (m, t) => {
    validate(m, ctx, a.kind === 'login')
    const session = m.sessions[ctx.role]
    const key = (id: string) => [m.epoch, id]
    const audit = async (action: string) =>
      t('audit').put(
        { action, at: new Date().toISOString(), actor: ctx.role },
        key(String(m.seq + 1)),
      )
    const requireRole = (role: Role) => {
      if (ctx.role !== role) throw Error('当前角色无权操作')
    }
    if (a.kind === 'system') {
      const cmd: SystemCommand = JSON.parse(JSON.stringify(a.command))
      const id = key('system/' + ctx.role + '/' + cmd.attempt)
      const prior = await t('commands').get(id)
      if (prior) {
        if (prior.payload && prior.payload !== JSON.stringify(cmd))
          throw Error('重复命令内容不一致')
        return prior.result
      }
      const payload = JSON.stringify(cmd)
      const op = cmd.change.op === 'management' ? cmd.change.value : undefined
      const result = applySystem(m, ctx.role, cmd)
      await t('commands').add({ result, payload }, id)
      await t('audit').put(
        {
          action: op
            ? 'admin.' + op.page + ('action' in op ? '.' + op.action : '')
            : 'system.' + cmd.change.op,
          attempt: cmd.attempt,
          fields: op && 'value' in op ? Object.keys(op.value) : [],
          objects: op
            ? 'ids' in op
              ? op.ids
              : 'id' in op
                ? [op.id]
                : 'value' in op && 'id' in op.value
                  ? [op.value.id]
                  : []
            : [],
          actor: ctx.role,
          at: new Date().toISOString(),
          revision: system(m).rev,
          result: '已保存',
        },
        key(String(++m.seq)),
      )
      return result
    }
    if (a.kind === 'personal') {
      if (a.command.op === 'disconnect') {
        const online = personal(m, ctx.role).devices.filter((d) => !d.offline)
        const message = applyPersonal(m, ctx.role, a.command)
        for (const d of online) {
          if (!d.offline) continue
          await t('audit').put(
            {
              action: 'personal.disconnect',
              actor: ctx.role,
              device: d.id,
              at: new Date(d.offline).toISOString(),
              result: '已离线',
            },
            key(String(++m.seq)),
          )
        }
        return message
      }
      const message = applyPersonal(m, ctx.role, a.command)
      if (a.command.op === 'password') for (const app of m.agents ?? []) cancelRevoked(m, app)
      await audit('personal.' + a.command.op)
      m.seq++
      return message
    }
    if (a.kind === 'directory') {
      const cmd: Command = JSON.parse(JSON.stringify(a.command))
      const id = key('directory/' + ctx.role + '/' + cmd.attempt)
      const prior = await t('commands').get(id)
      if (prior) {
        if (prior.payload !== JSON.stringify(cmd)) throw Error('重复命令内容不一致')
        return prior.result
      }
      if (cmd.simulateFailure && cmd.change.kind === 'role') {
        const target = cmd.change.row.id
        if (
          !authorized(
            m.directory!,
            ctx.role,
            'role',
            m.directory!.policies.some((p) => p.id === target) ? '修改' : '新增',
          )
        )
          throw Error('无权操作')
        const result = '模拟失败'
        await t('commands').put({ payload: JSON.stringify(cmd), result }, id)
        await t('audit').put(
          {
            action: 'directory.role',
            actor: ctx.role,
            at: new Date().toISOString(),
            attempt: cmd.attempt,
            objects: [cmd.change.row.id],
            result,
          },
          key(String(++m.seq)),
        )
        return result
      }
      const result = applyDirectory(m, ctx.role, cmd)
      const ops = office(system(m))
      dispatch(m, ops.notices, Date.now() + ops.offset)
      for (const app of m.agents ?? []) {
        cancelRevoked(m, app)
        stopUnavailable(m, app)
      }
      await t('commands').put({ payload: JSON.stringify(cmd), result }, id)
      const change = cmd.change
      await t('audit').put(
        {
          action: 'directory.' + change.kind,
          at: new Date().toISOString(),
          actor: ctx.role,
          attempt: cmd.attempt,
          result,
          objects:
            'row' in change
              ? [change.row.id]
              : 'ids' in change
                ? change.ids
                : change.kind === 'transfer'
                  ? change.keys
                  : change.rows.map((e) => e.row.id),
          fields: 'row' in change ? Object.keys(change.row) : Object.keys(change),
        },
        key(String(++m.seq)),
      )
      return result
    }
    const modules: Partial<Record<Action['kind'], string>> = {
      knowledge: 'knowledge',
      document: 'knowledge',
      advanced: 'knowledge',
      flow: 'flow',
      execution: 'flow',
      agent: 'agent',
      agentWork: 'agent',
      board: 'workbench',
      operation: 'analytics',
    }
    const moduleId = modules[a.kind]
    if (moduleId && !authorized(m.directory!, ctx.role, moduleId)) throw Error('模块权限不足')
    if (moduleId === 'agent' && !authorized(m.directory!, ctx.role, 'agent', '查看', 'agent'))
      throw Error('无智能体范围')
    if (moduleId === 'flow' && !authorized(m.directory!, ctx.role, 'flow', '查看', 'flow'))
      throw Error('无流程范围')
    if (
      a.kind === 'knowledge' &&
      a.command.op !== 'change' &&
      !authorized(m.directory!, ctx.role, 'knowledge', '读取正文', 'library')
    )
      throw Error('无业务知识库维护权限')
    if (a.kind === 'grant') {
      requireRole('c')
      if (!authorized(m.directory!, ctx.role, 'role', '修改')) throw Error('无权限管理资料范围')
    } else if (
      a.kind !== 'login' &&
      a.kind !== 'logout' &&
      a.kind !== 'operation' &&
      a.kind !== 'governance' &&
      a.kind !== 'knowledge' &&
      a.kind !== 'execution' &&
      a.kind !== 'agentWork' &&
      a.kind !== 'agent' &&
      a.kind !== 'flow' &&
      a.kind !== 'advanced' &&
      a.kind !== 'document' &&
      a.kind !== 'board' &&
      a.kind !== 'read'
    )
      requireRole('a')
    let message = ''
    switch (a.kind) {
      case 'operation': {
        const result = processOperation(m, ctx.role, JSON.parse(JSON.stringify(a.command)))
        await audit('operation.' + a.command.action)
        m.seq++
        return result
      }
      case 'governance': {
        const result = govern(m, ctx.role, JSON.parse(JSON.stringify(a.command)))
        await audit('governance.' + a.command.intent.op)
        m.seq++
        return result
      }
      case 'agentWork': {
        const msg = await applyWork(m, t, ctx.role, JSON.parse(JSON.stringify(a.command)))
        await audit('agent.' + a.command.op)
        m.seq++
        return msg
      }
      case 'agent': {
        const hit = a.command.op === 'send' ? sensitiveHit(m, a.command.question) : undefined
        const msg = applyAgent(m, ctx.role, JSON.parse(JSON.stringify(a.command)))
        if (hit) {
          await t('audit').put(
            {
              action: 'sensitive.match',
              actor: ctx.role,
              word: hit.id,
              result: hit.input ? '输入拦截' : '联网限制',
              at: new Date().toISOString(),
            },
            key(String(++m.seq)),
          )
          if (hit.input) return msg
        }
        await audit('agent.' + a.command.op)
        m.seq++
        return msg
      }
      case 'board': {
        message = saveBoard(m.workspace!, ctx.role, JSON.parse(JSON.stringify(a.command)))
        break
      }
      case 'execution': {
        message = await control(m, t, ctx.role, a.command)
        await audit('execution.' + a.command.op)
        m.seq++
        return message
      }
      case 'flow': {
        message = await applyFlow(
          m,
          t,
          ctx.role,
          JSON.parse(JSON.stringify(a.command)),
          blob ? new File([blob], '出差样例甲.pdf', { type: 'application/pdf' }) : undefined,
        )
        await audit('flow.' + a.command.op)
        m.seq++
        return message
      }
      case 'advanced': {
        message = await applyAdvanced(m, t, ctx.role, JSON.parse(JSON.stringify(a.command)))
        await audit(a.command.intent.op)
        m.seq++
        return message
      }
      case 'document': {
        const msg = await applyDocument(m, t, ctx.role, a.command)
        for (const app of m.agents ?? []) stopUnavailable(m, app)
        if (a.command.intent.op === 'upload')
          attachImport(m, ctx.role, a.command.library, a.command.intent)
        await audit(a.command.intent.op)
        m.seq++
        return msg
      }
      case 'knowledge': {
        const command = a.command
        const now = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 23).replace('T', ' ')
        message = applyKnowledge(
          m.knowledge,
          ctx.role,
          JSON.parse(JSON.stringify(command)),
          now,
          catalog(system(m)),
          system(m).limit,
        )
        for (const app of m.agents ?? []) stopUnavailable(m, app)
        const library =
          'id' in command ? m.knowledge.libraries.find((l) => l.id === command.id) : undefined
        await t('audit').put(
          {
            action: command.op === 'change' ? command.intent.op : command.op,
            libraryId: library?.id,
            revision: library?.revision,
            actor: ctx.role,
            at: now,
          },
          key(String(++m.seq)),
        )
        return message
      }
      case 'read':
        message = applyPersonal(m, ctx.role, { op: 'mail', ids: a.ids })
        break
      case 'login':
      case 'logout': {
        if (a.kind === 'login' && session.active) return '已恢复演示会话'
        const device = personal(m, ctx.role).devices[0]
        if (a.kind === 'logout') device.offline = Date.now()
        else {
          delete device.offline
          device.last = Date.now()
          device.count++
        }
        session.active = a.kind === 'login'
        session.revision++
        if (session.active) session.loginRevision = session.revision
        if (!session.active) for (const app of m.agents ?? []) cancelRevoked(m, app)
        message = session.active ? '已恢复演示会话' : '已退出当前会话'
        break
      }
      case 'grant':
        if (m.finance === a.value) return '授权范围未变化'
        m.finance = a.value
        m.authRevision++
        if (!a.value) m.invalidated = true
        message = a.value ? '已恢复乙的财务范围，旧文件仍作废' : '已撤销乙的财务范围'
        break
      case 'save': {
        const title = a.title.trim()
        if (!title || title.length > 80) throw Error('请输入 1 至 80 字的文档名称')
        const prev = await t('commands').get(key(a.commandId))
        if (prev) {
          if (prev.title !== title || prev.revision !== a.revision)
            throw Error('重复命令的内容不一致')
          return '已保存过该命令'
        }
        if (m.revision !== a.revision) throw Error('版本冲突，已保留输入，请核对后重载')
        if (m.title === title) return '名称未修改'
        await t('commands').add({ title, revision: a.revision }, key(a.commandId))
        m.title = title
        m.revision++
        message = '已保存文档名称'
        break
      }
      case 'reset':
        if (m.seq !== a.seq) throw Error('数据已更新，请重新确认复位')
        // 小数据集原子替换，旧指针和各表在同一事务中回滚。
        for (const name of [
          'files',
          'versions',
          'chunks',
          'audit',
          'runs',
          'receipts',
          'commands',
        ] as const) {
          await t(name).clear()
          if (a.fail && name === 'versions') throw Error('复位中止，已保留原数据')
        }
        // 事务持有这个对象的引用；仅覆盖 seed 字段会遗留旧代次的可选数据（如失败上传）。
        for (const k of Object.keys(m)) Reflect.deleteProperty(m, k)
        Object.assign(m, seed())
        return '已恢复初始样本'
      case 'accept': {
        if (m.run) return '已接收，未重复入库'
        await t('files').add(blob, key('raw'))
        await t('versions').add({ id: 'v1', file: 'raw', doc: 'X' }, key('v1'))
        m.bytes = blob!.size
        const run: Run = { id: 'R1', state: '失败', owner: '', attempt: 0, until: 0 }
        m.run = run
        await t('runs').add(run, key('R1'))
        if (a.fault) {
          await t('chunks').add({ version: 'v1', page: 1 }, key('fault'))
          await audit('模拟写入')
          await t('meta').put(m, 'active')
          if (a.fault === 'quota') throw new DOMException('配额不足', 'QuotaExceededError')
          throw Error('模拟中止，已回滚')
        }
        message = '原件已保存，R1 解析失败'
        break
      }
      case 'lease': {
        if (!m.run) throw Error('请先接收原件')
        if (m.unknown) throw Error('回执未知，请先查询')
        if (m.receipt) return '已完成，未重复交付'
        if (m.run.until > Date.now()) throw Error('任务正由其他执行者处理')
        m.run = {
          id: 'R2',
          attempt: m.run.attempt + 1,
          owner: a.owner,
          state: '待提交',
          until: Date.now() + 15000,
        }
        await t('runs').put({ ...m.run, retryOf: 'R1' }, key('R2'))
        message = '已领取 R2，租约 15 秒'
        break
      }
      case 'commit': {
        if (m.unknown) throw Error('回执未知，请先查询')
        if (m.receipt) return '已接收，未重复写入'
        if (!m.run || !canCommit(m.run, a.owner, a.attempt, Date.now())) throw Error('旧租约已失效')
        for (const page of [1, 6, 12])
          await t('chunks').add({ version: 'v1', page }, key('s' + page))
        await t('receipts').add({ version: 'v1', count: 3, run: 'R2' }, key('delivery-X-v1'))
        m.unknown = a.lose
        if (a.lose) {
          message = '已模拟响应丢失，回执未知'
          break
        }
        m.receipt = 'delivery-X-v1'
        m.run.state = '成功'
        await t('runs').put({ ...m.run, retryOf: 'R1' }, key('R2'))
        message = '交付完成'
        break
      }
      case 'lookup': {
        const receipt = await t('receipts').get(key('delivery-X-v1'))
        if (!receipt || !m.run) return '尚无接收回执'
        if (m.receipt) return '回执已确认'
        m.receipt = 'delivery-X-v1'
        m.unknown = false
        m.run.state = '成功'
        await t('runs').put({ ...m.run, retryOf: 'R1' }, key('R2'))
        message = '回执已确认，未重复写入'
        break
      }
      case 'late':
        if (m.run?.id !== a.run) return 'R1 已过期，忽略迟到结果'
        return 'R1 已失败'
    }
    await audit(a.kind)
    m.seq++
    return message
  })
}
function nextBoundary(m: Meta) {
  const now = Date.now()
  let next = Infinity
  for (const l of m.knowledge.libraries)
    for (const i of l.items) {
      if (i.kind === 'folder') continue
      const v = published(i)
      if (!v) continue
      const start = Date.parse(v.start + (v.start.length === 10 ? 'T00:00' : '') + '+08:00')
      if (start > now) next = Math.min(next, start)
      const end = until(v.end)
      if (end > now) next = Math.min(next, end)
    }
  return next
}
const worker = crypto.randomUUID()
// 每个到期轮次独立提交。原生 IndexedDB abort 后，不能在原事务上补写状态。
export async function tick(ctx: Context, paused = new Set<string>()) {
  const { changed, work, pending } = await transact('readwrite', async (m, t) => {
    validate(m, ctx)
    const now = Date.now()
    const changed = governanceDue(m, now).changed
    const ops = office(system(m))
    const delivered = dispatch(m, ops.notices, now + ops.offset)
    if (delivered) {
      await t('audit').put(
        { action: 'admin.notice.定时投递或过期', at: new Date(now).toISOString() },
        [m.epoch, String(++m.seq)],
      )
    }
    const documentsChanged = await processDue(m, t, now)
    return {
      changed: changed || documentsChanged || delivered,
      work: take(m, worker),
      pending: [...pendingAnswers(m, now, paused), ...pendingWork(m, now, paused)],
    }
  })
  // 不让问答读取或回滚等待占用流程租约。
  const advance = async () => {
    let updated = false,
      unsaved = false
    for (const key of pending) {
      try {
        const result = await transact('readwrite', async (m, t) => {
          validate(m, ctx)
          return 'object' in key ? settleWork(m, key) : finishAttempt(m, t, key)
        })
        updated ||= result
      } catch (error) {
        if (error instanceof StaleSessionError) break
        try {
          const recovered = await transact('readwrite', async (m) => {
            validate(m, ctx)
            return 'object' in key ? settleWork(m, key, true) : failAnswer(m, key)
          })
          updated ||= recovered
        } catch (recovery) {
          if (recovery instanceof StaleSessionError) break
          // 两次写入均失败时暂停本标签的该次尝试，刷新页面后从持久状态恢复。
          paused.add('object' in key ? workKey(key) : attemptKey(key))
          unsaved = true
        }
      }
    }
    return { updated, unsaved }
  }
  const [flow, answers] = await Promise.all([advanceFlow(ctx, work), advance()])
  return { changed: changed || flow || answers.updated, unsaved: answers.unsaved }
}
async function advanceFlow(ctx: Context, work: ReturnType<typeof take>) {
  if (!work) return false
  try {
    const { row, file } = await prepareStep(work)
    const advanced = await transact('readwrite', async (m, t) => {
      validate(m, ctx)
      return settle(m, t, work.lease, Date.now(), row, file)
    })
    return advanced
  } catch (e) {
    // 提交事务若中止，另开事务记录失败。旧租约或旧代次不能改写新尝试。
    const result = await transact('readwrite', async (m, t) => {
      validate(m, ctx)
      return settle(
        m,
        t,
        work.lease,
        Date.now(),
        [],
        undefined,
        e instanceof Error ? e.message : '处理失败',
      )
    })
    return result
  }
}
export const readVersion = (
  ctx: Context,
  library: string,
  id: string,
  n: number,
  download = false,
) =>
  transact('readonly', async (m, t) => {
    validate(m, ctx)
    const { l, i, v } = readable(m, ctx.role, library, id, n, download)
    return contentFor(m, t, l, i, v)
  })
export const readTableRows = (ctx: Context, library: string, id: string, live: boolean) =>
  transact('readonly', async (m) => {
    validate(m, ctx)
    const l = kbView(m.knowledge, ctx.role).libraries.find((l) => l.id === library)
    const i = l?.items.find((i) => i.id === id)
    if (!l || !i?.table || i.access < 3 || !available(l, i)) throw Error('无法下载结构表')
    const rows = live || i.access < 4 ? i.table.live : i.table.rows
    if (!rows) throw Error('暂无可下载记录')
    return { title: i.name, rows: [i.table.fields.map((f) => f.name), ...rows] }
  })
export const readDraft = (ctx: Context, library: string, id: string) =>
  transact('readonly', async (m, t) => {
    validate(m, ctx)
    const l = kbView(m.knowledge, ctx.role).libraries.find((l) => l.id === library)
    const i = l?.items.find((i) => i.id === id)
    if (!l || !i?.online || i.access < 4 || !available(l, i)) throw Error('无权访问草稿')
    const value: Online = await t('versions').get(draftKey(m, l, i))
    if (!value) throw Error('草稿不可用')
    return { value, revision: l.revision }
  })
export const retrieve = (
  ctx: Context,
  library: string,
  question: string,
  limit: number,
  weight: number,
  neighbors = 0,
) =>
  transact('readonly', async (m, t) => {
    validate(m, ctx)
    const l = kbView(m.knowledge, ctx.role).libraries.find((l) => l.id === library)
    if (!l || l.level < 5 || l.state !== '使用中') throw Error('无调试权限')
    const term = question.trim().toLowerCase()
    if (
      !term ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 200 ||
      !(weight >= 0 && weight <= 1) ||
      !Number.isInteger(neighbors) ||
      neighbors < 0 ||
      neighbors > 5
    )
      throw Error('请检查调试参数')
    if (l.type === '数据库直连') {
      if (!l.connection?.active) throw Error('请先连接可用的数据源')
      return queryModels(l.connection, term).slice(0, limit)
    }
    const results = []
    for (const i of l.items) {
      if (i.kind === 'folder' || !available(l, i)) continue
      const v = published(i)
      if (!v || !effective(v) || stale(l, i)) continue
      const parts = i.table
        ? (i.table.live?.map((r, index) => ({
            page: Math.floor(index / 10) + 1,
            text: recordText(i.table!, r),
          })) ?? [])
        : (await contentFor(m, t, l, i, v, false)).parts
      const title = [v.title, ...v.similar].some((s) => s.toLowerCase().includes(term))
      for (const [index, p] of parts.entries()) {
        const match = p.text.toLowerCase().includes(term)
        const related = /本次归档|归档要交/.test(term) && p.text.includes('本次归档需交')
        if (!match && !related && !(title && index === 0)) continue
        results.push({
          title: v.title,
          id: i.id,
          qa: i.kind === 'qa',
          version: v.n,
          ordinal: index + 1,
          ...p,
          ...(neighbors && !i.table && i.kind !== 'qa'
            ? {
                contextText: parts
                  .slice(Math.max(0, index - neighbors), index + neighbors + 1)
                  .map((part) => part.text)
                  .join('\n'),
              }
            : {}),
          score: related ? 0.99 : match ? 0.86 + weight * 0.1 : 0.8 - weight * 0.1,
        })
      }
    }
    return results.sort((a, b) => b.score - a.score).slice(0, limit)
  })
