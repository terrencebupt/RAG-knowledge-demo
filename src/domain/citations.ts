import type { Meta, Role } from './model'
import type { Source } from './agents'
import { published, until } from './documents'
import { available, effective, itemLevel } from './knowledge'

export type Citation = Pick<Source, 'library' | 'item' | 'v' | 'summary'>

// 聊天历史、导出与再次领取都按同一引用版本复核，历史版本需要追溯权限。
export function citationAccess(m: Meta, r: Role, s: Citation) {
  const l = m.knowledge.libraries.find((l) => l.id === s.library)
  const i = l?.items.find((i) => i.id === s.item)
  if (!l || !i || !available(l, i)) return
  const level = itemLevel(l, i, r)
  const current = published(i)
  const v =
    current?.n === s.v ? current : level >= 4 ? i.versions?.find((x) => x.n === s.v) : undefined
  if (!v?.publishedAt || v.stage !== '处理完成' || !effective(v)) return
  return { level, end: v.end ? until(v.end) : Infinity }
}
export function sourceLevel(m: Meta, r: Role, s: Citation) {
  return citationAccess(m, r, s)?.level ?? 0
}

export const unavailableAnswer = '来源版本暂不可访问'
export function canReadAnswer(m: Meta, r: Role, sources: Citation[]) {
  return sources.every((c) => sourceLevel(m, r, c) >= (c.summary ? 1 : 2))
}
