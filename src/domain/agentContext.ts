import type { Agent, Turn } from './agents'

export const materials = ['行程单', '费用凭证'] as const
export function materialList(value: string) {
  return [
    ...new Set(
      value
        .replace(/\s+/g, '')
        .split(/(?:以及|和|及|、|,|，|;|；)+/)
        .filter(Boolean),
    ),
  ]
}
type Change = { mode: 'replace' | 'add' | 'invalidate'; items: string[] }
function change(text: string): Change | undefined {
  const clean = text.replace(/\s+/g, '').replace(/[。！!]+$/, '')
  const body = clean.replace(/^(?:更正|其实|刚才说错了)[，,：:]?/, '')
  if (/^(?:如果|假如|要是|假设|难道)/.test(body) || /[?？吗么]$/.test(body)) return
  const invalid: Change = { mode: 'invalidate', items: [] }
  const personal = /^(我|本人)/.test(body)
  if (!personal) return body !== clean ? invalid : undefined
  if (/没|未|不是|并非|撤回|撤销|退回|作废/.test(body)) return invalid
  const claim = body.match(
    /^(?:我|本人)(?:目前|这次|本次)?(已经|已)?(只|仅)?(补交|提交|上交|交)(了|的是)?(.*)$/,
  )
  if (!claim || !(claim[1] || claim[4])) return body !== clean ? invalid : undefined
  const items = materialList(claim[5].replace(/一份/g, ''))
  if (!items.length || items.some((v) => !materials.some((m) => m === v))) return invalid
  const complete = !!claim[2] || items.length === materials.length
  return { mode: complete ? 'replace' : claim[3] === '补交' ? 'add' : 'invalidate', items }
}
const archiveRule =
  /^(?:这次|本次)?(?:需要提交哪些归档材料|归档(?:要交什么|需要哪些材料|要提交什么材料|需要提交什么))$/
const sufficiency =
  /^(?:(?:如果|假设|假如|要是|如果说)?(?:我|本人)?(?:只|仅)(?:交|提交|上交)了?行程单)(?:这样)?(?:就)?(?:够了?|可以了?)吗$/
const missingQuestion = /^(?:那|还|我|那么)*(?:缺哪一项|缺什么|缺什么材料)$/
export function travelIntent(text: string) {
  const raw = text.trim().replace(/[^\S\n]/g, '')
  const normalized = raw.replace(/[\s?？。！!,，、;；]/g, '')
  const rule = archiveRule.test(normalized)
  const suffix = raw.match(
    /(?:这次|本次)?(?:需要提交哪些归档材料|归档(?:要交什么|需要哪些材料|要提交什么材料|需要提交什么))[?？。！!]*$/,
  )
  // 先识别末尾的问题，再判断前面的陈述，避免句末问号吞掉整轮更正。
  const tail = raw.match(/[,，。!！;；\n]([^,，。!！;；\n?？]+)[?？。！!]*$/)
  const asksMissing = !!tail && missingQuestion.test(tail[1])
  const separateQuestion = tail && /^[。!！;；\n]/.test(tail[0]) && /[?？]$/.test(raw)
  const question = suffix ?? (asksMissing || separateQuestion ? tail : undefined)
  const statement = question ? raw.slice(0, question.index).replace(/[,，。!！;；\n]+$/, '') : raw
  const fact = change(statement)
  const reverse = sufficiency.test(normalized)
  return {
    fact,
    reverse,
    archive: !!suffix || rule || reverse || (!!fact && fact.mode !== 'invalidate'),
    follow: missingQuestion.test(normalized) || (asksMissing && !!fact),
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
