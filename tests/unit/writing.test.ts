import { it, expect } from 'vitest'
import { agents } from '../../src/domain/agents'
import { writingError } from '../../src/domain/agentWriting'
import { applyAgent } from '../../src/application/agents'
import { agentView } from '../../src/application/agentAnswers'
import { applyWork, pendingWork, settleWork } from '../../src/application/agentWork'
import { setup, noStore } from './agentFixture'
async function fixture() {
  const { m, l } = setup()
  const a = agents(m)[3]
  Object.assign(a.draft, { description: '写作', libraries: ['A'] })
  a.members.b = '使用者'
  applyAgent(m, 'a', { id: 'W', op: 'publish', revision: 1 })
  const target = { id: 'W', object: 'w1', version: 1, revision: 0, channel: '站内' as const }
  const outline = {
    title: '提醒',
    points: '金额',
    sections: ['准备', '要求'],
    template: '默认',
    sourceKey: JSON.stringify(['A', 'X', 1]),
  }
  const initial = { ...target, op: 'compose' as const, outline }
  await applyWork(m, noStore, 'b', initial)
  const w = a.articles![0]
  const key = () => ({ ...target, revision: w.revision, attempt: w.attempt })
  const rewrite = () =>
    applyWork(m, noStore, 'b', {
      ...key(),
      op: 'rewrite',
      request: { target: '', mode: '调整语气', timeout: false },
    })
  return { m, l, a, w, key, initial, rewrite }
}
it('E40 来源、空章节和模板必填，初稿按素材提取，金额待补', async () => {
  const { m, a, w, initial } = await fixture()
  const c = a.draft.writing!
  expect(writingError({ ...c, sections: [] })).toContain('章节')
  expect(writingError({ ...c, title: '' })).toContain('标题')
  await expect(applyWork(m, noStore, 'b', initial)).rejects.toThrow()
  await expect(
    applyWork(m, noStore, 'b', {
      ...initial,
      object: 'other',
      outline: { ...initial.outline, sourceKey: '' },
    }),
  ).rejects.toThrow(/素材/)
  expect(w.editions[0].parts[0].text).toContain('金额待补')
  expect(w.source).toMatchObject({ v: 1, page: 12, index: 12 })
  expect(w.editions[0].parts[1].reference).toBe(true)
  expect(a.turns).toHaveLength(0)
})
it('E41 改写期间另存正文或恢复旧版后，迟到候选无法覆盖，全文采纳保留段落标识', async () => {
  const { m, w, key, rewrite } = await fixture()
  await rewrite()
  const old = pendingWork(m)[0]
  await applyWork(m, noStore, 'b', { ...key(), op: 'saveArticle', texts: ['新称呼', '新结论'] })
  expect(settleWork(m, old, false, old.due)).toBe(false)
  await expect(applyWork(m, noStore, 'b', { ...key(), op: 'accept' })).rejects.toThrow()
  expect(w.editions[1].parts[1].pending).toBe(true)
  await expect(applyWork(m, noStore, 'b', { ...key(), op: 'finalize' })).rejects.toThrow(/核对/)
  await rewrite()
  const fresh = pendingWork(m)[0]
  expect(settleWork(m, fresh, false, fresh.due)).toBe(true)
  const cmd = { ...key(), op: 'accept' as const }
  await applyWork(m, noStore, 'b', cmd)
  await expect(applyWork(m, noStore, 'b', cmd)).rejects.toThrow()
  expect(w.editions[2].parts.map((p) => p.text)).toEqual(['烦请新称呼', '烦请新结论'])
  expect(w.editions[2].parts.map((p) => p.id)).toEqual(w.editions[0].parts.map((p) => p.id))
  await rewrite()
  const stale = pendingWork(m)[0]
  await applyWork(m, noStore, 'b', { ...key(), op: 'restore', n: 1 })
  expect(settleWork(m, stale, false, stale.due)).toBe(false)
  expect(w.editions[3].parts).toEqual(w.editions[0].parts)
})
it('E42 定稿只读、恢复为新修订，材料撤权立即隐藏全部历史和候选', async () => {
  const { m, w, key, l, rewrite } = await fixture()
  await applyWork(m, noStore, 'b', { ...key(), op: 'finalize' })
  const final = structuredClone(w.editions[1])
  await expect(rewrite()).rejects.toThrow(/只读/)
  await applyWork(m, noStore, 'b', { ...key(), op: 'restore', n: 1 })
  expect(w.revision).toBe(3)
  expect(w.editions[1]).toEqual(final)
  expect(agentView(m, 'a').find((x) => x.id === 'W')!.articles).toEqual([])
  await rewrite()
  const k = pendingWork(m)[0]
  l.grants.b = 1
  settleWork(m, k, false, k.due)
  expect(w.candidate).toBeUndefined()
  const view = agentView(m, 'b').find((x) => x.id === 'W')!
  expect(view.articles).toEqual([])
  expect(view.options).toEqual([])
  await expect(applyWork(m, noStore, 'b', { ...key(), op: 'restore', n: 2 })).rejects.toThrow()
})
it('B24 正式稿件首次定稿计一次，恢复再定稿和预览不会增加问答与反馈', async () => {
  const { m, a, initial, key } = await fixture()
  const count = () => agentView(m, 'b').find((x) => x.id === 'W')!.uses
  a.sdk = true
  expect(count()).toBe(0)
  for (const op of ['finalize', 'reopen', 'finalize'] as const) {
    await applyWork(m, noStore, 'b', { ...key(), op })
    expect(count()).toBe(1)
  }
  for (const channel of ['预览', '调试', 'SDK'] as const) {
    const cmd = {
      ...initial,
      channel,
      object: channel,
      version: channel === '调试' ? a.revision : 1,
    }
    await applyWork(m, noStore, 'a', cmd)
    await applyWork(m, noStore, 'a', { ...cmd, revision: 1, op: 'finalize' })
    expect(count()).toBe(channel === 'SDK' ? 2 : 1)
  }
  expect(agents(m).flatMap((a) => a.turns)).toEqual([])
})

it('DEV12-R1 旧定稿或恢复命令到达事务时已过期，不产生修订和计次', async () => {
  const { m, w, key } = await fixture()
  const stale = key()
  await applyWork(m, noStore, 'b', {
    ...key(),
    op: 'saveArticle',
    texts: ['未审核', w.editions[0].parts[1].text],
  })
  for (const command of [
    { ...stale, op: 'finalize' as const },
    { ...stale, op: 'restore' as const, n: 1 },
  ]) {
    await expect(applyWork(m, noStore, 'b', command)).rejects.toThrow(/稿件已更新/)
  }
  const uses = () => agentView(m, 'b').find((x) => x.id === 'W')!.uses
  expect(w.editions).toHaveLength(2)
  expect(uses()).toBe(0)
  await applyWork(m, noStore, 'b', { ...key(), op: 'finalize' })
  expect(w.editions.at(-1)?.final).toBe(true)
  expect(uses()).toBe(1)
})
