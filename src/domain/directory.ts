import { roles, type Role, type Meta } from './model'
import { agents, access } from './agents'
import { abilities, membership, allows } from './flowAccess'
import { libraryLevel } from './knowledge'
import {
  attach,
  authorized,
  leaf,
  permissions,
  scopes,
  scopeOf,
  type Directory,
  type Policy,
  type Person,
  type Team,
  type Org,
} from './permissions'
import { beijing } from './documents'

export const identities = Object.keys(roles) as Role[]
const date = '2026-12-15'
export function prepareDirectory(m: Meta) {
  agents(m)
  if (!m.directory) {
    const people = identities.map((id, i) => ({
      id,
      login: 'demo' + (i + 1),
      code: 'DEMO-00' + (i + 1),
      name: roles[id],
      phone: '1300000000' + i,
      email: id + '@example.invalid',
      org: '',
      enabled: true,
      roles: [id as string],
      joined: date,
    }))
    const policies: Policy[] = identities.map((id) => {
      const all = ['a', 'c', 'editor'].includes(id)
      const enabled = [
        'home',
        'workbench',
        ...(id === 'c' ? [] : ['knowledge', 'agent']),
        ...(['a', 'editor', 'b', 'guest'].includes(id) ? ['flow'] : []),
        ...(['a', 'editor'].includes(id) ? ['analytics'] : []),
      ]
      const rights = permissions.flatMap((p) => {
        if (p.section === '业务功能')
          return enabled.includes(p.id)
            ? p.ops.filter((op) => op !== '接收交接' || id === 'a').map((op) => leaf(p.id, op))
            : []
        return all
          ? p.ops.map((op) => leaf(p.id, op))
          : id === 'qa' && p.id === 'sys-log'
            ? [leaf(p.id)]
            : []
      })
      return {
        id,
        name: roles[id],
        description:
          id === 'b'
            ? 'J06 · 阅读范围与下载资格'
            : id === 'qa'
              ? '仅系统日志与业务问答'
              : '内置演示角色',
        rights,
        scopes: Object.keys(scopes),
        clearance: 2,
        created: date,
        builtin: true,
      }
    })
    m.directory = {
      people,
      policies,
      version: 1,
      deviceExport: true,
      orgs: [],
      teams: [{ id: 'team', name: '业务团队', org: '', users: ['b'], lead: 'b' }],
      history: [],
      changes: {},
    }
  }
  // 旧版没有独立的设备导出动作，只为具备全套设备管理权限的预置角色迁移一次。
  if (!m.directory.deviceExport) {
    for (const p of m.directory.policies)
      if (
        p.builtin &&
        ['查看', '新增', '修改', '删除'].every((op) =>
          p.rights.includes(leaf('device-analysis', op)),
        )
      )
        p.rights.push(leaf('device-analysis', '导出'))
    m.directory.deviceExport = true
  }
  attach(m)
  return m.directory
}
export type Section = 'role' | 'team' | 'member' | 'institution'
export const sections: Record<Section, string> = {
  role: '角色',
  institution: '组织',
  team: '团队',
  member: '人员',
}
export type Edit =
  | { kind: 'role'; row: Policy }
  | { kind: 'institution'; row: Org }
  | { kind: 'team'; row: Team }
  | { kind: 'member'; row: Person }
export type Change =
  | Edit
  | { kind: 'delete'; section: Section; ids: string[] }
  | { kind: 'status'; ids: string[]; enabled: boolean }
  | { kind: 'import'; rows: Edit[]; fail?: string }
  | {
      kind: 'transfer'
      from: Role
      to: Role
      keys: string[]
      revisions?: Record<string, number>
      fail?: string
    }
