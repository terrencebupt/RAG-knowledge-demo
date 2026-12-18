import type { WorkRecord } from './agentTasks'
import type { Source } from './agents'
import type { Role } from './model'
export function writingTemplate() {
  return {
    title: '出差归档提醒',
    purpose: '内部通知',
    audience: '各位同事',
    tone: '正式',
    length: '标准',
    sections: ['归档准备', '提交要求'],
    allowEmpty: false,
    cite: true,
  }
}
export type WritingConfig = ReturnType<typeof writingTemplate>
export function writingError(c?: WritingConfig) {
  if (!c?.title.trim()) return '请填写模板标题'
  if (!c.purpose.trim() || !c.audience.trim()) return '请填写用途及目标读者'
  if (!c.sections.length || c.sections.some((s) => !s.trim()))
    return '请填写至少一个有效章节，不能有空章节'
  if (c.allowEmpty && c.cite) return '允许无资料写作时请取消强制引用'
  return ''
}
export type Outline = {
  title: string
  points: string
  template: string
  sections: string[]
  sourceKey: string
}
export type Paragraph = {
  id: string
  heading: string
  text: string
  reference: boolean
  pending: boolean
}
export type Edition = {
  n: number
  at: number
  by: Role
  reason: string
  final: boolean
  parts: Paragraph[]
}
export type Rewrite = { target: string; mode: '压缩' | '调整语气'; timeout: boolean }
export type Candidate = Rewrite & {
  attempt: number
  base: number
  before: Paragraph[]
  after: Paragraph[]
  state: '生成中' | '待采纳' | '已超时' | '已失效'
}
export type Article = WorkRecord & {
  config: WritingConfig
  outline: Outline
  editions: Edition[]
  candidate?: Candidate
  due: number
  attempt: number
}
export function outlineError(c: WritingConfig, o: Outline) {
  return (
    writingError(c) ||
    (!o.title.trim()
      ? '请输入写作主题'
      : !o.sections.length || o.sections.some((s) => !s.trim())
        ? '请补齐大纲章节'
        : !o.sourceKey && !c.allowEmpty
          ? '请先选择授权素材'
          : !['默认', '简报'].includes(o.template)
            ? '请选择模板'
            : '')
  )
}
export function compose(c: WritingConfig, o: Outline, source?: Source): Paragraph[] {
  const rule = source?.quote.match(
    /归档(?:需要|需|只需|只要求|仅需)(?:提交|交)?(行程单(?:和费用凭证)?)/,
  )?.[1]
  const short = c.length === '精简' || o.template === '简报'
  return o.sections.map((heading, i) => {
    const lead = o.sections.length > 1 && i === 0
    const evidence = !lead && i === o.sections.length - 1 && !!source
    let text = lead
      ? c.audience +
        '，' +
        (c.tone === '亲切' ? '请记得' : '请') +
        (rule ? '准备本次出差的归档材料。' : '关注「' + o.title + '」的相关安排。')
      : heading + '内容待补，请核实后填写。'
    if (evidence && source)
      text = rule
        ? short
          ? '请一并提交' + rule + '。'
          : '请在办理归档时一并提交本次出差的' + rule.replace('和', '以及对应的') + '。'
        : '参考资料记载：“' + source.quote + '”'
    if (i === 0 && o.points.trim())
      text +=
        '\n' +
        (/金额|元|费用标准|上限|预算|限额/.test(o.points)
          ? '金额待补，需核实。'
          : '补充要点待核实。')
    return { id: crypto.randomUUID(), heading, text, reference: evidence, pending: false }
  })
}
export function appendEdition(
  w: Article,
  parts: Paragraph[],
  reason: string,
  now: number,
  final = false,
) {
  if (!parts.length || parts.some((p) => !p.text.trim())) throw Error('段落正文不能为空')
  if (final && parts.some((p) => p.pending)) throw Error('请先核对引用')
  w.editions.push({
    n: w.editions.length + 1,
    at: now,
    by: w.user,
    reason,
    final,
    parts: structuredClone(parts),
  })
  w.revision = w.editions.length
  w.updated = now
  w.due = 0
  delete w.candidate
}
function rewrite(text: string, mode: Rewrite['mode']) {
  if (mode === '调整语气')
    return text.startsWith('烦请') ? text.replace(/^烦请/, '请') : '烦请' + text.replace(/^请/, '')
  const lean = text
    .replace(/在办理归档时|本次出差的|对应的|请记得|请注意，|特别提醒，/g, '')
    .replace(/以及/g, '和')
    .replace(/\s+/g, ' ')
    .trim()
  return lean || text
}
export function candidateValid(w: Article, c: Candidate) {
  const latest = w.editions.at(-1)!
  return (
    !latest.final &&
    c.base === latest.n &&
    c.attempt === w.attempt &&
    JSON.stringify(c.before) === JSON.stringify(latest.parts)
  )
}
export function finishWriting(w: Article, failed = false) {
  const c = w.candidate
  w.due = 0
  if (!c) return
  if (!candidateValid(w, c)) {
    c.state = '已失效'
    return
  }
  if (failed || c.timeout) {
    c.state = '已超时'
    return
  }
  c.after = c.before.map((p) => {
    if (c.target && p.id !== c.target) return { ...p }
    const text = rewrite(p.text, c.mode)
    return { ...p, text, pending: p.pending || (p.reference && text !== p.text) }
  })
  c.state = '待采纳'
}
