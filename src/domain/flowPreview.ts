import { sensitive, strategies, dimensions, usesModel } from './flowCatalog'
import { runTool, values } from './flowTools'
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
export function chunkText(n: Node, body: string) {
  const o = n.options
  if (!body.trim()) return []
  const separator = (o.separator ?? '\\n').replaceAll('\\n', '\n').replaceAll('\\t', '\t')
  const threshold = o.similarity ?? 0.7
  // 预编号样本按章节分界；普通文本按句子相邻字集合的交并比估计相关性。
  let groups = [body]
  if (o.mode === '分隔符切片' && separator) groups = body.split(separator)
  if (o.mode === '语义切片') {
    const segments =
      body === sampleText.join(' ')
        ? excerpts.map((_, i) =>
            sampleText.filter((t, j) => Math.floor((j * 12) / 1100) === i).join(' '),
          )
        : body.split(/(?<=[。！？.!?\n])/u)
    groups = []
    let previous = new Set<string>()
    for (const seg of segments.filter((t) => t.trim())) {
      const current = new Set(seg.trim().replace(/[\d\s#]/g, ''))
      const common = [...current].filter((c) => previous.has(c)).length
      if (
        groups.length &&
        common / Math.max(1, new Set([...previous, ...current]).size) >= threshold
      )
        groups[groups.length - 1] += ' ' + seg
      else groups.push(seg)
      previous = current
    }
  }
  let remaining = 2000000
  return groups
    .filter((t) => t.trim())
    .flatMap((piece, index) => {
      const tokens =
        o.unit === '字符'
          ? Array.from(new Intl.Segmenter('zh').segment(piece), (v) => v.segment)
          : o.unit === '单词'
            ? Array.from(
                new Intl.Segmenter('zh', { granularity: 'word' }).segment(piece),
                (v) => v.segment,
              ).filter((t) => t.trim())
            : piece.trim().split(/\s+/)
      const windows = 1 + Math.ceil(Math.max(0, tokens.length - o.length) / (o.length - o.overlap))
      remaining -=
        piece.length + (windows - 1) * o.overlap * Math.max(1, piece.length / tokens.length)
      if (remaining < 0) throw Error('切片内容超出演示容量，请减少重叠或缩短输入')
      return slices(tokens, o.length, o.overlap).map((part) => ({
        page:
          groups.length > 1
            ? Math.min(12, Math.floor((index * 12) / groups.length) + 1)
            : part.page,
        text:
          o.keepPosition === false
            ? part.text.split('　').slice(1).join('　')
            : (groups.length > 1 ? '段 ' + (index + 1) + ' · ' : '') + part.text,
      }))
    })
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
  const vars = new Map(g.variables?.map((v) => [v.id, v.value]))
  const read = (ref?: Binding) =>
    ref?.source === 'system'
      ? beijing().slice(0, 10)
      : ref?.source === 'variables'
        ? vars.get(ref.key)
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
    const file = typeof up === 'string' && n.input?.type !== '文本' ? up : title + '.pdf'
    const sourceText = results.find((r) => r.id === n.input?.source)?.out.text
    const body =
      n.input?.type === '文本'
        ? String(up)
        : n.input?.type === '文件列表'
          ? values(up).join('\n')
          : typeof sourceText === 'string'
            ? sourceText
            : sampleText.join(' ')
    const md = { 'md.title': title + '.md', 'md.path': '样例/' + title + '.md', 'md.size': bytes }
    switch (n.kind) {
      case 'upload':
      case 'event':
      case 'timer':
        if (n.kind === 'upload' && bytes > (o.maxMB ?? 1024) * MB) {
          fail('文件超过上传大小限制')
          break
        }
        row.input = title + ' · ' + format
        row.out = {
          [n.kind + '.file']: title + '.' + format.toLowerCase(),
          title,
          size: bytes,
          format,
          path: '样例/' + title + '.' + format.toLowerCase(),
        }
        break
      case 'clean': {
        const audit = o.mode === '内容审核'
        if (audit && scenario === '审核阻止') {
          fail('内容审核未通过 · 样例第 3 段包含受限内容')
          break
        }
        if (
          (audit || o.language || o.flags.some((v) => ['语义去重', '去除乱码字符'].includes(v))) &&
          scenario === '模型超时'
        ) {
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
        if (audit) {
          const types = o.sensitive ?? sensitive,
            strategy = o.strategy ?? strategies[0]
          const matches = types.filter((t) => ['手机号码', '电子邮箱'].includes(t))
          row.out.审核类型 = types
          row.out.处理策略 = strategy
          row.out.changes = matches.map((t) => t + ' · ' + strategy)
          if (o.auditAI) row.out.changes.push('实体识别 · 虚构姓名')
          if (o.keywords) row.out.changes.push('词库审核 · 已核对样例')
          row.out.text = String(row.out.text) + ' · ' + row.out.changes.join('，')
        } else {
          const demo = [
            '繁體資料 AIS',
            '第 1 页',
            '内部样本水印',
            '',
            '差旅申请',
            '差旅申请',
            '差旅申请',
            '……',
            '�',
            '申请出差',
          ]
          const filters = new Set(o.flags)
          const content = demo
            .filter(
              (t, i) =>
                !(
                  (filters.has('空白行') && !t) ||
                  (filters.has('重复段落') && demo[i - 1] === t) ||
                  (filters.has('去除页眉页脚') && i === 1) ||
                  (filters.has('去除水印') && i === 2) ||
                  (filters.has('去除纯标点符号') && i === 7) ||
                  (filters.has('去除乱码字符') && i === 8) ||
                  (filters.has('语义去重') && i === 9)
                ),
            )
            .join('\n')
          const cleaned = filters.has('繁体转简体')
            ? content.replace('繁體資料', '繁体资料')
            : content
          if (total && scenario !== '全部过滤') {
            const count = cleaned.split('\n').length
            row.out.filtered = total - count
            row.out.rate = count * 10 + '%'
            row.out.text = filters.has('英文转小写') ? cleaned.toLowerCase() : cleaned
            row.out.changes = o.flags.map((t) => '已执行 · ' + t)
          }
        }
        if (o.language) row.out.语言质量 = '已检查错别字、语病与标点 · 本地样例'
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
            解析引擎:
              n.parsers.find((p) => p.format === (n.input?.type === 'MD 文件' ? 'MD' : format))
                ?.engine ||
              o.fallback ||
              '未配置',
          }
        break
      case 'split': {
        let parts: Part[]
        try {
          parts = chunkText(n, body)
        } catch (error) {
          fail(error instanceof Error ? error.message : '切片失败')
          break
        }
        if (!parts.length) {
          fail('没有可用切片')
          break
        }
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
        row.out = {
          score,
          accepted: pass,
          blocked: !pass,
          reason,
          检查项: o.flags,
          model: o.model,
          json: title + '-违规详情.json',
          md: title + '-校验报告.md',
          routeFile: title + '-退回路由.json',
          字段清单: String(read(n.checkRef) ?? o.checklist ?? o.flags.join('，')),
          引用规则: String(read(n.ruleRef) ?? o.ruleText ?? ''),
          合规规则集: o.flags.includes('合规')
            ? (o.compliance ?? ['个人信息保护法（PIPL）', '数据安全法'])
            : [],
          评分维度: Object.keys(dimensions).map(
            (k) => k + ' · 等权 · ' + (o.dimensions?.[k] || '样例评分 ' + score),
          ),
        }
        if (o.flags.includes('合规') && scenario === '模型超时') fail('合规模型超时')
        else if (!pass) fail(reason)
        break
      }
      case 'label': {
        if (scenario === '模型超时') {
          fail('预标注模型超时')
          break
        }
        const terms = optionTerms(o.customTerms === false ? '' : o.terms)
        const labels = terms.length ? terms : ['差旅', '归档']
        const changes = o.customFix === false ? [] : o.fix.split('\n').filter(Boolean)
        let normalized = body
        for (const line of changes) {
          const [before, after] = line.split('|').map((s) => s.trim())
          if (before && after) normalized = normalized.replaceAll(before, () => after)
        }
        const category = terms.find((t) => body.includes(t)) || terms[0] || '其他'
        const amount = Array.isArray(up) ? up.length : Math.ceil(body.length / 500)
        const summary =
          (o.flags.includes('规范表述') ? '规范摘要 · ' : '') + normalized.slice(0, 100)
        row.out = {
          title: o.flags.includes('生成标题') ? o.manualTitle?.trim() || title + ' · 归档指引' : '',
          labels,
          text: (o.flags.includes('全文规范化') ? '规范全文 · ' : '') + normalized,
          changes,
          category,
          summary,
          confidence: 0.91,
          标注方式:
            o.useLimit !== false && amount > (o.length === 500 ? 7 : o.length)
              ? '分片标注后二次精炼'
              : '全文摘要',
          json: title + '-标注.json',
          md: title + '-标注报告.md',
          annotation: JSON.stringify({ category, labels, summary }),
          模型: o.model,
          温度: o.temperature,
        }
        break
      }
      case 'branch':
        row.out = {
          hit: n.parameter
            ? String(read(n.parameter)).includes(o.setting ?? '')
            : o.mode === '命中',
        }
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
          libraryId: l.id,
          nodeId: n.id,
          nodeType: '文档',
          creator: '本地样例',
          editor: '本地样例',
          created: beijing(),
          edited: beijing(),
          destination: l.name + ' / ' + (l.items.find((i) => i.id === n.folder)?.name ?? '根目录'),
          title: name,
          count: parts.length,
          首片: parts[0].text.split('　')[0],
          末片: parts.at(-1)!.text.split('　')[0] + ' · ' + parts.at(-1)!.text.split(' ').at(-1),
          ...Object.fromEntries(Object.entries(n.metadata).map(([k, v]) => ['元数据 · ' + k, v])),
        }
        break
      }
      default: {
        if (usesModel(n.kind) && scenario === '模型超时') {
          fail('样例模型超时')
          break
        }
        const parents = results.filter((r) => g.edges.some((e) => e.to === n.id && e.from === r.id))
        row.out = runTool(n, up, read(n.parameter), libraries, file, body, parents, vars)
        break
      }
    }
    const path = row.out.hit ? '命中' : '默认'
    if (!stopped)
      for (const e of g.edges.filter(
        (e) => e.from === n.id && (!e.path || n.kind === 'parallel' || e.path === path),
      ))
        active.add(e.to)
  }
  return results
}
export function nextTime(n: Node, now = Date.now()) {
  if (!n.at) return ''
  if (!n.daily) return n.at
  for (let offset = 0; offset <= 62; offset++) {
    const t = beijing(now + offset * 86400000).slice(0, 10) + 'T' + n.at
    if (t > beijing(now) && matchesTime(n, t)) return t
  }
  return ''
}
export function matchesTime(n: Node, t: string) {
  if (!n.daily) return n.at === t
  const d = new Date(t.slice(0, 10) + 'T00:00:00Z')
  if (
    !Number.isFinite(d.getTime()) ||
    d.toISOString().slice(0, 10) !== t.slice(0, 10) ||
    n.at !== t.slice(11)
  )
    return false
  const day = n.options.day ?? 1
  switch (n.options.period) {
    case '每周':
      return (d.getUTCDay() || 7) === day
    case '每月':
      return d.getUTCDate() === day
    case '法定工作日':
      return d.getUTCDay() > 0 && d.getUTCDay() < 6
    default:
      return true
  }
}
export function eventError(data: unknown) {
  if (!data || typeof data !== 'object' || !('id' in data) || !('file' in data))
    return '缺少必填字段 id 或 file'
  if (typeof data.id !== 'string' || typeof data.file !== 'string') return 'id 和 file 必须是文本'
  if (!data.id.trim() || data.file !== 'X') return '请提供事件标识和本地文件 X'
  return ''
}
