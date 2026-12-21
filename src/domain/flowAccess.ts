import { cap, inFlowTeam } from './permissions'
import type { Role } from './model'
import type { Flow } from './pipeline'
export const rights = {
  view: '查看',
  edit: '编辑与调试',
  publish: '发布与启停',
  run: '执行与重试',
  logs: '查看日志',
  manage: '成员管理',
}
export type Ability = keyof typeof rights
export type Principal = Role | 'team'
export type Membership = Partial<Record<Principal, Ability[]>>
export const abilities = Object.keys(rights) as Ability[]
export const people: Partial<Record<Principal, string>> = {
  a: '甲 · 维护者',
  b: '乙 · 阅读者',
  editor: '丙 · 编辑者',
  guest: '戊 · 普通成员',
  team: '业务团队（乙、丙）',
}
export function membership(f: Flow): Membership {
  return (
    f.members ?? {
      a: [...abilities],
      ...(f.id === 'P' ? { b: ['view'], editor: ['view', 'edit'] } : {}),
    }
  )
}
export function allows(f: Flow, role: Role, right: Ability) {
  if (!cap(f, role, 'flow', 'flow')) return false
  const grants = membership(f)
  const list = [...(grants[role] ?? []), ...(inFlowTeam(f, role) ? (grants.team ?? []) : [])]
  return (
    list.includes(right) ||
    (right === 'view' && !!list.length) ||
    (right === 'logs' && list.includes('run'))
  )
}
export function memberError(grants: Membership) {
  const entries = Object.entries(grants)
  if (!entries.some(([k, list]) => k !== 'team' && list?.includes('manage')))
    return '至少保留一位个人流程管理者'
  if (
    entries.some(
      ([k, list]) =>
        !Object.hasOwn(people, k) || !list?.length || list.some((v) => !abilities.includes(v)),
    )
  )
    return '请核对成员和能力'
  return ''
}
