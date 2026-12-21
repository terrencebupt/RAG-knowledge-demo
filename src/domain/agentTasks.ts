import type { Source, Turn } from './agents'
import type { Role } from './model'
import { materials } from './agentContext'

export const actions = ['读取样例', '提取要点', '核对材料', '汇总'] as const
export type Step = {
  id: string
  action: (typeof actions)[number]
  input: '制度' | '清单' | '全部'
  dependency: string
  output: string
}
export function taskTemplate() {
  const steps: Step[] = actions.map((action, i) => ({
    id: String(i + 1),
    action,
    input: i === 0 ? '制度' : i === 1 ? '清单' : '全部',
    dependency: i > 1 ? String(i) : '',
    output: ['制度要求', '提交明细', '逐项核对', '归档清单'][i],
  }))
  return { target: '整理出差归档检查清单', requireList: true, rule: '', format: '检查表', steps }
}
export type TaskConfig = ReturnType<typeof taskTemplate>
export function taskError(c?: TaskConfig) {
  if (!c?.target.trim()) return '请填写任务目标模板'
  if (!c.format.trim()) return '请选择结果格式'
  if (!c.steps.length) return '请至少添加一个步骤'
  const seen = new Set<string>()
  for (const [i, s] of c.steps.entries()) {
    const label = '第 ' + (i + 1) + ' 步 · '
    if (
      !s.id ||
      seen.has(s.id) ||
      !actions.includes(s.action) ||
      !['制度', '清单', '全部'].includes(s.input)
    )
      return label + '请检查动作与输入'
    if (!s.output.trim()) return label + '请填写输出'
    if (s.dependency && !seen.has(s.dependency)) return label + '依赖不存在或位于本步之后'
    seen.add(s.id)
  }
  if (!c.steps.some((s) => s.action === '核对材料')) return '请配置核对材料步骤'
  return ''
}
export type WorkChannel = Turn['channel']
export type WorkRecord = {
  id: string
  user: Role
  channel: WorkChannel
  session: number
  version: number
  revision: number
  created: number
  updated: number
  source?: Source
}
export type TaskInput = {
  goal: string
  sourceKey: string
  list: string
  request: string
  format: string
}
type Progress = Step & {
  state: '未执行' | '执行中' | '已完成' | '失败'
  started: number
  elapsed: number
  detail: string
  attempt: number
}
export type Check = { name: string; proof: string; status: string }
type TaskResult = {
  at: number
  input: number
  format: string
  checks: Check[]
  source: Source
  request: string
}
export type Task = WorkRecord & {
  config: TaskConfig
  inputs: TaskInput[]
  steps: Progress[]
  results: TaskResult[]
  attempt: number
  due: number
  fault: boolean
  state: '待补充' | '待执行' | '执行中' | '失败' | '已取消' | '已完成'
}
export function missing(c: TaskConfig, x: TaskInput) {
  return [
    !x.sourceKey ? '制度资料 X' : '',
    c.requireList && !x.list.trim() ? '提交材料清单 M' : '',
  ].filter(Boolean)
}
export function checks(source: Source, list: string): Check[] {
  // 同一分句的否定或假设可能修饰多个并列材料，不能拆开后把后项当作已提交。
  const entries: { text: string; uncertain: boolean }[] = []
  for (const clause of list.split(/[，,；;。\n]/)) {
    const group = clause.replace(/\s/g, '')
    if (!group) continue
    const uncertain = /未|没|撤|作废|假如|假设|如果|是否|[?？]|待补|不含|缺少/.test(group)
    // 独立的撤回说明不占清单序号。未指名时不能把前列材料继续当作已确认。
    if (
      entries.length &&
      !materials.some((name) => group.includes(name)) &&
      /撤回|撤销|作废|未交|未提交|没交|没提交|待核实/.test(group)
    ) {
      const index = group.includes('前者') ? 0 : group.includes('后者') ? 1 : -1
      if (entries.length === 2 && index >= 0) entries[index].uncertain = true
      else for (const entry of entries) entry.uncertain = true
      continue
    }
    for (const text of group.split(/、|以及|和|及/)) {
      if (text) entries.push({ text, uncertain })
    }
  }
  const required = source.quote.includes('费用凭证') ? materials : materials.slice(0, 1)
  return required.map((name) => {
    const hits = entries.flatMap((v, i) => (v.text.includes(name) ? [i] : []))
    const unsure = hits.some(
      (i) =>
        entries[i].uncertain ||
        entries[i].text.replace(/^(?:我|本人)?(?:已经|已)?(?:补交|提交|上交|交)了?/, '') !== name,
    )
    return {
      name,
      proof: hits.length
        ? '清单 M 第 ' + (hits[0] + 1) + ' 项'
        : entries.length
          ? '清单 M 未列出'
          : '未提供清单',
      status: unsure ? '表述不明确，需核实' : hits.length ? '已提供' : '待补，需提交人确认',
    }
  })
}
export function planTask(t: Task, input: TaskInput, now: number, fault: boolean) {
  const old = t.inputs.at(-1)
  if (old && old.sourceKey !== input.sourceKey && old.sourceKey)
    throw Error('更换制度请新建任务，保留原有证据')
  if (old && JSON.stringify(old) === JSON.stringify(input))
    throw Error('输入没有变化，请使用原样重试')
  t.inputs.push(structuredClone(input))
  t.attempt++
  t.fault = fault
  const changed = new Set<string>()
  t.steps = t.config.steps.map((s, i) => {
    const done = t.steps[i]
    const usesList = s.input !== '制度' || ['核对材料', '汇总'].includes(s.action)
    const recompute =
      !old ||
      old.sourceKey !== input.sourceKey ||
      old.goal !== input.goal ||
      (usesList && old.list !== input.list) ||
      ((old.format !== input.format || old.request !== input.request) && s.action === '汇总') ||
      changed.has(s.dependency)
    if (!recompute && done?.state === '已完成') return done
    changed.add(s.id)
    return { ...s, state: '未执行', started: 0, elapsed: 0, detail: '', attempt: 0 }
  })
  t.state = missing(t.config, input).length ? '待补充' : '待执行'
  t.due = t.state === '待执行' ? now + 450 : 0
}
export function result(t: Task, now: number, format: string) {
  const input = t.inputs.at(-1)!
  if (!t.source) throw Error('缺少依据')
  t.results.push({
    at: now,
    input: t.inputs.length,
    format,
    checks: checks(t.source, input.list),
    source: t.source,
    request: input.request,
  })
}
export function advanceTask(t: Task, now: number, fail = false) {
  const input = t.inputs.at(-1)!
  const step = t.steps.find((s) => s.state !== '已完成')
  const source = t.source
  if (!source) throw Error('制度已失效')
  if (step) {
    const index = t.steps.indexOf(step)
    if (!fail && step.state !== '执行中') {
      t.state = '执行中'
      step.state = '执行中'
      step.attempt = t.attempt
      step.started = now
      t.due = now + 750
      return
    }
    step.elapsed = step.started ? now - step.started : 0
    if (fail || (t.fault && index === 1)) {
      step.state = '失败'
      step.detail = fail ? '本地处理未完成，请重试' : '模拟第二步处理失败，请核对输入后重试'
      t.state = '失败'
      t.due = 0
      return
    }
    const rows = checks(source, input.list)
    const prev = t.steps.find((x) => x.id === step.dependency)
    const lines = [
      step.input !== '清单' ? source.quote : '',
      step.input !== '制度' ? input.list || '未提供清单' : '',
    ].filter(Boolean)
    if (step.dependency && prev?.state !== '已完成') throw Error('依赖未完成')
    const detail = {
      读取样例: lines.join(' · '),
      提取要点: lines
        .map((v) => materials.filter((x) => v.includes(x)).join('、') || '待核实')
        .join(' · '),
      核对材料: rows.map((x) => x.name + ' · ' + x.status).join('，'),
      汇总:
        input.format +
        ' · 已提供 ' +
        rows.filter((x) => x.status === '已提供').length +
        ' / ' +
        rows.length +
        ' 项',
    }
    step.detail = (prev ? '依据' + prev.output + ' · ' : '') + detail[step.action]
    step.state = '已完成'
    if (t.steps.some((x) => x.state !== '已完成')) {
      t.due = now + 20
      return
    }
  }
  result(t, now, input.format)
  t.state = '已完成'
  t.due = 0
}
