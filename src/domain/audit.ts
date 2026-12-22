import { roles, type Role } from './model'
import { pages } from './permissions'
type Event = {
  action: string
  actor: Role
  at: string
  attempt?: string
  objects?: string[]
  libraryId?: string
  device?: string
  revision?: number
  result?: string
  fields?: string[]
}
const groups: Record<string, string> = {
  system: '系统管理',
  directory: '账号权限',
  personal: '个人中心',
  agent: '智能体',
  operation: '运营分析',
  flow: '知识加工',
  execution: '知识加工',
  governance: '知识治理',
  file: '下载中心',
}
const labels: Record<string, string> = {
  disconnect: '设备登出',
  transfer: '员工交接',
  role: '保存角色',
  generate: '生成报表',
  claim: '领取文件',
  mail: '站内信',
  login: '进入演示',
  logout: '退出登录',
}
export function auditRows(rows: Event[]) {
  return rows
    .map((x) => {
      const [area, operation] = x.action.split('.'),
        page = pages.find((p) => p.id === operation)
      const module = page?.section ?? groups[area] ?? '知识库'
      const kind = labels[operation ?? area] ?? page?.name ?? operation ?? area
      const result = x.result === '模拟失败' || x.result === '生成失败' ? '失败' : '成功'
      const detail = [
        x.action,

        x.device,
        x.libraryId,
        x.objects?.join('、'),
        x.revision ? 'v' + x.revision : '',
        x.fields?.join('、'),
        x.attempt,
      ]
        .filter(Boolean)
        .join(' · ')
      const time = new Date(/[Z+]/.test(x.at) ? x.at : x.at.replace(' ', 'T') + '+08:00').getTime()
      return {
        name: roles[x.actor] ?? '系统',
        module,
        kind,
        result,
        detail,
        time: Number.isFinite(time) ? time : 0,
      }
    })
    .sort((a, b) => b.time - a.time)
}
