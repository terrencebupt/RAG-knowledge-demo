import type { Agent, Turn } from './agents'

// 在判断语气前保留问号与分句边界。只把完整的第一人称、已完成陈述作为事实。
const statement =
  /^(?:我|本人)(?:目前|这次|本次)?(?:已经|已)?(?:只|仅)(?:提交|上交|交)(?:了)?(?:一份)?行程单/
const completed = /(?:已|了)/
const archiveRule =
  /^(?:这次|本次)?(?:需要提交哪些归档材料|归档(?:要交什么|需要哪些材料|要提交什么材料|需要提交什么))$/
const sufficiency =
  /^(?:(?:如果|假设|假如|要是|如果说)?(?:我|本人)?(?:只|仅)(?:交|提交|上交)了?行程单)(?:这样)?(?:就)?(?:够了?|可以了?)吗$/
export function travelIntent(text: string) {
  const raw = text.trim().replace(/[^\S\n]/g, '')
  const clauses = raw.split(/[,，。!！;；\n]+/).filter(Boolean)
  const first = clauses[0] ?? ''
  const claim = first.match(statement)?.[0] ?? ''
  const rest = first.slice(claim.length)
  const rule = (s: string) => archiveRule.test(s.replace(/[?？]+$/, ''))
  const normalized = raw.replace(/[\s?？。！!,，、;；]/g, '')
  const submitted =
    completed.test(claim) &&
    (rest
      ? clauses.length === 1 && rule(rest)
      : clauses.length === 1 || (clauses.length === 2 && rule(clauses[1])))
  const reverse = sufficiency.test(normalized)
  return {
    submitted,
    reverse,
    archive: submitted || reverse || rule(normalized) || (clauses.length === 2 && rule(clauses[1])),
    follow: /^(?:那|还|我|那么)*(?:缺哪一项|缺什么|缺什么材料)$/.test(normalized),
    correction:
      /^(?:更正|其实|刚才说错了)?(?:我|本人).*(?:(?:没|未|并非|不是|撤回|更正).*行程单|(?:交|提交)了?费用凭证)/.test(
        normalized,
      ),
  }
}

// 先截取已完成轮次。未命中、已失效的资料也会消耗窗口位置。
export function recentTurns(a: Agent, t: Turn, rounds: number) {
  const end = a.turns.indexOf(t)
  if (!Number.isSafeInteger(rounds) || rounds <= 0 || end <= 0) return []
  return a.turns
    .slice(0, end)
    .filter(
      (x) =>
        x.state === '已完成' &&
        x.user === t.user &&
        x.thread === t.thread &&
        x.channel === t.channel,
    )
    .slice(-rounds)
}
