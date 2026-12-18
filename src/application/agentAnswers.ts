import {
  access,
  agents,
  bound,
  official,
  type Agent,
  type Config,
  type Source,
  type Turn,
} from '../domain/agents'
import { published, travelPages } from '../domain/documents'
import { available, effective, itemLevel, itemPath, libraryLevel } from '../domain/knowledge'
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
        effective(v)
      )
    }),
  )
}
function sourceLevel(m: Meta, r: Role, s: Source) {
  const l = m.knowledge.libraries.find((l) => l.id === s.library)
  const i = l?.items.find((i) => i.id === s.item)
  if (!l || !i || !available(l, i)) return 0
  const v = published(i)
  const level = itemLevel(l, i, r)
  if (v?.n === s.v && v.publishedAt && v.stage === '处理完成' && effective(v)) return level
  // 历史版本沿用原文阅读器的追溯范围。
  return level >= 4 && i.versions?.some((v) => v.n === s.v && v.publishedAt && effective(v))
    ? level
    : 0
}
export function viewTurn(m: Meta, r: Role, t: Turn) {
  const show = (s: Source) => !s.summary && sourceLevel(m, r, s) >= 2
  const hidden = t.sources.some((s) => sourceLevel(m, r, s) < (s.summary ? 1 : 2))
  const debug = t.user === r && t.channel === '调试' ? t.debug : undefined
  return {
    ...t,
    debug,
    answer: hidden ? '来源版本暂不可访问' : t.answer,
    sources: hidden ? [] : t.sources.filter(show),
    context: debug ? t.context.filter(show) : [],
    candidates: debug ? t.candidates.filter(show) : [],
  }
}
export function agentView(m: Meta, r: Role) {
  return agents(m).flatMap((a) => {
    const level = access(a, r),
      live = a.versions.at(-1)?.config
    if (!level || (!live && level < 2)) return []
    const turns = a.turns
      .filter((t) => (official(t) ? t.user === r || level >= 3 : t.user === r && level >= 2))
      .map((t) => viewTurn(m, r, t))
    const edit =
      level >= 2
        ? {
            draft: a.draft,
            prompts: a.prompts,
            members: level >= 3 ? a.members : {},
            open: a.open,
            live,
          }
        : undefined
    const display = live
      ? {
          name: live.name,
          description: live.description,
          tags: live.tags,
          avatar: live.avatar,
          welcome: live.welcome,
          first: live.first,
          placeholder: live.placeholder,
          brand: live.brand,
          signature: live.signature,
          title: live.title,
          hint: live.hint,
          color: live.color,
          questions: live.questions,
          links: live.links.filter((x) => permittedLink(m, r, x)),
        }
      : undefined
    return [
      {
        id: a.id,
        owner: a.owner,
        kind: a.kind,
        level,
        edit,
        display,
        revision: a.revision,
        sdk: a.sdk,
        created: a.created,
        updated: a.updated,
        version: a.versions.length,
        uses: a.turns.filter((t) => official(t) && t.state === '已完成').length,
        turns,
      },
    ]
  })
}
export type AgentView = ReturnType<typeof agentView>[number]
const normalize = (s: string) => s.replace(/[\s?？。！!,，、]/g, '').toLowerCase()
const noMatch = '在当前可用资料中未找到依据。请补充问题或核对资料范围。'
async function answer(m: Meta, table: WriteTable, a: Agent, t: Turn, c: Config) {
  if (!c.rag) return '检索已关闭，本地模拟没有可用的独立回答。'
  if (c.kms !== '' || c.qms !== '') return '暂无该参数组合的演示结果'
  const q = normalize(t.question)
  if (!q) return noMatch
  const follow = /^(那|还|我|那么)*(缺哪一项|缺什么|缺什么材料)$/.test(q)
  const previous = c.rounds
    ? a.turns
        .slice(0, a.turns.indexOf(t))
        .filter(
          (x) =>
            x.thread === t.thread &&
            x.user === t.user &&
            x.channel === t.channel &&
            x.state === '已完成' &&
            x.sources.length &&
            x.sources.every((s) => bound(c).includes(s.library) && sourceLevel(m, t.user, s) > 0),
        )
        .slice(-c.rounds)
    : []
  if (follow && !previous.some((x) => /只交了?行程单/.test(x.question)))
    return '请先补充你已经提交的材料。'
  const preparation = q === '出行前要做哪些准备'
  const meeting = q === '如何预约会议室'
  const reverse = /^只交行程单(就)?够了?吗$/.test(q)
  const archive =
    follow ||
    reverse ||
    /^(我只交了行程单)?(这次|本次)?(需要提交哪些归档材料|归档(要交什么|需要哪些材料|要提交什么材料|需要提交什么))$/.test(
      q,
    )
  const hits: Source[] = []
  let hasDocuments = false
  for (const l of m.knowledge.libraries) {
    if (
      !bound(c).includes(l.id) ||
      !usable(m, t.debug ? t.user : a.owner, l.id) ||
      !libraryLevel(l, t.user)
    )
      continue
    for (const i of l.items) {
      const v = published(i),
        right = itemLevel(l, i, t.user)
      if (
        !right ||
        !available(l, i) ||
        !v ||
        !v.publishedAt ||
        v.stage !== '处理完成' ||
        !effective(v) ||
        !['file', 'qa'].includes(i.kind)
      )
        continue
      hasDocuments = true
      const prepareAnswer = preparation && i.kind === 'qa' && normalize(v.title) === '如何申请出差'
      const meetingAnswer = meeting && i.sample === 'D04' && !v.attempts.length
      const exact =
        prepareAnswer || meetingAnswer || [v.title, ...v.similar].some((x) => normalize(x) === q)
      if (!archive && !exact) continue
      const { parts } = await contentFor(m, table, l, i, v, false)
      // 加工切片跨页时，page 只表示起始页。用同一份样例原文的逐页文本定位命中句，兼容旧回执。
      const pages = v.flowJob && v.format === 'pdf' ? travelPages() : []
      const make = (index: number, score: number, sentence?: string): Source => {
        const page =
          (sentence && pages.find((p) => p.text.includes(sentence.trim()))?.page) ||
          parts[index].page
        return {
          library: l.id,
          scope: l.name,
          item: i.id,
          title: v.title,
          v: v.n,
          page,
          index,
          quote: parts[index].text.slice(-360),
          score,
          path: itemPath(l.id, i) + '?v=' + v.n + '&page=' + page,
          summary: right === 1,
        }
      }
      for (const [n, p] of parts.entries()) {
        const match = archive
          ? p.text.match(
              /(?:本次)?归档(?:(?:需要|需)(?:提交|交)?行程单和费用凭证|(?:只需|只要求|仅需)(?:提交|交)?行程单)(?:[。！]|$)/,
            )
          : null
        if (
          !match &&
          !(
            exact &&
            !archive &&
            n === 0 &&
            p.text.trim() &&
            (right >= 2 || (prepareAnswer && p.text.includes('在出行前提交申请')))
          )
        )
          continue
        const hit = make(n, 1, match?.[0])
        if (match) hit.quote = match[0]
        // 首页文章的目录摘要不含操作步骤，预置回答与随包 D04 正文同步核对。
        if (meetingAnswer) hit.quote = '选择日期和空闲时段，确认参会人数后检查预约信息。'
        hits.push(hit)
        const near = Math.min(c.near, parts.length)
        for (let j = Math.max(0, n - near); j <= Math.min(parts.length - 1, n + near); j++)
          if (j !== n) hits.push(make(j, 0.5 / (1 + Math.abs(n - j))))
      }
    }
  }
  if (!hasDocuments && t.debug) return '当前范围暂无可用资料，请核对知识配置与文档生效状态。'
  const sorted = hits.sort(
    (x, y) => y.score - x.score || x.item.localeCompare(y.item) || x.index - y.index,
  )
  const seen = new Set<string>()
  const distinct = sorted.filter((h) => {
    const key = [h.library, h.item, h.v, h.index].join('/')
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  t.candidates = distinct.slice(0, c.recall)
  // 聚合时先取每份文档的最高分片段。重排时优先保留能直接支撑回答的原文。
  const ranked = t.candidates.slice()
  if (c.aggregate) {
    const documents = new Set<string>()
    const first = new Set(
      ranked.filter((h) => {
        const key = h.library + '/' + h.item
        if (documents.has(key)) return false
        documents.add(key)
        return true
      }),
    )
    ranked.sort((x, y) => Number(first.has(y)) - Number(first.has(x)))
  }
  if (c.rerank)
    ranked.sort((x, y) => y.score - x.score || Number(!!x.summary) - Number(!!y.summary))
  t.context = ranked.slice(0, c.limit)
  const used = t.context.filter((s) => s.score === 1)
  if (!used.length) return noMatch
  const both = (s: Source) => s.quote.includes('费用凭证')
  if (archive && distinct.some((h) => h.score === 1 && both(h) !== both(used[0]))) {
    t.sources = used
    return '现有资料对归档材料的要求不一致，请确认适用的制度或日期。'
  }
  const best = used.find((s) => !s.summary) ?? used[0]
  t.sources = [best]
  if (!archive) {
    if (best.summary) return '请在出行前申请，获批后再安排行程。'
    return best.quote
  }
  if (best.summary) return both(best) ? '请备齐行程与费用两类证明。' : '请备齐行程证明。'
  if (!both(best)) return '本次归档只需提交行程单。'
  return follow
    ? '还缺费用凭证。'
    : reverse
      ? '不够。归档需要行程单和费用凭证。'
      : '本次归档需交行程单和费用凭证。'
}
export function nextAnswer(m: Meta) {
  return agents(m).reduce(
    (time, a) => a.turns.reduce((n, t) => (t.due ? Math.min(n, t.due) : n), time),
    Infinity,
  )
}
export async function finishAnswers(m: Meta, table: WriteTable, now: number) {
  let changed = false
  for (const a of agents(m))
    for (const t of a.turns) {
      if (!t.due || t.due > now || t.state !== '等待中') continue
      t.due = 0
      changed = true
      const level = access(a, t.user)
      if (
        !m.sessions[t.user].active ||
        !level ||
        (t.channel === '调试' && level < 2) ||
        (['SDK', '预览'].includes(t.channel) && !a.sdk)
      ) {
        t.state = '已停止'
        continue
      }
      if (t.fault) {
        t.state = '失败'
        continue
      }
      const c = t.debug ?? a.versions[t.version - 1].config
      t.answer = await answer(m, table, a, t, c)
      t.answerId = crypto.randomUUID()
      t.state = '已完成'
    }
  if (changed) m.seq++
  return changed
}
