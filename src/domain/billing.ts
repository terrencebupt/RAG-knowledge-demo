import fixture from '../../docs/reference/02f-samples.json'
import { currency } from './consumption'
export type Bill = {
  id: string
  message: string
  at: string
  model: string
  tokens?: number
  cents: number
  call?: string
}
export function billing(c5: boolean, extra: boolean, links: Set<string>) {
  const bills: Bill[] = []
  for (const c of [...fixture.calls, ...(c5 ? [fixture.j04.call] : [])]) {
    if (!c.ok) continue
    const index = Number(c.id.slice(1)) - 1
    const day = c.id === 'C3' ? '2026-12-16' : c.day
    bills.push({
      id: 'BILL-' + (index + 1),
      at: day + 'T10:0' + index,
      model: fixture.models.find((v) => v.id === c.model)!.name,
      message: c.message,
      call: links.has(c.id) ? c.id : undefined,
      cents: c.cents,
      tokens: c.tokens,
    })
  }
  if (extra)
    bills.push({
      id: 'BILL-ADJ',
      message: fixture.j04.call.message,
      at: '2026-12-16T11:00',
      model: '次日补录',
      cents: 2,
    })
  return uniqueBills(bills)
}
export function uniqueBills(rows: Bill[]) {
  return [...new Map(rows.map((b) => [b.id, b])).values()].sort(
    (a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id),
  )
}
export function summary(rows: Bill[]) {
  return {
    amount: currency(rows.reduce((n, b) => n + b.cents, 0)),
    tokens: rows.some((b) => b.tokens === undefined)
      ? '未提供'
      : rows.reduce((n, b) => n + b.tokens!, 0),
  }
}
export function packageState(start: string, end: string, now: string) {
  return end <= start ? '待核' : now < start ? '未生效' : now >= end ? '已过期' : '有效'
}
