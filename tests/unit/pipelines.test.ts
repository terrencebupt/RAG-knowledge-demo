import { describe, it, expect } from 'vitest'
import { seed } from '../../src/domain/model'
import { kbView } from '../../src/domain/knowledge'
import { beijing } from '../../src/domain/documents'
import { applyFlow } from '../../src/application/pipelines'
import {
  basic,
  bind,
  chain,
  copy,
  current,
  longGraph,
  node,
  seedStudio,
  week,
  project,
  type Graph,
} from '../../src/domain/pipeline'
import { check, choices, insert, removeNode, connectError } from '../../src/domain/graph'
import { simulate, sampleInput, slices, tail, nextTime } from '../../src/domain/flowPreview'
const now = Date.parse('2026-12-15T12:00:00+08:00')
const state = () => ({ ...seed(), studio: seedStudio(now) })
const scope = () => ({
  role: 'a' as const,
  operators: seedStudio().operators,
  libraries: kbView(seed().knowledge, 'a').libraries,
})
const validate = (g: Graph) => check(g, scope(), now)
const preview = (g: Graph, scenario = '正常', score = 7) =>
  simulate(g, scope().libraries, { ...sampleInput(), scenario, score })
const noStore = () => {
  throw Error('不应改动知识库')
}
function ready() {
  const g = longGraph()
  for (const i of [7, 12]) g.nodes[i] = node('pass', g.nodes[i].id)
  g.nodes[6].options.model = '通用文本模型'
  return g
}
describe('DEV09 知识加工', () => {
  it('L01–03 北京时间七日边界和零分母', () => {
    const { jobs } = seedStudio(now)
    expect(week(jobs, now)).toMatchObject({ ok: 1, fail: 1, start: '2026-12-09', rate: '50.0%' })
    expect(week(jobs.slice(2), now).rate).toBe('--')
    expect(week(jobs.slice(1), now).rate).toBe('0.0%')
  })
  it('L06 禁用或撤权拦截发布，恢复后历史不变', async () => {
    const m = state(),
      f = m.studio.flows[0],
      before = copy(f.history)
    f.draft = ready()
    const op = m.studio.operators.find((o) => o.kind === 'parse')!
    const publish = () => applyFlow(m, noStore, 'a', { op: 'publish', id: 'P', revision: 1 })
    op.enabled = false
    await expect(publish()).rejects.toThrow('停用')
    op.enabled = true
    op.users = []
    await expect(publish()).rejects.toThrow('使用权限')
    op.users = ['a']
    await publish()
    expect(f.history.slice(0, 3)).toEqual(before)
    expect(project(m.studio, 'b').flows[0].history).toHaveLength(1)
    await expect(
      applyFlow(m, noStore, 'editor', { op: 'publish', id: 'P', revision: 2 }),
    ).rejects.toThrow('权限')
  })
  it('L12、15 条件互斥、合流取交集、下游不可引用、默认路径执行', () => {
    const g = basic()
    insert(g, g.edges[1], 'branch')
    expect(validate(g)).toEqual([])
    const [start, parse, branch, left, right, split] = g.nodes
    branch.options.mode = '默认'
    const rows = preview(g)
    expect(rows.find((r) => r.id === left.id)?.state).toBe('跳过')
    expect(rows.find((r) => r.id === right.id)?.state).toBe('成功')
    Object.assign(left, node('parse', left.id), { input: bind(start, 'upload.file') })
    split.input = bind(left, 'md')
    expect(validate(g).some((e) => e.id === split.id && e.reason.includes('失效'))).toBe(true)
    expect(choices(g, split, ['MD 文件']).map((c) => c.value.source)).toEqual([parse.id])
    split.input = bind(parse, 'md')
    parse.input = bind(split, 'text')
    expect(validate(g).some((e) => e.field === 'input')).toBe(true)
    expect(connectError(g, { from: split.id, to: parse.id })).toContain('循环')
  })
  it('L13–15 删除只标记直接使用者，改名不漂移，类型不兼容拦截', () => {
    const g = ready()
    expect(validate(g)).toEqual([])
    g.nodes[3].name = '新解析'
    insert(g, g.edges[0], 'pass')
    expect(validate(g)).toEqual([])
    removeNode(g, '4')
    expect(
      validate(g)
        .filter((e) => e.field === 'input')
        .map((e) => e.id),
    ).toEqual(['5', '9'])
    const d = basic()
    d.nodes[3].input = bind(d.nodes[2], 'text')
    expect(validate(d)[0].reason).toContain('引用已失效')
    d.nodes[3].input = bind(d.nodes[2], 'parts')
    d.nodes[3].input.key = 'removed'
    expect(validate(d)[0].reason).toContain('失效')
    expect(preview(basic(), '缺少必填输出')[2].reason).toContain('MD 文件')
  })
  it('L18 过去单次时间拒绝、每日未来时刻去重、停用期不接收', async () => {
    const m = state(),
      f = m.studio.flows[0],
      graph = chain('定时校验', ['timer', 'pass', 'end']),
      first = graph.nodes[0]
    first.at = '2026-12-14T16:00'
    expect(validate(graph)[0].field).toBe('at')
    first.at = '2026-12-15T16:00'
    expect(validate(graph)).toEqual([])
    first.daily = true
    first.at = '08:00'
    expect(nextTime(first, now)).toBe('2026-12-16T08:00')
    current(f)!.graph = graph
    const time = nextTime(first)
    const receive = (time: string) =>
      applyFlow(m, noStore, 'a', { op: 'receive', id: 'P', revision: 1, token: 'x', time })
    await receive(time)
    expect(await receive(time)).toContain('此输入已接收')
    f.enabled = false
    await expect(receive(time)).rejects.toThrow('停用')
    f.enabled = true
    await expect(receive(beijing(Date.now() - 86400000).slice(0, 10) + 'T08:00')).rejects.toThrow(
      '有效',
    )
    expect(m.studio.jobs).toHaveLength(7)
  })
  it('L19–20 清洗与审核三分支', () => {
    const g = ready()
    expect(preview(g)[1].out).toMatchObject({ total: 10, filtered: 3, rate: '70%' })
    expect(preview(g, '零输入')[1].out.rate).toBe('—')
    expect(preview(g, '全部过滤')[1].out.rate).toBe('0%')
    for (const scenario of ['审核阻止', '模型超时']) {
      const rows = preview(g, scenario)
      expect(rows[2].state).toBe('失败')
      expect(rows[11].state).toBe('未执行')
    }
    expect(preview(g)[11].state).toBe('成功')
  })
  it('L21 解析器冲突、格式覆盖与异常类型', () => {
    const g = basic(),
      parse = g.nodes[1]
    parse.parsers.push(copy(parse.parsers[0]))
    expect(validate(g)[0].reason).toContain('重复')
    parse.parsers = []
    expect(validate(g)[0].reason).toContain('缺少解析器')
    expect(preview(basic(), '解析损坏')[1].reason).toContain('损坏')
    expect(preview(basic(), '解析为空')[1].reason).toContain('为空')
  })
  it('L22 末片边界与长度、重叠校验', () => {
    const g = basic()
    const parts = preview(g)[2].out.parts as { text: string }[]
    expect(parts.map((p) => p.text.split(' · ')[0])).toEqual(['1–500', '451–950', '901–1100'])
    expect(parts[2].text.endsWith(tail)).toBe(true)
    for (const [length, overlap] of [
      [500, 500],
      [500, -1],
      [0, 0],
    ]) {
      Object.assign(g.nodes[2].options, { length, overlap })
      expect(validate(g).length).toBeGreaterThan(0)
      expect(() => slices(['a'], length, overlap)).toThrow()
    }
  })
  it('L23、24 校验阈值、模型、输入和建议标题映射', () => {
    const g = ready(),
      verify = g.nodes[5],
      label = g.nodes[6],
      writer = g.nodes[11]
    verify.options.threshold = 7
    expect(preview(g, '正常', 6)[5].state).toBe('失败')
    expect(preview(g, '正常', 7)[5].state).toBe('成功')
    verify.options.scale = 5
    expect(validate(g)[0].field).toBe('threshold')
    verify.options.scale = 10
    label.options.terms = '银行，银行, 业务'
    writer.titleRef = bind(label, 'title')
    const results = preview(g)
    expect(results[6].out.labels).toEqual(['银行', '业务'])
    expect(results[11].out.title).toContain('归档指引')
    expect(results[11].out.labels).toBeUndefined()
    label.input = undefined
    label.options.model = ''
    expect(validate(g).map((e) => e.field)).toEqual(['input', 'model'])
  })
  it('L25–27 目标授权、同名保护、基准版本变化', () => {
    const g = basic(),
      n = g.nodes[3]
    n.target = 'S'
    expect(validate(g)[0].field).toBe('target')
    n.target = 'B'
    expect(validate(g)[0].field).toBe('target')
    n.target = 'A'
    n.titleRef = undefined
    n.title = '住宿标准'
    expect(preview(g)[3].reason).toContain('同名')
    n.title = '调整后标准'
    expect(preview(g)[3].state).toBe('成功')
    n.update = true
    n.document = 'K1'
    n.base = 1
    expect(validate(g)).toEqual([])
    n.base = 2
    expect(validate(g)[0].field).toBe('document')
  })
  it('L28–30 空动作、缺模型、断线与调试隔离', () => {
    const g = longGraph()
    expect(validate(g).map((i) => i.id)).toEqual(['7', '8', '13'])
    const draft = ready(),
      before = copy(draft),
      ctx = scope(),
      libraries = copy(ctx.libraries)
    simulate(draft, ctx.libraries)
    expect(draft).toEqual(before)
    expect(ctx.libraries).toEqual(libraries)
    draft.edges.pop()
    expect(validate(draft).filter((i) => i.field === 'edges')).toHaveLength(2)
  })
  it('L31–33 重复发布幂等，开关独立，已接收运行锁定旧版本', async () => {
    const m = state(),
      f = m.studio.flows[0]
    f.draft = ready()
    await applyFlow(m, noStore, 'a', { op: 'receive', id: 'P', revision: 1, token: 'a' })
    await applyFlow(m, noStore, 'a', { op: 'publish', id: 'P', revision: 1 })
    await applyFlow(m, noStore, 'a', { op: 'publish', id: 'P', revision: 2 })
    expect(f.history).toHaveLength(4)
    f.draft.name = '不同标题'
    expect(current(f)?.graph.name).toBe('资料入库')
    expect(f.enabled).toBe(true)
    expect(m.studio.jobs[0].n).toBe(3)
  })
})
