import { available, itemLevel, libraryLevel, effective, type Knowledge } from './knowledge'
import { published, beijing } from './documents'
import type { Meta, Role } from './model'

export type Activity = {
  id: string
  key: string
  actor: Role
  at: string
  org: string
  kind: '创建' | '查看' | '访问库'
  sample?: boolean
}
export type Change = { day: string; lib: boolean; kind: '新增' | '恢复' | '移出'; count: number }
export type Timeline = {
  baseline?: { month: string; stock: number[]; active: number; cited: number; live: number }
  since: string
  start: [number, number]
  events: Change[]
}
export type Journal = { activity: Activity[]; stock: Partial<Record<Role, Timeline>>; c5?: string }
export const organization = (actor: Role) => (actor === 'b' ? '机构乙' : '机构甲')
function atOrganization(m: Meta, r: Role) {
  const org = m.directory?.people.find((p) => p.id === r)?.org
  return m.directory?.orgs.find((o) => o.id === org)?.name ?? organization(r)
}
export function journal(m: Meta): Journal {
  return (m.assetJournal ??= { activity: [], stock: {} })
}
export function recordOpen(
  m: Meta,
  actor: Role,
  lib: string,
  item: string,
  id: string,
  sample = false,
  now = Date.now(),
) {
  const j = journal(m)
  if (j.activity.some((e) => e.id === id)) return false
  const l = m.knowledge.libraries.find((l) => l.id === lib)
  if (!l || l.state !== '使用中' || libraryLevel(l, actor) < 2) return false
  const i = l.items.find((i) => i.id === item)
  if (item && (!i || !available(l, i) || i.kind === 'folder' || itemLevel(l, i, actor) < 2))
    return false
  if (
    sample &&
    (actor !== 'a' || !['A', 'B'].includes(lib) || (item && (lib !== 'A' || item !== 'X')))
  )
    return false
  j.activity.push({
    id,
    key: item ? lib + '/' + item : lib,
    actor,
    org: sample ? organization(actor) : atOrganization(m, actor),
    at: sample ? '2026-12-15T12:00' : beijing(now),
    kind: item ? '查看' : '访问库',
    sample,
  })
  return true
}
// 只在写事务边界对照库存。权限范围变化时重新建立起点，避免将撤权误记为删除。
function inventory(k: Knowledge, r: Role) {
  const keys = new Set<string>(),
    known = new Set<string>(),
    rights = new Map<string, string>()
  let libs = 0
  for (const l of k.libraries) {
    const level = libraryLevel(l, r)
    known.add(l.id)
    rights.set(
      l.id,
      JSON.stringify([
        level,
        l.items.filter((i) => Object.keys(i.grants).length).map((i) => [i.id, i.grants]),
      ]),
    )
    if (level >= 2 && l.state === '使用中') {
      keys.add(l.id)
      libs++
    }
    for (const i of l.items) {
      if (i.kind === 'folder') continue
      const key = l.id + '/' + i.id
      known.add(key)
      if (!available(l, i)) continue
      const access = itemLevel(l, i, r),
        v = published(i)
      if (access >= 4 || (access >= 2 && v && effective(v))) keys.add(key)
    }
  }
  return { keys, known, libs, rights }
}
export function trackInventory(m: Meta, now = Date.now()) {
  const epoch = m.epoch,
    j = journal(m),
    at = beijing(now),
    day = at.slice(0, 10)
  const roles = ['a', 'editor'] as const
  const before = roles.map((r) => inventory(m.knowledge, r))
  return () => {
    if (epoch !== m.epoch) return

    for (const l of m.knowledge.libraries) {
      for (const i of l.items) {
        const key = l.id + '/' + i.id
        if (i.kind !== 'folder' && i.createdBy && !before[0].known.has(key)) {
          j.activity.push({
            kind: '创建',
            key,
            id: 'create/' + key,
            at,
            actor: i.createdBy,
            org: atOrganization(m, i.createdBy),
          })
        }
        if (!j.c5 && key === 'A/X') {
          const version = i.versions?.find(
            (v) => v.n === 2 && v.note?.trim() === 'J04' && v.publishedAt && v.stage === '处理完成',
          )
          if (version) j.c5 = version.publishedAt
        }
      }
    }
    roles.forEach((r, index) => {
      const old = before[index],
        next = inventory(m.knowledge, r)
      const initial = (v: typeof old): Timeline => ({
        since: day,
        start: [v.libs, v.keys.size - v.libs],
        events: [],
      })
      if ([...old.rights].some(([id, v]) => next.rights.has(id) && next.rights.get(id) !== v)) {
        j.stock[r] = initial(next)
        return
      }
      const series = (j.stock[r] ??= initial(old))
      const write = (key: string, kind: Change['kind']) => {
        const lib = !key.includes('/')
        const prior = series.events.findLast(
          (e) => e.day === day && e.lib === lib && e.kind === kind,
        )
        if (prior) prior.count++
        else series.events.push({ day, lib, kind, count: 1 })
      }
      for (const key of next.keys)
        if (!old.keys.has(key)) write(key, old.known.has(key) ? '恢复' : '新增')
      for (const key of old.keys) if (!next.keys.has(key)) write(key, '移出')
    })
  }
}
