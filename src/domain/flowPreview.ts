import { beijing, sizeOf, MB, type Part } from './documents'
import { charCount, type LibraryView } from './knowledge'
import { optionTerms, type Binding, type Graph, type Node } from './pipeline'
import { order } from './graph'

export const sampleTitle = '出差样例甲'
export const tail = '本次归档需交行程单和费用凭证。'
export const scenarios = [
  '正常',
  '全部过滤',
  '零输入',
  '审核阻止',
  '模型超时',
  '解析损坏',
  '解析为空',
  '必检失败',
  '缺少必填输出',
  '空间不足',
  '写入中断',
]
export type PreviewInput = {
  scenario: string
  score: number
  title: string
  format: string
  bytes: number
}
export const sampleInput = (): PreviewInput => ({
  scenario: '正常',
  score: 7,
  title: sampleTitle,
  format: 'PDF',
  bytes: 2097152,
})
// 为 12 页样例配套的预编号演示词元，和真实分词、PDF 提取相互独立。
const excerpts = [
  '差旅申请',
  '行程确认',
  '出行日期',
  '交通记录',
  '住宿标准',
  '费用分类',
  '金额核对',
  '变更说明',
  '附件整理',
  '提交复核',
  '进度查询',
  '返程归档',
]
const sampleText = Array.from({ length: 1100 }, (_, i) =>
  i === 1099 ? tail : excerpts[Math.floor((i * 12) / 1100)] + '#' + (i + 1),
)
export function slices(text: string[], length: number, overlap: number) {
  if (
    !Number.isInteger(length) ||
    length <= 0 ||
    !Number.isInteger(overlap) ||
    overlap < 0 ||
    overlap >= length
  )
    throw Error('切片参数无效')
  const chunks: Part[] = []
  for (let i = 0; i < text.length; i += length - overlap) {
    const end = Math.min(i + length, text.length)
    chunks.push({
      page: Math.min(12, Math.floor((i * 12) / text.length) + 1),
      text: i + 1 + '–' + end + ' · ' + (end - i) + ' 单位　' + text.slice(i, end).join(' '),
    })
    if (end === text.length) break
  }
  return chunks
}
export type Output = Record<string, string | number | boolean | string[] | Part[]>
export type Result = {
  id: string
  state: string
  input: string
  out: Output
  ms: number
  reason?: string
}
export function simulate(
  g: Graph,
  libraries: LibraryView[],
  input = sampleInput(),
  accepted = new Set<string>(),
) {
  const { sorted } = order(g),
    active = new Set([g.nodes[0].id])
  const results: Result[] = []
  const read = (ref?: Binding) =>
    ref?.source === 'variables'
      ? g.variables?.find((v) => v.id === ref.key)?.value
      : ref && results.find((r) => r.id === ref.source)?.out[ref.key]
  const { scenario, title, bytes, format, score } = input
  let stopped = false
  for (const n of sorted) {
    const o = n.options,
      up = read(n.input)
    const row: Result = {
      id: n.id,
      input: n.input?.label ?? n.name,
      state: stopped ? '未执行' : !active.has(n.id) ? '跳过' : '成功',
      out: {},
      ms: 0,
    }
    results.push(row)
    if (row.state !== '成功') continue
    row.ms = 8 + results.length * 3
    const fail = (reason: string) => {
      row.reason = reason
      row.state = '失败'
      stopped = true
    }
    if (n.input && (!up || (Array.isArray(up) && !up.length))) {
      fail('上游必填输出为空 · ' + n.input.label)
      continue
    }
    const md = { 'md.title': title + '.md', 'md.path': '样例/' + title + '.md', 'md.size': bytes }
    switch (n.kind) {
      case 'upload':
      case 'event':
      case 'timer':
        row.input = title + ' · ' + format
        row.out = { [n.kind + '.file']: title + '.pdf', title, size: bytes, format }
        break
      case 'clean': {
        const audit = o.mode === '内容审核'
        if (audit && scenario === '审核阻止') {
          fail('内容审核未通过 · 样例第 3 段包含受限内容')
          break
        }
        if (audit && scenario === '模型超时') {
          fail('内容审核模型超时')
          break
        }
        const total = scenario === '零输入' ? 0 : 10
        const filtered =
          scenario === '全部过滤'
            ? total
            : !total || audit
              ? 0
              : Number(o.flags.includes('空白行')) + 2 * Number(o.flags.includes('重复段落'))
        const left = total - filtered
        row.out = {
          ...md,
          md: title + '.md',
          text: left ? '清洗后保留 ' + left + ' 段' : '',
          total,
          filtered,
          rate: total ? (left * 100) / total + '%' : '—',
          export: title + '.md',
          changes: filtered ? ['过滤 ' + filtered + ' 段'] : [],
        }
        if (!left) fail('没有可用内容，已阻止写入')
        break
      }
      case 'parse':
        if (scenario === '解析损坏') fail('文件损坏，无法解析')
        else if (scenario === '解析为空') fail('文件可读取，但解析内容为空')
        else
          row.out = {
            ...md,
            md: scenario === '缺少必填输出' ? '' : title + '.md',
            text: sampleText.join(' '),
            json: title + '.json',
          }
        break
      case 'split': {
        const body = n.input?.type === '文本' ? String(up) : sampleText.join(' ')
        const tokens =
          o.unit === 'Token'
            ? body === sampleText.join(' ')
              ? sampleText
              : body.trim().split(/\s+/)
            : Array.from(new Intl.Segmenter('zh').segment(body), (v) => v.segment)
        const parts = slices(tokens, o.length, o.overlap)
        row.out = { parts, count: parts.length, text: parts.map((p) => p.text).join('\n') }
        break
      }
      case 'verify': {
        const pass =
          scenario !== '必检失败' &&
          score <= o.scale &&
          score >= 1 &&
          (o.threshold === null || score >= o.threshold)
        const reason =
          scenario === '必检失败'
            ? '必检字段缺失'
            : score > o.scale || score < 1
              ? '样例分值超出量表'
              : !pass
                ? '低于阈值 ' + o.threshold
                : '必检通过'
        row.out = { score, accepted: pass, reason, 检查项: o.flags }
        if (o.flags.includes('合规') && scenario === '模型超时') fail('合规模型超时')
        else if (!pass) fail(reason)
        break
      }
      case 'label':
        if (scenario === '模型超时') fail('预标注模型超时')
        else
          row.out = {
            title: o.flags.includes('生成标题') ? title + ' · 归档指引' : '',
            labels: optionTerms(o.terms),
            text: o.flags.includes('规范表述')
              ? '规范表述 · ' + String(up).slice(0, 140)
              : String(up),
            changes: o.fix ? [o.fix] : [],
          }
        break
      case 'branch':
        row.out = { hit: o.mode === '命中' }
        break
      case 'notify':
        row.out = { 预览: '模拟通知，未发送' }
        break
      case 'write': {
        // 重建后续节点的上游输出时，已接收的动作沿用结果，不再进行同名检查。
        if (accepted.has(n.id)) {
          row.out = {
            title: String(n.titleRef ? read(n.titleRef) : n.title),
            count: (up as Part[]).length,
          }
          break
        }
        const l = libraries.find((l) => l.id === n.target)
        const parts = up as Part[],
          name = String(n.titleRef ? (read(n.titleRef) ?? '') : n.title).trim()
        if (!l || !name || !Array.isArray(parts) || !parts.length) {
          fail('目标、标题或切片缺失')
          break
        }
        const collision = l.items.some(
          (i) =>
            i.parent === n.folder &&
            i.state !== '已删除' &&
            i.name === name &&
            (!n.update || i.id !== n.document),
        )
        if (collision) {
          fail('目标目录已有同名资料，请改名或明确选择更新对象')
          break
        }
        if (charCount(name) > 1000) {
          fail('标题最多 1000 字')
          break
        }
        const old = n.update ? l.items.find((i) => i.id === n.document) : undefined
        if (
          scenario === '空间不足' ||
          l.usedMB * MB + bytes - (old ? sizeOf(old) : 0) >
            (l.limitGB ?? (l.personal ? 1 : 10)) * 1024 * MB
        ) {
          fail('目标空间不足')
          break
        }
        if (scenario === '写入中断') {
          fail('写入中断，未提交任何切片')
          break
        }
        row.out = {
          destination: l.name + ' / ' + (l.items.find((i) => i.id === n.folder)?.name ?? '根目录'),
          title: name,
          count: parts.length,
          首片: parts[0].text.split('　')[0],
          末片: parts.at(-1)!.text.split('　')[0] + ' · ' + parts.at(-1)!.text.split(' ').at(-1),
          ...Object.fromEntries(Object.entries(n.metadata).map(([k, v]) => ['元数据 · ' + k, v])),
        }
        break
      }
    }
    if (!stopped)
      for (const e of g.edges.filter((e) => e.from === n.id && (!e.path || e.path === o.mode)))
        active.add(e.to)
  }
  return results
}
export function nextTime(n: Node, now = Date.now()) {
  if (!n.at) return ''
  if (!n.daily) return n.at
  const today = beijing(now).slice(0, 10) + 'T' + n.at
  return today > beijing(now) ? today : beijing(now + 86400000).slice(0, 10) + 'T' + n.at
}
export function eventError(data: unknown) {
  if (!data || typeof data !== 'object' || !('id' in data) || !('file' in data))
    return '缺少必填字段 id 或 file'
  if (typeof data.id !== 'string' || typeof data.file !== 'string') return 'id 和 file 必须是文本'
  if (!data.id.trim() || data.file !== 'X') return '请提供事件标识和本地文件 X'
  return ''
}
