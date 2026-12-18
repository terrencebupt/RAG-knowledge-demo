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
import { materials, recentTurns, travelIntent } from '../domain/agentContext'
import { stale } from '../domain/advanced'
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
        v.publishedAt &&
        v.stage === '处理完成' &&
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
  if (v?.n === s.v) return v.publishedAt && v.stage === '处理完成' && effective(v) ? level : 0
  // 历史版本沿用原文阅读器的追溯范围。
  return level >= 4 &&
    i.versions?.some((v) => v.n === s.v && v.publishedAt && v.stage === '处理完成' && effective(v))
    ? level
    : 0
}
// 编辑区保留无效位置供显式移除或重新选择，隐藏受限标题与地址。
function visibleConfig(m: Meta, r: Role, c: Config): Config {
  return {
    ...c,
    links: c.links.map((x) =>
      permittedLink(m, r, x) ? x : { ...x, title: '目标暂不可访问', target: '' },
    ),
  }
}
export function viewTurn(m: Meta, r: Role, t: Turn) {
  const show = (s: Source) => !s.summary && sourceLevel(m, r, s) >= 2
  const hidden = t.sources.some((s) => sourceLevel(m, r, s) < (s.summary ? 1 : 2))
  const debug =
    t.user === r && t.channel === '调试' && t.debug ? visibleConfig(m, r, t.debug) : undefined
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
            draft: visibleConfig(m, r, a.draft),
            prompts: a.prompts,
            members: level >= 3 ? a.members : {},
            open: a.open,
            live: live && visibleConfig(m, r, live),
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
async function answer(
  m: Meta,
  table: WriteTable,
  a: Agent,
  t: Turn,
  c: Config,
  result: Pick<Turn, 'candidates' | 'context' | 'sources' | 'conflict'>,
) {
  if (!c.rag) return '检索已关闭，本地模拟没有可用的独立回答。'
  if (c.kms !== '' || c.qms !== '') return '暂无该参数组合的演示结果'
  const q = normalize(t.question)
  if (!q) return noMatch
  const intent = travelIntent(t.question)
  const { follow, reverse } = intent
  const missing = '请先补充你已经提交的材料。'
  const scope = new Set(bound(c))
  const binder = t.debug ? t.user : a.owner
  let basis: Source | undefined
  const supplied = new Set<string>()
  if (follow) {
    for (const prior of recentTurns(a, t, c.rounds)) {
      const { fact } = travelIntent(prior.question)
      if (!fact) continue
      const before = basis
      basis = undefined
      if (fact.mode !== 'add') supplied.clear()
      if (fact.mode === 'invalidate') continue
      // 旧版即使允许回看，也不能作为本轮的现行规则。冲突回答不能确立材料依据。
      const s = prior.sources[0]
      if (
        s &&
        !prior.conflict &&
        prior.sources.length === 1 &&
        scope.has(s.library) &&
        usable(m, binder, s.library) &&
        sourceLevel(m, t.user, s) >= (s.summary ? 1 : 2)
      ) {
        const item = m.knowledge.libraries
          .find((l) => l.id === s.library)
          ?.items.find((i) => i.id === s.item)
        if (
          item &&
          published(item)?.n === s.v &&
          (fact.mode === 'replace' ||
            (before &&
              before.path === s.path &&
              before.index === s.index &&
              before.library === s.library))
        ) {
          basis = s
          for (const name of fact.items) supplied.add(name)
        }
      }
      if (!basis) supplied.clear()
    }
    if (!basis) return missing
  }
  const preparation = q === '出行前要做哪些准备'
  const meeting = q === '如何预约会议室'
  const archive = follow || intent.archive
  const hits: Source[] = []
  let hasDocuments = false
  for (const l of m.knowledge.libraries) {
    if (!scope.has(l.id) || !usable(m, binder, l.id) || !libraryLevel(l, t.user)) continue
    for (const i of l.items) {
      const v = published(i),
        right = itemLevel(l, i, t.user)
      if (
        !right ||
        !available(l, i) ||
        stale(l, i) ||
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
      if (v.attempts.length && (!parts.length || parts.length !== v.count))
        throw Error('切片读取不完整')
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
  result.candidates = distinct.slice(0, c.recall)
  // 聚合时先取每份文档的最高分片段。重排时优先保留能直接支撑回答的原文。
  const ranked = result.candidates.slice()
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
  result.context = ranked.slice(0, c.limit)
  const used = result.context.filter((s) => s.score === 1)
  if (!used.length) return follow ? missing : noMatch
  const both = (s: Source) => s.quote.includes('费用凭证')
  if (archive && distinct.some((h) => h.score === 1 && both(h) !== both(used[0]))) {
    // 冲突不能成为后续追问的材料依据，即便上限只允许显示一个引用。
    result.conflict = true
    result.sources = used
    return '现有资料对归档材料的要求不一致，请确认适用的制度或日期。'
  }
  const best = basis
    ? used.find(
        (s) =>
          s.library === basis.library &&
          s.item === basis.item &&
          s.v === basis.v &&
          s.index === basis.index,
      )
    : (used.find((s) => !s.summary) ?? used[0])
  if (!best) return missing
  result.sources = [best]
  if (!archive) {
    if (best.summary) return '请在出行前申请，获批后再安排行程。'
    return best.quote
  }
  if (best.summary) return both(best) ? '请备齐行程与费用两类证明。' : '请备齐行程证明。'
  if (follow) {
    const required = both(best) ? materials : materials.slice(0, 1)
    const absent = required.filter((name) => !supplied.has(name))
    return absent.length
      ? '还缺' + absent.join('、') + '。'
      : '按你提供的清单，制度列出的' + (required.length === 2 ? '两项都' : '材料') + '已提交。'
  }
  if (!both(best)) return '本次归档只需提交行程单。'
  return reverse ? '不够。归档需要行程单和费用凭证。' : '本次归档需交行程单和费用凭证。'
}
// 只跨事务传递定位信息，不复用上次读到的授权或业务对象。
export type AnswerAttempt = Pick<
  Turn,
  'id' | 'user' | 'channel' | 'thread' | 'version' | 'attempt' | 'due'
> & { app: string; epoch: string }
export const attemptKey = (k: AnswerAttempt) =>
  JSON.stringify([k.epoch, k.app, k.id, k.attempt, k.due])
export function pendingAnswers(m: Meta, now = Infinity, paused?: ReadonlySet<string>) {
  const pending: AnswerAttempt[] = []
  for (const a of agents(m))
    for (const t of a.turns) {
      if (t.state !== '等待中' || !t.due || t.due > now) continue
      const { id, user, channel, thread, version, attempt, due } = t
      const key = { epoch: m.epoch, app: a.id, id, user, channel, thread, version, attempt, due }
      if (!paused?.has(attemptKey(key))) pending.push(key)
    }
  return pending
}
export function nextAnswer(m: Meta, paused?: ReadonlySet<string>) {
  return pendingAnswers(m, Infinity, paused).reduce((time, t) => Math.min(time, t.due), Infinity)
}
function locate(m: Meta, key: AnswerAttempt) {
  if (m.epoch !== key.epoch) return
  const a = agents(m).find((a) => a.id === key.app)
  const t = a?.turns.find((x) => x.id === key.id)
  if (
    !a ||
    !t ||
    t.state !== '等待中' ||
    t.due !== key.due ||
    !t.due ||
    t.attempt !== key.attempt ||
    t.user !== key.user ||
    t.thread !== key.thread ||
    t.channel !== key.channel ||
    t.version !== key.version
  )
    return
  return { a, t }
}
export function mayAnswer(m: Meta, a: Agent, t: Turn) {
  const level = access(a, t.user)
  const user = m.sessions[t.user]
  return (
    user.active &&
    (t.sessionRevision === undefined || t.sessionRevision === user.revision) &&
    level >= (official(t) ? 1 : 2) &&
    (!['SDK', '预览'].includes(t.channel) || a.sdk)
  )
}
export function clearResult(t: Turn, state: '已停止' | '失败' | '等待中', fault = '') {
  t.state = state
  t.due = 0
  t.fault = fault
  t.answer = ''
  delete t.conflict
  delete t.answerId
  delete t.feedback
  t.candidates = []
  t.context = []
  t.sources = []
}
export function cancelRevoked(m: Meta, a: Agent) {
  for (const t of a.turns) if (t.state === '等待中' && !mayAnswer(m, a, t)) clearResult(t, '已停止')
}
// 只在当前尝试仍挂起时落库。原事务中止时，恢复事务也走同一入口。
export function failAnswer(m: Meta, key: AnswerAttempt) {
  const target = locate(m, key)
  if (!target) return false
  const { a, t } = target
  if (!mayAnswer(m, a, t)) clearResult(t, '已停止')
  else clearResult(t, '失败', t.fault === '模型超时' ? '模型超时' : '检索故障')
  m.seq++
  return true
}
export async function finishAttempt(m: Meta, table: WriteTable, key: AnswerAttempt) {
  const current = locate(m, key)
  if (!current) return false
  const { a, t } = current
  if (t.fault || !mayAnswer(m, a, t)) return failAnswer(m, key)
  // 不将候选或部分结果写入等待中的原轮次。停止或新尝试先到时丢弃旧计算。
  const draft: Pick<Turn, 'candidates' | 'context' | 'sources' | 'conflict'> = {
    candidates: [],
    context: [],
    sources: [],
  }
  try {
    const config = t.debug ?? a.versions[t.version - 1].config
    const text = await answer(m, table, a, t, config, draft)
    const latest = locate(m, key)
    if (!latest) return false
    if (!mayAnswer(m, latest.a, latest.t)) return failAnswer(m, key)
    if (
      draft.sources.some(
        (s: Source) =>
          !usable(m, t.debug ? t.user : a.owner, s.library) ||
          sourceLevel(m, t.user, s) < (s.summary ? 1 : 2),
      )
    ) {
      clearResult(latest.t, '已停止')
      m.seq++
      return true
    }
    Object.assign(latest.t, {
      due: 0,
      answer: text,
      answerId: crypto.randomUUID(),
      state: '已完成',
      fault: '',
      ...draft,
    })
    m.seq++
    return true
  } catch {
    return failAnswer(m, key)
  }
}
export async function finishAnswers(m: Meta, table: WriteTable, now: number) {
  let changed = false
  for (const key of pendingAnswers(m, now))
    changed = (await finishAttempt(m, table, key)) || changed
  return changed
}
