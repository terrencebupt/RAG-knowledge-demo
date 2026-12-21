import type { Feedback } from './agents'
import { roles, type Role } from './model'
import { beijing } from './documents'

export const reasons = ['资料范围', '内容质量', '检索配置', '回答偏差', '其他']
export type Resolution = {
  action: '领取' | '改派' | '直接处理' | '完成处理' | '重开'
  revision: number
  target?: Role
  reason?: string
  note?: string
}
export function resolveFeedback(
  f: Feedback,
  actor: Role,
  cmd: Resolution,
  manage: boolean,
  eligible: Role[],
  now: number,
) {
  if (f.positive || cmd.revision !== f.revision) throw Error('无处理权限或反馈已更新，请重载详情')
  const pending = f.status === '待处理',
    active = f.status === '处理中',
    note = cmd.note?.trim()
  const log = [beijing(now), roles[actor], cmd.action]
  switch (cmd.action) {
    case '领取':
      if (!pending) throw Error('仅待处理记录可以领取')
      f.handler = actor
      f.status = '处理中'
      break
    case '改派':
      if (
        !manage ||
        !(pending || active) ||
        !cmd.target ||
        cmd.target === actor ||
        cmd.target === f.handler ||
        !eligible.includes(cmd.target)
      )
        throw Error('请重新选择有效的其他处理人')
      log.push((f.handler ? roles[f.handler] : '待领取') + ' → ' + roles[cmd.target])
      f.handler = cmd.target
      f.status = '处理中'
      break
    case '完成处理':
    case '直接处理':
      if (cmd.action === '完成处理' ? !active || f.handler !== actor : !pending)
        throw Error('请由当前处理人完成')
      if (!cmd.reason || !reasons.includes(cmd.reason) || !note)
        throw Error('请选择原因类别并填写处理说明')
      log.push(cmd.reason, note)
      f.handler = actor
      f.status = '已处理'
      break
    case '重开':
      if (!manage || f.status !== '已处理' || !note) throw Error('请由有复核权的人员填写重开理由')
      log.push(note)
      delete f.handler
      f.status = '待处理'
      break
    default:
      throw Error('无效的操作')
  }
  f.log.push([...log, f.status].join(' · '))
  f.updated = now
  f.revision++
  return '已更新处理状态'
}
