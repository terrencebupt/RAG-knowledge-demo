import { billing } from '../domain/billing'
import { calls } from '../domain/consumption'
import { roles, type Meta, type Role } from '../domain/model'
import type { System } from '../domain/system'
import { office, deviceRows, outcome, tagRefs, fieldRefs, promptRefs } from '../domain/management'

export function managementView(m: Meta, s: System, role: Role, can: (id: string) => boolean) {
  const o = office(s),
    finance = role !== 'editor' && (can('fee') || can('overview'))
  const links =
    finance && can('fee') && can('analytics') && role === 'a'
      ? new Set(calls(m, role, '统计样例').rows.map((r) => r.id))
      : new Set<string>()
  const bills = finance ? billing(!!m.assetJournal?.c5, o.extra, links) : []
  return {
    policy: can('device-config') ? o.policy : undefined,
    login: outcome(o.policy, role),
    devices: can('device-analysis') ? deviceRows(m) : [],
    watermark: can('watermark') ? o.watermark : undefined,
    overlay: can('knowledge')
      ? o.watermark.mode === '用户信息'
        ? roles[role] + ' · DEMO-0' + (Object.keys(roles).indexOf(role) + 1)
        : o.watermark.mode === '自定义文字'
          ? o.watermark.text
          : ''
      : '',
    channels: can('account') ? o.channels : {},
    keys: can('apikeys') ? o.keys : [],
    fields: can('metadata') ? o.fields.map((f) => ({ ...f, refs: fieldRefs(m, f.name) })) : [],
    notices: can('notice') ? o.notices : [],
    offset: o.offset,
    tags: can('tag') ? o.tags.map((t) => ({ ...t, refs: tagRefs(m, t.id) })) : [],
    prompt: can('prompt') ? o.prompt.map((t) => ({ ...t, refs: promptRefs(m, t.id) })) : [],
    template: can('template') ? o.template : [],
    finance,
    orders: role !== 'editor' && can('package'),
    extra: finance && o.extra,
    bills: can('fee') ? bills : [],
    overview: can('overview') ? bills.map((b) => ({ ...b, message: '', call: undefined })) : [],
  }
}
