export const roles = { a: '甲 · 维护者', b: '乙 · 阅读者', c: '丙 · 管理员' } as const
export type Role = keyof typeof roles
export const stamp = '2026-12-15T12:00:00+08:00'
export const docs = [
  { id: 'D01', title: '差旅报销流程', scope: '财务指南', text: '演示如何填写行程与提交申请。' },
  { id: 'D02', title: '报销附件清单', scope: '财务指南', text: '演示如何核对票据和行程单。' },
  { id: 'D03', title: 'VPN 使用指南', scope: '办公支持', text: '演示远程办公的常见问题。' },
  { id: 'D04', title: '会议室预约', scope: '办公支持', text: '演示如何选择会议室和时段。' },
]
export type Run = {
  id: 'R1' | 'R2'
  state: '失败' | '待提交' | '成功'
  attempt: number
  owner: string
  until: number
}
export type Meta = {
  epoch: string
  seq: number
  seedVersion: number
  title: string
  revision: number
  bytes: number
  finance: boolean
  authRevision: number
  invalidated: boolean
  sessions: Record<Role, { revision: number; active: boolean }>
  run?: Run
  receipt?: string
  unknown: boolean
}
export function seed(): Meta {
  return {
    epoch: crypto.randomUUID(),
    seq: 0,
    seedVersion: 1,
    title: '出差样例甲',
    revision: 1,
    bytes: 0,
    finance: true,
    authRevision: 1,
    invalidated: false,
    unknown: false,
    sessions: {
      a: { active: true, revision: 1 },
      b: { active: true, revision: 1 },
      c: { active: true, revision: 1 },
    },
  }
}
export function visible(role: Role, m: Meta) {
  if (!m.sessions[role].active || role === 'c') return []
  return docs.filter((d) => role !== 'b' || m.finance || d.scope !== '财务指南')
}
export function canCollect(role: Role, m: Meta, finance: boolean) {
  return role === 'b' && m.sessions.b.active && (!finance || (m.finance && !m.invalidated))
}
export function canCommit(run: Run | undefined, owner: string, attempt: number, now: number) {
  return (
    run?.id === 'R2' &&
    run.state === '待提交' &&
    run.owner === owner &&
    run.attempt === attempt &&
    now < run.until
  )
}
