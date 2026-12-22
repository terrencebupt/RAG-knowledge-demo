import { authorized } from './permissions'
import { knowledgeSeed, type Knowledge } from './knowledge'
export const roles = {
  a: '甲 · 维护者',
  b: '乙 · 阅读者',
  c: '后台管理员',
  editor: '丙 · 编辑者',
  qa: '丁 · 问答用户',
  guest: '戊 · 普通成员',
  outside: '外部协作者',
} as const
export type Role = keyof typeof roles
export const notices = [
  { id: 'N1', name: '文档归档提醒', category: '业务通知', detail: '请在工作台核对本次归档材料。' },
  {
    id: 'N2',
    name: '待办处理提醒',
    category: '业务通知',
    detail: '请查看我的待办，确认是否有待处理的事项。',
  },
  {
    id: 'N3',
    name: '欢迎使用知识管理平台',
    category: '系统公告',
    detail: '使用侧栏的搜索知识入口可以查阅当前有权阅读的文章。',
  },
]
export const stamp = '2026-12-15T12:00:00+08:00'
export const docs = [
  {
    id: 'D01',
    title: '差旅报销流程',
    libraryId: 'finance',
    scope: '财务指南',
    text: '演示如何填写行程与提交申请。',
  },
  {
    id: 'D02',
    title: '报销附件清单',
    libraryId: 'finance',
    scope: '财务指南',
    text: '演示如何核对票据和行程单。',
  },
  {
    id: 'D03',
    title: 'VPN 使用指南',
    libraryId: 'office',
    scope: '办公支持',
    text: '演示远程办公的常见问题。',
  },
  {
    id: 'D04',
    title: '会议室预约',
    libraryId: 'office',
    scope: '办公支持',
    text: '演示如何选择会议室和时段。',
  },
]
export type ArticleSummary = (typeof docs)[number] & { qa?: boolean; similar?: string[] }
export type Run = {
  id: 'R1' | 'R2'
  state: '失败' | '待提交' | '成功'
  attempt: number
  owner: string
  until: number
}
export type Meta = {
  personal?: Partial<Record<Role, import('./personal').Personal>>
  directory?: import('./permissions').Directory
  officeInvalidated?: boolean
  transfers?: {
    library: string
    parent: string
    target?: string
    record: import('./analysis').Upload
  }[]
  system?: import('./system').System
  governance?: Record<string, import('./governance').Health>
  assetJournal?: import('./assetJournal').Journal
  operationSamples?: Record<string, import('./agents').Feedback>
  agents?: import('./agents').Agent[]
  studio?: import('./pipeline').Studio
  workspace?: import('./workbench').Workspace
  knowledge: Knowledge
  displayNames?: Partial<Record<Role, string>>
  read?: Partial<Record<Role, string[]>>
  epoch: string
  seq: number
  seedVersion: number
  title: string
  revision: number
  bytes: number
  finance: boolean
  authRevision: number
  invalidated: boolean
  sessions: Record<Role, { revision: number; active: boolean; loginRevision?: number }>
  run?: Run
  receipt?: string
  unknown: boolean
}
export function seed(): Meta {
  return {
    knowledge: knowledgeSeed(),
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
      editor: { active: true, revision: 1 },
      qa: { active: true, revision: 1 },
      guest: { active: true, revision: 1 },
      outside: { active: true, revision: 1 },
    },
  }
}
export function visible(role: Role, m: Meta) {
  if (!m.sessions[role].active || !['a', 'b'].includes(role)) return []
  return docs.filter(
    (d) =>
      (role !== 'b' || m.finance || d.libraryId !== 'finance') &&
      (!m.directory || authorized(m.directory, role, 'knowledge', '读取正文', d.libraryId)),
  )
}
export function canCollect(role: Role, m: Meta, finance: boolean) {
  return (
    role === 'b' &&
    m.sessions.b.active &&
    (finance ? m.finance && !m.invalidated : !m.officeInvalidated) &&
    (!m.directory ||
      authorized(m.directory, role, 'knowledge', '读取正文', finance ? 'finance' : 'office'))
  )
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
