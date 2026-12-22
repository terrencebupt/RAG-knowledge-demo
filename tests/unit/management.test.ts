import { expect, it } from 'vitest'
import { setup } from './agentFixture'
import { prepareDirectory } from '../../src/domain/directory'
import {
  personal,
  personalView,
  generateSheet,
  claimFile,
  invalidateFiles,
  applyPersonal,
} from '../../src/domain/personal'
import { system, catalog, applySystem } from '../../src/domain/system'
import { managementView } from '../../src/application/management'
import { office, type ManagementChange } from '../../src/domain/management'
import { newNotice, dispatch, schedule } from '../../src/domain/announcements'
import { beijing } from '../../src/domain/documents'
import { bindingName } from '../../src/domain/admissionRules'
import { validField, supports, type Definition } from '../../src/domain/managedFields'
import { billing, summary, uniqueBills, packageState } from '../../src/domain/billing'
import { calls } from '../../src/domain/consumption'
import { auditRows } from '../../src/domain/audit'
function fixture() {
  const f = setup(),
    { m } = f,
    d = prepareDirectory(m),
    s = system(m),
    o = office(s)
  const save = (value: ManagementChange, revision = s.rev) =>
    applySystem(m, 'a', {
      revision,
      attempt: crypto.randomUUID(),
      change: { op: 'management', value },
    })
  return { ...f, d, s, o, save }
}
it('U49–50 日志只呈现标识与变更字段，按时间倒序，操作正文不进入明细', () => {
  const x = {
    action: 'directory.role',
    actor: 'a' as const,
    fields: ['name'],
    objects: ['b'],
    at: '2026-12-15 09:00',
    body: '不能展示',
    result: '内部输入',
  }
  const log = auditRows([x, { ...x, at: '2026-12-15T02:00:00.000Z', result: '模拟失败' }])
  expect(log.map((v) => v.result)).toEqual(['失败', '成功'])
  expect(JSON.stringify(log)).not.toMatch(/不能展示|内部输入/)
})
it('U52 仅撤销导出保留设备查询，迁移后不再自动补权，旧文件不得复活', () => {
  const { m, d } = fixture(),
    p = d.policies.find((v) => v.id === 'a')!
  const issue = () =>
    generateSheet(
      m,
      'a',
      {
        source: { kind: 'devices' },
        sheet: { title: '会话', rows: [['设备'], ['样例']], criteria: '' },
        module: '设备',
        range: '全部',
      },
      () => new File(['demo'], 'demo.xlsx'),
    )
  const file = issue()
  p.rights = p.rights.filter((x) => x !== 'device-analysis.导出')
  prepareDirectory(m)
  expect(p.rights).toContain('device-analysis.查看')
  expect(issue).toThrow('授权')
  invalidateFiles(m)
  p.rights.push('device-analysis.导出')
  expect(() => claimFile(m, 'a', file.id)).toThrow()
  expect(issue().id).not.toBe(file.id)
})
it('U55–56 配置枚举与日期，绑定后不可改 Key，停用时保留已有值并阻止新策略引用', () => {
  const { s, o, save, l, m } = fixture()
  const x: Definition = {
    id: 'mx',
    key: 'project',
    name: '阶段',
    enabled: true,
    kind: '枚举',
    scope: '通用知识库',
    values: ['测试', '上线'],
  }
  save({ page: 'metadata', value: x })
  expect(supports(x, '结构化知识库')).toBe(false)
  expect(validField(x, '测试')).toBe(true)
  expect(validField(x, '演示')).toBe(false)
  expect(validField({ ...x, kind: '日期' }, '2026-02-29')).toBe(false)
  l.fields = ['阶段']
  l.items[0].attributes = { 阶段: '测试' }
  expect(() => save({ page: 'metadata', value: { ...x, key: 'other' } })).toThrow('已引用')
  const rule = {
    ...s.rules[0],
    field: '元数据',
    attribute: x.name,
    kind: x.kind,
    values: ['测试'],
    op: '属于',
  }
  applySystem(m, 'a', { change: { op: 'rule', value: rule }, revision: s.rev, attempt: 'r' })
  const plan = {
    id: 'plan',
    name: '项目规则',
    enabled: true,
    draft: false,
    version: 0,
    rules: [{ rule, action: '人工复核' as const }],
  }
  const publish = () =>
    applySystem(m, 'a', { revision: s.rev, attempt: 'p', change: { op: 'plan', value: plan } })
  publish()
  save({ page: 'metadata', value: { ...x, enabled: false } })
  expect(publish).toThrow('失效')
  expect(bindingName(s.plans[0])).toBe('项目规则 · v1')
  expect(l.items[0].attributes.阶段).toBe('测试')
  expect(validField(o.fields[0], '测试')).toBe(false)
})
it('U57–58 J05 到点取团队去重、重复唤醒、撤回重发、失去接收权不复活，保留原阅读时间', () => {
  const { d, o, m, save } = fixture(),
    now = Date.now(),
    start = now + 3600000
  const x = {
    ...newNotice(now),
    title: '演示公告',
    body: '正文',
    targets: ['a', 'team:team'],
    start: beijing(start),
  }
  save({ page: 'notice', action: '草稿', value: x })
  save({ page: 'notice', action: '发布', id: x.id })
  const list = o.notices
  expect(schedule(list, 0)).toBeLessThanOrEqual(start)
  expect(dispatch(m, list, start - 61000)).toBe(false)
  d.teams[0].users.push('a', 'editor')
  expect(dispatch(m, list, start)).toBe(true)
  expect(dispatch(m, list, start)).toBe(false)
  expect(list[0].sent).toEqual(['a', 'b', 'editor'])
  const letter = personal(m, 'a').mail[0]
  applyPersonal(m, 'a', { op: 'mail', ids: [letter.id] })
  const read = letter.read
  expect(read).toBeTruthy()
  d.teams[0].users = ['a']
  dispatch(m, list, start)
  d.teams[0].users.push('b')
  dispatch(m, list, start)
  expect(personalView(m, 'b').mail.some((n) => n.id === letter.id)).toBe(false)
  save({ page: 'notice', action: '撤回', id: x.id })
  expect(letter.read).toBe(read)
  expect(personalView(m, 'a').mail).toHaveLength(3)
  save({ page: 'notice', action: '发布', id: x.id })
  dispatch(m, list, start)
  expect(personalView(m, 'a').mail[0].id).not.toBe(letter.id)
  expect(list[0].previous[0].sent).toHaveLength(3)
})
it('U59–64 业务标签与模板版本独立，应用绑定旧提示词后不可强删，批量动作拒绝未知 ID', () => {
  const { save, g, s, l, o } = fixture()
  const tag = {
    id: 't',
    name: '项目',
    enabled: true,
    kind: '业务',
    group: '默认',
    scopes: ['知识库', '应用'],
  }
  save({ page: 'tag', value: tag })
  g.draft.tags.push('t')
  l.tags.push('t')
  save({ page: 'tag', value: { ...tag, name: '项目更新', scopes: ['应用'] } })
  expect(catalog(s).tags.find((v) => v.value === 't')).toEqual({
    name: '项目更新',
    enabled: false,
    value: 't',
  })
  expect(g.draft.tags).toContain('t')
  expect(() => save({ page: 'tag', action: '停用', ids: ['t', 'unknown'] })).toThrow()
  expect(o.tags[0].enabled).toBe(true)
  const tpl = { id: 'p', title: '提示', text: '{{用户问题}}', category: '业务' }
  save({ page: 'prompt', value: tpl })
  g.draft.promptSource = 'p'
  save({ page: 'prompt', value: { ...tpl, text: '更新' } })
  expect(o.prompt[0].history[0]).toMatchObject({ text: tpl.text })
  expect(() => save({ page: 'prompt', action: '删除', ids: ['p'] })).toThrow('引用')
})
it('U69–70 U79 无效示例不暴露给无权角色，旧配置与过期时间被拒绝', () => {
  const { save, m, s } = fixture()
  const key = {
    id: 'invalid',
    name: '演示',
    created: '',
    description: '无效',
    expires: beijing(Date.now() + 86400000),
    disabled: false,
  }
  save({ page: 'apikeys', action: '创建', value: key })
  expect(managementView(m, s, 'b', () => false).keys).toEqual([])
  expect(() => save({ page: 'apikeys', action: '停用', id: key.id }, 1)).toThrow('配置已更新')
  expect(() =>
    save({ page: 'apikeys', action: '创建', value: { ...key, expires: '2000-01-01T00:00' } }),
  ).toThrow('到期时间')
})
it('X10 U71–76 跨日账单按事件而非消息去重，补录不改调用，权限收回后无明细金额', () => {
  const { m, d } = fixture()
  const rows = billing(false, false, new Set(['C1', 'C2', 'C3']))
  expect(summary(uniqueBills([...rows, ...rows]))).toEqual({ amount: '0.15', tokens: 400 })
  expect(summary(rows.filter((x) => x.at.startsWith('2026-12-15')))).toEqual({
    amount: '0.03',
    tokens: 100,
  })
  expect(rows.map((v) => v.call)).not.toContain('C4')
  expect(summary(billing(true, true, new Set()))).toEqual({ amount: '0.18', tokens: '未提供' })
  d.policies[0].rights = d.policies[0].rights.filter((k) => k !== 'fee.查看')
  expect(calls(m, 'a', '统计样例').rows.every((v) => v.cents === undefined)).toBe(true)
  expect(packageState('1', '2', '1')).toBe('有效')
  expect(packageState('1', '2', '2')).toBe('已过期')
})
