import type { System } from './system'
import { roles, type Meta, type Role } from './model'
import { authorized } from './permissions'
import { personal } from './personal'
import { beijing } from './documents'
import { variables } from './agents'
import { builtins, type Definition } from './managedFields'
import { dispatch, draft, transition, type Announcement, type Dispatch } from './announcements'
export const channels = ['钉钉', 'OAuth2', '飞书', '企业微信']
export const defaultPolicy = () => ({
  lock: true,
  device: true,
  restricted: ['guest', 'outside'] as Role[],
  exceptions: ['outside'] as Role[],
})
export type Policy = ReturnType<typeof defaultPolicy>
export type Watermark = { mode: '无水印' | '用户信息' | '自定义文字'; text: string }
export type KeySample = {
  id: string
  name: string
  description: string
  expires: string
  created: string
  disabled: boolean
}
export type Copy = { title: string; text: string; category: string }
export type Resource = Copy & { id: string; enabled: boolean; version: number; history: Copy[] }
export type Label = {
  id: string
  name: string
  group: string
  kind: string
  scopes: string[]
  enabled: boolean
}
export type Tag = Label & { creator: Role; created: string; updated: string; by: Role }
export type Management = {
  policy: Policy
  watermark: Watermark
  channels: Record<string, string>
  keys: KeySample[]
  fields: Definition[]
  notices: Dispatch[]
  offset: number
  tags: Tag[]
  prompt: Resource[]
  template: Resource[]
  extra: boolean
}
export function office(s: System): Management {
  return (s.office ??= {
    policy: defaultPolicy(),
    watermark: { mode: '无水印', text: '' },
    channels: {},
    keys: [],
    fields: structuredClone(builtins),
    notices: [],
    offset: 0,
    tags: [],
    prompt: [],
    template: [],
    extra: false,
  })
}
export type ManagementChange =
  | { page: 'device-config'; value: Policy; lost?: boolean }
  | { page: 'watermark'; value: Watermark }
  | { page: 'account'; channel: string; status: '已配置' | '连接不可用' | '已解绑' }
  | { page: 'apikeys'; action: '创建'; value: KeySample }
  | { page: 'apikeys'; action: '停用' | '到期'; id: string }
  | { page: 'metadata'; value: Definition }
  | { page: 'notice'; action: '草稿'; value: Announcement }
  | { page: 'notice'; action: '推进'; minutes: number }
  | { page: 'notice'; action: '发布' | '撤回' | '置顶' | '样式' | '重投'; id: string }
  | { page: 'tag'; value: Label }
  | { page: 'prompt' | 'template'; value: Copy & { id: string } }
  | { page: 'prompt' | 'template' | 'tag'; ids: string[]; action: '启用' | '停用' | '删除' }
  | { page: 'fee'; action: '补录' }
