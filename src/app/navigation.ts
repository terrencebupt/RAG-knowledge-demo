import {
  House,
  Monitor,
  Bot,
  Database,
  Settings,
  HeartPulse,
  ChartPie,
  ChartNoAxesCombined,
  MessagesSquare,
  ListChecks,
  MessageCircleQuestion,
  SlidersHorizontal,
  ShieldCheck,
  Boxes,
  Workflow,
  FolderCog,
  Globe,
  ShieldAlert,
  BookOpen,
  BookA,
  Contact,
  Network,
  Users,
  UserRound,
  ScrollText,
  MonitorCheck,
  LockKeyhole,
  Tags,
  Megaphone,
  Tag,
  TextQuote,
  PanelsTopLeft,
  Droplets,
  Plug,
  KeyRound,
  Wallet,
  Receipt,
  Package,
  type LucideIcon,
} from 'lucide-vue-next'
import type { Role } from '../domain/model'

export type Entry = {
  pageId: string
  workPackage: string
  label: string
  path: string
  group: string
  icon: LucideIcon
  roles?: Role[]
}
export const main: Entry[] = [
  { pageId: 'P01', workPackage: 'W01', label: '首页', path: '/home', group: '概览', icon: House },
  {
    pageId: 'P02',
    workPackage: 'W02',
    label: '工作台',
    path: '/workbench',
    group: '概览',
    icon: Monitor,
  },
  {
    pageId: 'P03',
    workPackage: 'W05',
    label: '智能体',
    path: '/agent',
    group: '知识消费',
    icon: Bot,
    roles: ['a', 'b', 'editor', 'qa', 'guest', 'outside'],
  },
  {
    pageId: 'P04',
    workPackage: 'W03',
    label: '知识库',
    path: '/knowledge',
    group: '知识生产',
    icon: Database,
    roles: ['a', 'b', 'editor', 'qa', 'guest', 'outside'],
  },
  {
    pageId: 'P05',
    workPackage: 'W04',
    label: '知识加工',
    path: '/flow',
    group: '知识生产',
    icon: Settings,
    roles: ['a', 'editor'],
  },
  {
    pageId: 'P06',
    workPackage: 'W06',
    label: '知识健康分析',
    path: '/knowledge-health/analytics',
    group: '知识治理',
    icon: HeartPulse,
    roles: ['a'],
  },
  {
    pageId: 'P07',
    workPackage: 'W07',
    label: '知识资产分析',
    path: '/operation/knowledge-assets',
    group: '知识治理',
    icon: ChartPie,
    roles: ['a', 'editor'],
  },
  {
    pageId: 'P08',
    workPackage: 'W07',
    label: '模型消费分析',
    path: '/operation/model-monitor',
    group: '知识治理',
    icon: ChartNoAxesCombined,
    roles: ['a', 'editor'],
  },
  {
    pageId: 'P09',
    workPackage: 'W08',
    label: '反馈分析',
    path: '/operation/feedback-analysis',
    group: '知识治理',
    icon: MessagesSquare,
    roles: ['a', 'editor'],
  },
  {
    pageId: 'P10',
    workPackage: 'W08',
    label: '反馈明细',
    path: '/operation/feedback',
    group: '知识治理',
    icon: ListChecks,
    roles: ['a', 'editor'],
  },
  {
    pageId: 'P11',
    workPackage: 'W08',
    label: '问答明细',
    path: '/operation/history',
    group: '知识治理',
    icon: MessageCircleQuestion,
    roles: ['a', 'editor'],
  },
]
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
const adminIcons: Record<string, LucideIcon> = {
  system: SlidersHorizontal,
  admission: ShieldCheck,
  model: Boxes,
  strategy: Workflow,
  'kl-space': FolderCog,
  'global-prompt': Globe,
  sensitive: ShieldAlert,
  dictionary: BookOpen,
  termBase: BookA,
  role: Contact,
  institution: Network,
  team: Users,
  member: UserRound,
  'sys-log': ScrollText,
  'device-analysis': MonitorCheck,
  'device-config': LockKeyhole,
  metadata: Tags,
  notice: Megaphone,
  tag: Tag,
  prompt: TextQuote,
  template: PanelsTopLeft,
  watermark: Droplets,
  account: Plug,
  apikeys: KeyRound,
  overview: Wallet,
  fee: Receipt,
  package: Package,
}
export const admin = adminGroups.flatMap(([group, ...items]) =>
  items.map((item) => {
    const [slug, label] = item.split(' ')
    return { label, group, path: '/setting/' + slug, icon: adminIcons[slug] }
  }),
)
export const modules = [
  {
    label: '我的待办',
    slug: 'my-todos',
    param: 'scope',
    options: { all: '全部', pending: '待我处理', initiated: '我发起的', processed: '已处理' },
  },
  {
    label: '我的关注',
    slug: 'default-my-focus',
    param: 'type',
    options: { space: '知识库', doc: '文档' },
  },
  {
    label: '最近访问',
    slug: 'WorkbenchComposite-recent',
    param: 'creator',
    options: { all: '全部创建者', me: '我创建的', others: '他人创建的' },
  },
  { label: '动态', slug: 'SpaceDynamics-feed', param: '', options: { all: '动态' } },
] satisfies Array<{ label: string; slug: string; param: string; options: Record<string, string> }>
export const modulePath = (slug: string) => '/workbench/modules/' + slug
export const libraryNav = [
  ['主页', 'home'],
  ['全部', '0/folder'],
  ['知识调试', 'debug'],
  ['API 接口', 'open-api'],
  ['知识分析', 'analysis/visits'],
  ['知识健康', 'health'],
  ['基础配置', 'setting'],
] as const
export const profile = {
  a: { name: '演示用户', code: 'DEMO-001' },
  b: { name: '阅读用户', code: 'DEMO-002' },
  c: { name: '管理用户', code: 'DEMO-003' },
  editor: { name: '编辑用户', code: 'DEMO-004' },
  qa: { name: '问答用户', code: 'DEMO-005' },
  guest: { name: '普通成员', code: 'DEMO-006' },
  outside: { name: '外部协作者', code: 'DEMO-007' },
}
export function groups<T extends { group: string }>(rows: T[]) {
  return Array.from(new Set(rows.map((item) => item.group)), (label) => ({
    label,
    items: rows.filter((item) => item.group === label),
  }))
}
export function canEnter(role: Role, menu: string) {
  if (menu === '/inbox') return true
  if (menu.startsWith('/setting/'))
    return (role === 'a' || role === 'c') && admin.some((i) => i.path === menu)
  const entry = main.find((i) => i.path === menu)
  return !!entry && (!entry.roles || entry.roles.includes(role))
}
export function calendar(now: Date, name: string) {
  const hour = now.getHours()
  const period = hour < 5 || hour >= 18 ? '晚上' : hour < 11 ? '早上' : hour < 14 ? '中午' : '下午'
  return {
    hello: name.trim() ? period + '好，' + name.trim() : '你好',
    date: `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日 星期${'日一二三四五六'[now.getDay()]}`,
  }
}
export function docPath(d: { libraryId: string; id: string; qa?: boolean }) {
  return (
    '/knowledge/' +
    encodeURIComponent(d.libraryId) +
    '/' +
    encodeURIComponent(d.id) +
    (d.qa || (d.libraryId === 'A' && d.id === 'Q') ? '/qa' : '/preview')
  )
}
