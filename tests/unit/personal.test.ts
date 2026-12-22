import { expect, it, vi, afterEach } from 'vitest'
import { seed } from '../../src/domain/model'
import { prepareWorkspace } from '../../src/application/workbench'
import { prepareDirectory } from '../../src/domain/directory'
import {
  personal,
  applyPersonal,
  personalView,
  claimFile,
  invalidateFiles,
  archive,
} from '../../src/domain/personal'
function setup() {
  const m = seed()
  prepareWorkspace(m)
  prepareDirectory(m)
  return m
}
afterEach(() => vi.useRealTimers())
it('PC02 旧已读记录迁移，重复打开保留首次时间，删除只改本人', () => {
  const m = setup()
  m.read = { a: ['N1'] }
  const a = personal(m, 'a'),
    at = a.mail[0].read
  expect(at).toBeTruthy()
  applyPersonal(m, 'a', { op: 'mail', ids: ['N1', 'N2'] })
  expect(a.mail[0].read).toBe(at)
  applyPersonal(m, 'a', { op: 'mail', ids: ['N3'], remove: true })
  expect(a.mail).toHaveLength(2)
  expect(personal(m, 'b').mail[0].read).toBeUndefined()
})
it('PC02 全部已读固定选择集合，部分失败和新信均未读', () => {
  const m = setup(),
    p = personal(m, 'a'),
    ids = p.mail.map((n) => n.id)
  applyPersonal(m, 'a', { op: 'incoming' })
  applyPersonal(m, 'a', { op: 'mail', ids, fail: 'N1' })
  expect(p.mail.filter((n) => !n.read)).toHaveLength(2)
})
it('PC03 生成中、完成与到期时间点，任务视图不含文件内容', () => {
  vi.useFakeTimers()
  const m = setup()
  applyPersonal(m, 'a', { op: 'request', scope: 'office' })
  const first = () => personalView(m, 'a').files[0]
  expect(first().state).toBe('排队')
  vi.advanceTimersByTime(800)
  expect(first().state).toBe('生成中')
  expect(() => claimFile(m, 'a', first().id)).toThrow()
  vi.advanceTimersByTime(1000)
  expect(first().state).toBe('已完成')
  expect(first()).not.toHaveProperty('body')
  expect(claimFile(m, 'a', first().id).name).toContain('办公')
  applyPersonal(m, 'a', { op: 'expire' })
  expect(() => claimFile(m, 'a', first().id)).toThrow()
})
it('X12 收窄再恢复不复活旧任务；无关文件有效，跨身份领取被拒绝', () => {
  const m = setup(),
    policy = m.directory!.policies.find((p) => p.id === 'b')!
  applyPersonal(m, 'b', { op: 'request', scope: 'finance' })
  policy.scopes = ['office']
  invalidateFiles(m)
  expect(personalView(m, 'b').files[0].name).toBe('受限资料')
  policy.scopes.push('finance')
  expect(() => claimFile(m, 'b', 'F')).toThrow()
  expect(() => claimFile(m, 'a', 'O')).toThrow()
  expect(claimFile(m, 'b', 'O').body.size).toBeGreaterThan(0)
  expect(personalView(m, 'b').files[0].state).toBe('已作废')
})
it('PC03 业务快照重复领取无新增，撤去分析授权后失效', async () => {
  const m = setup(),
    file = new File(['saved'], 'sample.xlsx')
  const id = archive(m, 'a', file, { kind: 'report' }, '统计', '1 项')
  expect(await claimFile(m, 'a', id).body.text()).toBe('saved')
  claimFile(m, 'a', id)
  expect(personal(m, 'a').files).toHaveLength(1)
  const a = m.directory!.policies.find((x) => x.id === 'a')!
  a.rights = a.rights.filter((x) => x !== 'analytics.查看')
  invalidateFiles(m)
  a.rights.push('analytics.查看')
  expect(() => claimFile(m, 'a', id)).toThrow()
})
it('PC07 只登出仍在线的其他设备，重复提交不更改时间', () => {
  const m = setup(),
    p = personal(m, 'a')
  applyPersonal(m, 'a', { op: 'devices' })
  const ids = p.devices.map((d) => d.id)
  applyPersonal(m, 'a', { op: 'disconnect', ids, fail: 'tablet' })
  expect(p.devices.filter((d) => !d.offline).map((d) => d.id)).toEqual(['current', 'tablet'])
  const at = p.devices[1].offline
  applyPersonal(m, 'a', { op: 'disconnect', ids })
  expect(p.devices[1].offline).toBe(at)
  expect(p.devices.filter((d) => !d.offline)).toHaveLength(1)
})
it('PC06/08/09 偏好和使用反馈独立，改密仅写版本与退出状态', () => {
  const m = setup()
  applyPersonal(m, 'a', { op: 'language', locale: 'en' })
  applyPersonal(m, 'a', { op: 'feedback', title: '帮助', body: '说明' })
  applyPersonal(m, 'a', { op: 'password' })
  expect(personal(m, 'b')).toMatchObject({ locale: 'zh', feedback: [], credential: 1 })
  expect(personal(m, 'a').credential).toBe(2)
  expect(m.sessions.a).toEqual({ active: false, revision: 2 })
  expect(m.operationSamples).toBeUndefined()
})