export type Command = {
  simulateFailure?: boolean
  attempt: string
  version: number
  change: Change
}
export function records(d: Directory, s: Section) {
  return { role: d.policies, institution: d.orgs, team: d.teams, member: d.people }[s]
}
export function ancestors(d: Directory, id: string) {
  const list: string[] = []
  while (id && !list.includes(id)) {
    list.push(id)
    id = d.orgs.find((x) => x.id === id)?.parent ?? ''
  }
  return list
}
export function collision(d: Directory, e: Edit) {
  const x = e.row,
    name = x.name.trim().toLowerCase()
  if (!name || [...name].length > 50) return '名称须为 1–50 字'
  if (
    !/^[\w-]{1,80}$/.test(x.id) ||
    ['__proto__', 'constructor', 'prototype', 'new'].includes(x.id)
  )
    return '编号无效'
  // 团队与人员在业务授权表中共用键空间，避免把已有的个人授权解释成团队授权。
  if (
    (e.kind === 'team' && d.people.some((p) => p.id === x.id)) ||
    (e.kind === 'member' && (x.id === 'team' || d.teams.some((t) => t.id === x.id)))
  )
    return '人员或团队编号重复'
  const rest = records(d, e.kind).filter((y) => y.id !== x.id)
  if (
    e.kind !== 'member' &&
    rest.some(
      (y) =>
        y.name.trim().toLowerCase() === name &&
        (e.kind !== 'institution' || ('parent' in y && y.parent === e.row.parent)) &&
        (e.kind !== 'team' || ('org' in y && y.org === e.row.org)),
    )
  )
    return '同名' + sections[e.kind] + '已存在'
  if (e.kind === 'institution') {
    const o = e.row
    if (o.parent && !d.orgs.some((y) => y.id === o.parent)) return '缺少父级 ' + o.parent
    if (ancestors(d, o.parent).includes(x.id)) return '不能移动到自身或后代'
  }
  if ('org' in x && x.org && !d.orgs.some((o) => o.id === x.org)) return '部门不存在'
  if (e.kind === 'team') {
    const t = e.row
    if (!t.users.length || !t.users.includes(t.lead)) return '请先替换负责人，负责人必须是团队成员'
    if (t.users.some((id) => !d.people.some((y) => y.id === id && y.enabled)))
      return '请选择启用的成员'
  }
  if (e.kind === 'member') {
    const p = e.row
    if (
      !p.login.trim() ||
      !p.code.trim() ||
      !p.roles.length ||
      p.roles.some((id) => !d.policies.some((x) => x.id === id))
    )
      return '请填写用户名、工号和有效角色'
    for (const k of ['code', 'login'] as const)
      if (d.people.some((y) => y.id !== p.id && y[k].toLowerCase() === p[k].trim().toLowerCase()))
        return k === 'code' ? '工号重复' : '用户名重复'
  }
  if (e.kind === 'role') {
    const p = e.row
    if (
      p.rights.some(
        (key) =>
          !permissions.some(
            (g) => g.ops.some((op) => leaf(g.id, op) === key) && p.rights.includes(leaf(g.id)),
          ),
      )
    )
      return '请核对查看权限及关联操作'
    if (![1, 2].includes(p.clearance) || p.scopes.some((k) => !Object.hasOwn(scopes, k)))
      return '请核对密级范围'
  }
  return ''
}
function save(d: Directory, e: Edit) {
  const issue = collision(d, e)
  if (issue) throw Error(issue)
  const list: (Policy | Team | Org | Person)[] = records(d, e.kind)
  const i = list.findIndex((x) => x.id === e.row.id)
  const old = list[i]
  e.row.name = e.row.name.trim()
  if (e.kind === 'team' && e.row.id === 'team') d.customTeam = true
  if (e.kind === 'team') e.row.users = [...new Set(e.row.users)]
  if (e.kind === 'member') {
    e.row.code = e.row.code.trim()
    e.row.login = e.row.login.trim()
    e.row.roles = [...new Set(e.row.roles)]
  }
  if (e.kind === 'role') e.row.builtin = !!(old && 'builtin' in old && old.builtin)
  if (i < 0) list.push(e.row)
  else list[i] = e.row
}
export function preview(d: Directory, rows: Edit[]) {
  const copy = JSON.parse(JSON.stringify(d)) as Directory
  const failed = new Set<string>()
  return rows.map((e) => {
    const issue = records(copy, e.kind).some((x) => x.id === e.row.id)
      ? '编号重复'
      : e.kind === 'institution' && failed.has(e.row.parent)
        ? '跳过，父级失败'
        : collision(copy, e)
    if (!issue) save(copy, structuredClone(e))
    else if (!records(copy, e.kind).some((x) => x.id === e.row.id)) failed.add(e.row.id)
    return { e, issue }
  })
}
export function inventory(m: Meta) {
  return [
    ...m.knowledge.libraries
      .filter((l) => !l.personal && !l.sample && l.state === '使用中')
      .map((l) => ({
        key: 'knowledge/' + l.id,
        name: l.name,
        from: l.owner,
        revision: l.revision,
      })),
    ...agents(m)
      .filter((a) => !a.deleted)
      .map((a) => ({
        key: 'agent/' + a.id,
        name: a.draft.name,
        from: a.owner,
        revision: a.revision,
      })),
    ...(m.studio?.flows ?? []).map((f) => ({
      key: 'flow/' + f.id,
      name: f.draft.name,
      from: f.owner,
      revision: f.revision,
    })),
  ]
}
export function conflict(d: Directory, from: string, to: string, key: string) {
  const [feature, id] = key.split('/')
  const scope = feature === 'knowledge' ? scopeOf(id) : feature
  if (from === to) return '不能交接给本人'
  if (
    !identities.some((r) => r === to) ||
    to === 'c' ||
    to === 'outside' ||
    !d.people.some((x) => x.id === to && x.enabled)
  )
    return '请选择启用的内部演示身份'
  if (
    !authorized(d, to, feature, '接收交接', scope) ||
    (feature === 'knowledge' && !authorized(d, to, feature, '读取正文', scope))
  )
    return '缺少对应范围、密级或接收交接权限'
  return ''
}
function move(m: Meta, key: string, to: Role) {
  const [kind, id] = key.split('/')
  if (kind === 'knowledge') {
    const lib = m.knowledge.libraries.find((x) => x.id === id)!
    lib.creator ??= lib.owner
    lib.owner = to
    lib.revision++
    delete lib.grants[to]
    for (const i of lib.items) delete i.grants[to]
  } else if (kind === 'agent') {
    const app = agents(m).find((x) => x.id === id)!
    app.creator ??= app.owner
    app.owner = to
    app.revision++
    delete app.members[to]
  } else {
    const f = m.studio!.flows.find((x) => x.id === id)!
    f.creator ??= f.owner
    f.members = membership(f)
    delete f.members[f.owner]
    f.members[to] = [...abilities]
    f.owner = to
    f.memberRevision = (f.memberRevision ?? 0) + 1
    f.revision++
  }
}
export function dependencies(m: Meta, id: string) {
  return [
    ...m.knowledge.libraries.flatMap((l) => [
      ...(l.grants[id] ? ['库 ' + l.name] : []),
      ...l.items.filter((i) => i.grants[id]).map((i) => '文档 ' + i.name),
    ]),
    ...agents(m)
      .filter((a) => a.members[id as Role])
      .map((a) => '应用 ' + a.draft.name),
  ]
}
function remove(m: Meta, d: Directory, s: Section, id: string) {
  const list = records(d, s),
    i = list.findIndex((y) => y.id === id)
  if (i < 0) throw Error('记录已变更')
  if (s === 'role' && (d.policies[i].builtin || d.people.some((y) => y.roles.includes(id))))
    throw Error('内置角色或仍有成员的角色不可删除，请先移交')
  if (
    s === 'institution' &&
    (d.orgs.some((o) => o.parent === id) ||
      d.people.some((p) => p.org === id) ||
      d.teams.some((t) => t.org === id))
  )
    throw Error('请先移动子组织、成员和团队')
  if (s === 'member') throw Error('请使用禁用，保留人员记录')
  if (s === 'team') {
    for (const l of m.knowledge.libraries) {
      if (l.grants[id] || l.items.some((i) => i.grants[id])) l.revision++
      delete l.grants[id]
      for (const item of l.items) delete item.grants[id]
    }
    for (const a of agents(m))
      if (a.members[id as Role]) {
        delete a.members[id as Role]
        a.revision++
      }
    if (id === 'team')
      for (const f of m.studio?.flows ?? [])
        if (f.members?.team) {
          delete f.members.team
          f.memberRevision = (f.memberRevision ?? 0) + 1
        }
  }
  list.splice(i, 1)
}
function guard(m: Meta, d: Directory, id: string) {
  if (d.teams.some((t) => t.lead === id)) throw Error('请先替换团队负责人')
  if (inventory(m).some((a) => a.from === id)) throw Error('还有未完成交接，请先办理员工交接')
  if (
    m.knowledge.libraries.some((l) =>
      l.items.some((i) =>
        i.versions?.some(
          (v) =>
            v.stage === '等待准入' &&
            v.review?.reviewers.slice(v.review.node).some((x) => x === id),
        ),
      ),
    )
  )
    throw Error('存在审批中的责任节点，请先处理审批')
}
function signature(m: Meta, d: Directory, r: Role) {
  return JSON.stringify([
    d.people.find((p) => p.id === r)?.enabled,
    permissions.map((p) => p.ops.map((op) => authorized(d, r, p.id, op))),
    m.knowledge.libraries.map((l) => libraryLevel(l, r)),
    agents(m).map((a) => access(a, r)),
    m.studio?.flows.map((f) => abilities.map((k) => allows(f, r, k))),
    d.teams.filter((t) => t.users.includes(r)).map((t) => t.id),
  ])
}
export function applyDirectory(m: Meta, r: Role, cmd: Command) {
  const d = prepareDirectory(m),
    c = cmd.change
  if (cmd.version !== d.version) throw Error('版本冲突，已保留输入，请对照最新值后重新载入')
  const check = (s: Section, op: string) => {
    if (!authorized(d, r, s, op)) throw Error('无权执行此操作')
  }
  const before = identities.map((x) => signature(m, d, x))
  const previous = d.people.map((p) => ({ ...p }))
  const readable = (id: string) => {
    const l = m.knowledge.libraries.find((l) => l.id === id)
    return l && libraryLevel(l, 'b') >= 2
  }
  const finance = readable('finance'),
    office = readable('office')
  let result = '已保存'
  switch (c.kind) {
    case 'transfer': {
      check('member', '修改')
      const list = inventory(m)
      if (!c.keys.length) throw Error('请勾选资产')
      for (const key of new Set(c.keys)) {
        const item = list.find((a) => a.from === c.from && a.key === key)
        if (!item || (c.revisions && c.revisions[key] !== item.revision))
          throw Error('资产归属或版本已变化，请重新核对')
        const reason = conflict(d, c.from, c.to, key)
        if (reason) throw Error(reason)
      }
      let failed = 0
      for (const key of new Set(c.keys)) {
        const item = list.find((a) => a.key === key)!
        const error = key === c.fail ? '模拟写入失败' : ''
        if (!error) move(m, key, c.to)
        else failed++
        d.history.unshift({
          key,
          from: c.from,
          to: c.to,
          name: item.name,
          at: beijing(),
          error,
          attempt: cmd.attempt,
        })
      }
      result = '已交接 ' + (new Set(c.keys).size - failed) + ' 项，失败 ' + failed + ' 项'
      break
    }
    case 'delete':
      check(c.section, '删除')
      for (const id of c.ids) remove(m, d, c.section, id)
      result = '已删除 ' + c.ids.length + ' 项'
      break
    case 'status':
      check('member', '修改')
      for (const id of c.ids) {
        const p = d.people.find((x) => x.id === id)
        if (!p) throw Error('人员不存在')
        p.enabled = c.enabled
      }
      break
    case 'import': {
      let count = 0
      for (const e of c.rows) {
        if (!['institution', 'member', 'team'].includes(e.kind)) throw Error('不支持该类型')
        check(e.kind, '新增')
        if (
          records(d, e.kind).some((x) => x.id === e.row.id) ||
          e.row.id === c.fail ||
          collision(d, e)
        )
          continue
        save(d, e)
        count++
      }
      result = '导入成功 ' + count + ' 行，失败或跳过 ' + (c.rows.length - count) + ' 行'
      break
    }
    default:
      check(c.kind, records(d, c.kind).some((x) => x.id === c.row.id) ? '修改' : '新增')
      save(d, c)
  }
  for (const p of previous) {
    const user = d.people.find((x) => x.id === p.id)!
    if (p.enabled && !user.enabled) {
      guard(m, d, p.id)
      const session = m.sessions[p.id as Role]
      if (session) {
        session.active = false
        session.revision++
      }
    }
  }
  if (
    !identities.some((x) => authorized(d, x, 'role', '修改') && authorized(d, x, 'member', '修改'))
  )
    throw Error('须保留至少一位可维护角色和人员的管理员')
  if (finance && !readable('finance')) m.invalidated = true
  if (office && !readable('office')) m.officeInvalidated = true
  let changed = false
  identities.forEach((x, i) => {
    if (before[i] !== signature(m, d, x)) {
      d.changes[x] = (d.changes[x] ?? 0) + 1
      changed = true
    }
  })
  if (changed) m.knowledge.accessRevision++
  d.version++
  return result
}