export function outcome(p: Policy, r: Role) {
  return !(p.lock || p.device) || !p.restricted.includes(r)
    ? '普通 · 正常进入'
    : p.exceptions.includes(r)
      ? '例外 · 允许进入'
      : '受限 · 模拟限制进入'
}
export function deviceRows(m: Meta) {
  return (Object.keys(roles) as Role[])
    .flatMap((r) =>
      personal(m, r).devices.flatMap((d) => {
        const row = {
          name: roles[r],
          device: d.name,
          id: r + '-' + d.id,
          place: '演示园区',
          address: '192.0.2.***',
        }
        return [
          { ...row, start: beijing(d.last), end: d.offline ? beijing(d.offline) : '—' },
          ...(d.count > 1
            ? [{ ...row, start: beijing(d.first), end: beijing(d.first + 3600000) }]
            : []),
        ]
      }),
    )
    .sort((a, b) => b.start.localeCompare(a.start))
}
export function fieldRefs(m: Meta, f: string) {
  return (
    m.knowledge.libraries.filter((l) => l.fields?.includes(f)).length +
    (m.system?.rules.filter((r) => r.attribute === f).length ?? 0) +
    (m.studio?.flows.filter((v) =>
      [v.draft, ...v.history.map((h) => h.graph)].some((g) =>
        g.nodes.some((n) => Object.hasOwn(n.metadata, f)),
      ),
    ).length ?? 0)
  )
}
export function promptRefs(m: Meta, id: string) {
  return (
    (m.system?.prompts.filter((p) => p.source === id).length ?? 0) +
    (m.agents ?? []).filter((a) =>
      [a.draft, ...a.versions.map((v) => v.config)].some(
        (c) => c.promptSource === id || c.global?.source === id,
      ),
    ).length
  )
}
export function tagRefs(m: Meta, id: string) {
  return (
    m.knowledge.libraries.reduce(
      (n, l) =>
        n + Number(l.tags.includes(id)) + l.items.filter((i) => i.labels?.includes(id)).length,
      0,
    ) +
    (m.agents ?? []).filter((a) =>
      [a.draft, ...a.versions.map((v) => v.config)].some((c) => c.tags.includes(id)),
    ).length
  )
}
const norm = (v: string) => v.trim().toLowerCase()
export function applyManagement(m: Meta, s: System, role: Role, c: ManagementChange) {
  const o = office(s),
    now = Date.now(),
    time = beijing(now)
  function check(op: string) {
    if (!authorized(m.directory!, role, c.page, op)) throw Error('无权执行此操作')
  }
  function save<T extends { id: string }>(rows: T[], x: T) {
    const i = rows.findIndex((v) => v.id === x.id)
    check(i < 0 ? '新增' : '修改')
    if (!x.id) throw Error('缺少标识')
    if (i < 0) rows.unshift(x)
    else rows[i] = x
  }
  if ('ids' in c) {
    check(c.action === '删除' ? '删除' : '修改')
    const rows = c.page === 'tag' ? o.tags : o[c.page]
    const selected = rows.filter((r) => c.ids.includes(r.id))
    if (!selected.length || selected.length !== new Set(c.ids).size)
      throw Error('请重新选择有效记录')
    if (c.action === '删除') {
      if (c.page !== 'prompt' || selected.some((v) => promptRefs(m, v.id)))
        throw Error('存在引用，不能删除')
      o.prompt = o.prompt.filter((p) => !c.ids.includes(p.id))
    } else
      for (const x of selected) {
        x.enabled = c.action === '启用'
        if ('by' in x) {
          x.by = role
          x.updated = time
        }
      }
    return
  }
  switch (c.page) {
    case 'device-config':
      check('修改')
      o.policy = c.value
      break
    case 'watermark':
      check('修改')
      if (c.value.mode === '自定义文字' && !c.value.text.trim()) throw Error('请输入水印文字')
      o.watermark = c.value
      break
    case 'account':
      check('修改')
      if (!channels.includes(c.channel)) throw Error('平台不存在')
      if (c.status === '连接不可用') throw Error('模拟连接不可用，原配置保留')
      o.channels[c.channel] = c.status
      break
    case 'apikeys': {
      if (c.action === '创建') {
        check('新增')
        const x = c.value
        if (!x.name.trim() || !(Date.parse(x.expires + ':00+08:00') > now))
          throw Error('名称必填，到期时间须晚于当前时间')
        if (o.keys.some((k) => k.id === x.id)) throw Error('记录已存在')
        o.keys.unshift({
          id: x.id,
          name: x.name.trim(),
          description: x.description,
          created: time,
          expires: x.expires,
          disabled: false,
        })
      } else {
        check('修改')
        const x = o.keys.find((v) => v.id === c.id)
        if (!x) throw Error('记录不存在')
        if (c.action === '停用') x.disabled = true
        else x.expires = time
      }
      break
    }
    case 'metadata': {
      const x = c.value,
        old = o.fields.find((v) => v.id === x.id)
      x.key = x.key.trim()
      x.name = x.name.trim()
      x.values = x.kind === '枚举' ? x.values.map((v) => v.trim()) : []
      if (!x.name || !x.key || ['__proto__', 'constructor', 'prototype'].includes(x.name))
        throw Error('字段名和 Key 必填且须有效')
      if (
        o.fields.some(
          (f) =>
            f.id !== x.id &&
            (norm(f.name) === norm(x.name) ||
              ((x.scope === f.scope || x.scope === '全部' || f.scope === '全部') &&
                norm(f.key) === norm(x.key))),
        )
      )
        throw Error('字段名或同范围 Key 重复')
      if (
        x.kind === '枚举' &&
        (!x.values.length || x.values.some((v) => !v) || new Set(x.values).size !== x.values.length)
      )
        throw Error('枚举值必填且不能重复')
      if (
        old &&
        (builtins.some((v) => v.id === old.id) ||
          (fieldRefs(m, old.name) &&
            (old.key !== x.key ||
              old.kind !== x.kind ||
              old.name !== x.name ||
              old.scope !== x.scope ||
              old.values.some((v) => !x.values.includes(v)))))
      )
        throw Error('内置或已引用字段不能变更定义')
      save(o.fields, {
        id: x.id,
        name: x.name,
        key: x.key,
        scope: x.scope,
        kind: x.kind,
        values: x.values,
        enabled: x.enabled,
      })
      break
    }
    case 'notice': {
      const list = o.notices
      if (c.action === '推进') {
        check('修改')
        if (!Number.isInteger(c.minutes) || c.minutes < 0 || c.minutes > 525600)
          throw Error('请填写有效分钟数')
        o.offset += c.minutes * 60000
      } else if (c.action === '草稿') {
        check(list.some((v) => v.id === c.value.id) ? '修改' : '新增')
        draft(list, c.value, m.directory!)
      } else {
        check('修改')
        const n = list.find((v) => v.id === c.id)
        if (!n) throw Error('公告不存在')
        transition(n, c.action, now + o.offset)
      }
      dispatch(m, list, now + o.offset, c.action === '重投' ? c.id : undefined)
      break
    }
    case 'tag': {
      const x = c.value,
        old = o.tags.find((v) => v.id === x.id)
      x.name = x.name.trim()
      x.group = x.group.trim()
      if (!x.name || !x.kind.trim() || !x.scopes.length) throw Error('名称、类型和适用范围必填')
      if (
        o.tags.some(
          (v) =>
            v.id !== x.id &&
            norm(v.name) === norm(x.name) &&
            norm(v.kind) === norm(x.kind) &&
            norm(v.group) === norm(x.group),
        )
      )
        throw Error('组内同类标签名称重复')
      save(o.tags, {
        id: x.id,
        name: x.name,
        group: x.group,
        scopes: x.scopes,
        kind: x.kind.trim(),
        enabled: x.enabled,
        creator: old?.creator ?? role,
        created: old?.created ?? time,
        by: role,
        updated: time,
      })
      break
    }
    case 'template':
    case 'prompt': {
      const rows = o[c.page],
        x = c.value,
        old = rows.find((v) => v.id === x.id)
      x.title = x.title.trim()
      if (!x.title || !x.text.trim()) throw Error('标题和正文必填')
      if (rows.some((v) => v.id !== x.id && norm(v.title) === norm(x.title)))
        throw Error('标题重复')
      if (
        c.page === 'prompt' &&
        /[{}]/.test(x.text.replace(/\{\{([^{}]+)\}\}/g, (t, k) => (variables.includes(k) ? '' : t)))
      )
        throw Error('未知变量，请使用提供的变量')
      save(rows, {
        id: x.id,
        title: x.title,
        text: x.text,
        category: x.category.trim() || '通用',
        enabled: old?.enabled ?? true,
        version: (old?.version ?? 0) + 1,
        history: old
          ? [...old.history, { title: old.title, text: old.text, category: old.category }]
          : [],
      })
      break
    }
    case 'fee':
      check('修改')
      if (role === 'editor') throw Error('无金额权限')
      if (c.action === '补录') {
        if (o.extra) throw Error('此事件已经入账')
        if (!m.assetJournal?.c5) throw Error('请先执行 J04')
        o.extra = true
      }
      break
  }
}
