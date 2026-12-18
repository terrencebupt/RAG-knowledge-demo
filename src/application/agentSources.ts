import { bound, type Config, type Source } from '../domain/agents'
import { published, travelPages } from '../domain/documents'
import { available, effective, itemLevel, itemPath, libraryLevel } from '../domain/knowledge'
import { stale } from '../domain/advanced'
import type { Meta, Role } from '../domain/model'
import type { WriteTable } from '../infra/database'
import { contentFor } from './documents'
export function usable(m: Meta, who: Role, id: string) {
  const l = m.knowledge.libraries.find((l) => l.id === id)
  return !!l && l.state === '使用中' && libraryLevel(l, who) >= 2
}
export function permittedLink(m: Meta, role: Role, x: Config['links'][number]) {
  if (x.type === '预设问题') return true
  if (x.type === '本地页面')
    return ['/home', '/workbench', '/agent', '/knowledge'].includes(x.target)
  return m.knowledge.libraries.some((l) =>
    l.items.some((i) => {
      const v = published(i)
      return (
        i.kind !== 'folder' &&
        x.target === itemPath(l.id, i) &&
        available(l, i) &&
        itemLevel(l, i, role) >= 2 &&
        v &&
        v.publishedAt &&
        v.stage === '处理完成' &&
        effective(v)
      )
    }),
  )
}
export function sourceLevel(m: Meta, r: Role, s: Source) {
  const l = m.knowledge.libraries.find((l) => l.id === s.library)
  const i = l?.items.find((i) => i.id === s.item)
  if (!l || !i || !available(l, i)) return 0
  const v = published(i)
  const level = itemLevel(l, i, r)
  if (v?.n === s.v) return v.publishedAt && v.stage === '处理完成' && effective(v) ? level : 0
  // 历史版本沿用原文阅读器的追溯范围。
  return level >= 4 &&
    i.versions?.some((v) => v.n === s.v && v.publishedAt && v.stage === '处理完成' && effective(v))
    ? level
    : 0
}

export const archiveSentence =
  /(?:本次)?归档(?:(?:需要|需)(?:提交|交)?行程单和费用凭证|(?:只需|只要求|仅需)(?:提交|交)?行程单)(?:[。！]|$)/
function documents(m: Meta, r: Role, owner: Role, c: Config) {
  const scope = bound(c)
  return m.knowledge.libraries.flatMap((l) =>
    !scope.includes(l.id) || !usable(m, owner, l.id)
      ? []
      : l.items.flatMap((i) => {
          const v = published(i)
          if (
            !v?.publishedAt ||
            v.stage !== '处理完成' ||
            !effective(v) ||
            !available(l, i) ||
            !['file', 'qa'].includes(i.kind) ||
            stale(l, i) ||
            itemLevel(l, i, r) < 2
          )
            return []
          return [
            {
              l,
              i,
              v,
              key: JSON.stringify([l.id, i.id, v.n]),
              label: l.name + ' / ' + v.title + ' · v' + v.n,
            },
          ]
        }),
  )
}
export const choices = (m: Meta, r: Role, owner: Role, c: Config) =>
  documents(m, r, owner, c).map(({ key, label }) => ({ key, label }))
export async function pickSource(
  m: Meta,
  table: WriteTable,
  r: Role,
  owner: Role,
  c: Config,
  key: string,
  requireRule: boolean,
) {
  const row = documents(m, r, owner, c).find((x) => x.key === key)
  if (!row) throw Error('资料权限或版本已变化，请重新选择')
  const { l, i, v } = row
  const parts = await contentFor(m, table, l, i, v, false)
    .then((x) => x.parts)
    .catch(() => {
      throw Error('读取资料失败，请重试')
    })
  if (!parts.length || (v.attempts.length && parts.length !== v.count))
    throw Error('资料不完整，请重新处理')
  const hit = parts.findIndex((p) => archiveSentence.test(p.text))
  if (requireRule && hit < 0) throw Error('所选资料没有可核对的归档要求，请选择有效制度')
  const index = hit >= 0 ? hit : parts.findIndex((p) => p.text.trim())
  if (index < 0) throw Error('资料没有可用正文')
  const part = parts[index],
    quote = part.text.match(archiveSentence)?.[0] ?? part.text.slice(0, 180)
  const page =
    (v.flowJob && v.format === 'pdf'
      ? travelPages().find((p) => p.text.includes(quote.trim()))?.page
      : 0) || part.page
  return {
    library: l.id,
    scope: l.name,
    item: i.id,
    title: v.title,
    v: v.n,
    page,
    index,
    quote,
    path: itemPath(l.id, i) + '?v=' + v.n + '&page=' + page,
    score: 1,
  } satisfies Source
}
