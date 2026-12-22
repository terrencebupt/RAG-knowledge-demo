export const adminGroups = [
  [
    '系统管理',
    'system 通用设置',
    'admission 知识准入',
    'model 模型管理',
    'strategy 解析策略',
    'kl-space 知识库配置',
    'global-prompt 全局配置',
    'sensitive 敏感词设置',
    'dictionary 字典管理',
    'termBase 术语管理',
  ],
  ['账号权限', 'role 角色管理', 'institution 组织管理', 'team 团队管理', 'member 人员管理'],
  ['安全审计', 'sys-log 系统日志', 'device-analysis 设备登录分析', 'device-config 登录安全配置'],
  [
    '内容与工具',
    'metadata 元数据管理',
    'notice 通知管理',
    'tag 标签管理',
    'prompt 提示词',
    'template 文档模板',
    'watermark 水印设置',
  ],
  ['开放平台', 'account 三方平台', 'apikeys 开放密钥'],
  ['财务中心', 'overview 财务总览', 'fee 费用明细', 'package 资源包'],
]

import type { Meta, Role } from './model'
export const scopes = {
  finance: '财务指南',
  office: '办公支持',
  library: '业务知识库',
  agent: '智能体',
  flow: '知识加工',
}
export const pages = adminGroups.flatMap(([group, ...items]) =>
  items.map((item) => {
    const [id, name] = item.split(' ')
    return {
      section: group,
      id,
      name,
      ops: ['查看', '新增', '修改', '删除', ...(id === 'device-analysis' ? ['导出'] : [])],
    }
  }),
)
export const permissions = [
  ...['首页', '工作台', '工作区', '技能库', '知识空间', '知识地图', '知识治理'].map((name, i) => ({
    id: ['home', 'workbench', 'workspace', 'skill', 'space', 'map', 'analytics'][i],
    name,
    section: '业务功能',
    ops: ['查看'],
  })),
  ...['知识库', '智能体', '知识加工'].map((name, i) => ({
    id: ['knowledge', 'agent', 'flow'][i],
    name,
    section: '业务功能',
    ops: i === 0 ? ['查看', '读取正文', '接收交接'] : ['查看', '接收交接'],
  })),
  ...pages,
]
export type Policy = {
  id: string
  name: string
  description: string
  created: string
  rights: string[]
  scopes: string[]
  clearance: number
  builtin?: boolean
}
export type Org = { id: string; name: string; parent: string; type: string }
export type Team = { id: string; name: string; org: string; lead: string; users: string[] }
export type Person = {
  id: string
  name: string
  login: string
  code: string
  org: string
  phone: string
  email: string
  joined: string
  enabled: boolean
  roles: string[]
}
export type Transfer = {
  key: string
  from: Role
  to: Role
  name: string
  at: string
  error: string
  attempt: string
}
export type Directory = {
  deviceExport?: boolean
  customTeam?: boolean
  version: number
  policies: Policy[]
  orgs: Org[]
  teams: Team[]
  people: Person[]
  history: Transfer[]
  changes: Partial<Record<Role, number>>
}
export const leaf = (id: string, op = '查看') => id + '.' + op
export function assigned(d: Directory, id: string) {
  const user = d.people.find((p) => p.id === id)
  return user?.enabled ? d.policies.filter((p) => user.roles.includes(p.id)) : []
}
export function permits(p: Policy, id: string, op = '查看', scope?: string) {
  return (
    p.rights.includes(leaf(id)) &&
    p.rights.includes(leaf(id, op)) &&
    (!scope || (p.scopes.includes(scope) && p.clearance >= (scope === 'finance' ? 2 : 1)))
  )
}
export function authorized(d: Directory, who: string, id: string, op = '查看', scope?: string) {
  return assigned(d, who).some((p) => permits(p, id, op, scope))
}
export const scopeOf = (id: string) => (['finance', 'office'].includes(id) ? id : 'library')
// 仅给当前事务读取的对象关联授权，避免把组织、账号写入业务对象或返回给页面。
const policies = new WeakMap<object, Directory>()
export function attach(m: Meta) {
  if (!m.directory) return
  for (const o of [
    m.knowledge,
    ...m.knowledge.libraries,
    ...(m.agents ?? []),
    ...(m.studio?.flows ?? []),
  ])
    policies.set(o, m.directory)
}
export function cap(o: object, r: Role, feature: string, scope: string) {
  const d = policies.get(o)
  if (!d) return 6
  if (!authorized(d, r, feature, '查看', scope)) return 0
  return feature === 'knowledge' && !authorized(d, r, feature, '读取正文', scope) ? 1 : 6
}
export function groupsOf(o: object, who: Role) {
  const d = policies.get(o)
  if (!d) return who === 'b' ? ['team'] : []
  return d.teams.filter((t) => t.users.includes(who)).map((t) => t.id)
}
export function inFlowTeam(o: object, who: Role) {
  const d = policies.get(o)
  if (!d || (!d.customTeam && d.teams.some((t) => t.id === 'team')))
    return who === 'b' || who === 'editor'
  return groupsOf(o, who).includes('team')
}
export function participants(o: object, key: string) {
  return policies.get(o)?.teams.find((t) => t.id === key)?.users
}
export const hasDirectory = (o: object) => policies.has(o)
export function validPrincipal(o: object, key: string) {
  const d = policies.get(o)
  return (
    !!d && (d.teams.some((t) => t.id === key) || d.people.some((p) => p.id === key && key !== 'c'))
  )
}
export function teamGrant(lib: object, r: Role, grants: Record<string, number>) {
  return Math.max(0, ...groupsOf(lib, r).map((id) => grants[id] ?? 0)) || undefined
}
