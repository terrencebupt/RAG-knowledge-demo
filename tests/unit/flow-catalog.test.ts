import { describe, it, expect } from 'vitest'
import { seed } from '../../src/domain/model'
import { kbView } from '../../src/domain/knowledge'
import {
  basic,
  bind,
  chain,
  seedStudio,
  node,
  outputs,
  actions,
  longGraph,
  type Graph,
} from '../../src/domain/pipeline'
import { check, insert, removeNode } from '../../src/domain/graph'
import {
  simulate,
  sampleInput,
  chunkText,
  nextTime,
  matchesTime,
} from '../../src/domain/flowPreview'
import { categories, extras, sensitive, strategies } from '../../src/domain/flowCatalog'
import { runTool } from '../../src/domain/flowTools'
import { applyFlow } from '../../src/application/pipelines'
const scope = () => ({
  role: 'a' as const,
  operators: seedStudio().operators,
  libraries: kbView(seed().knowledge, 'a').libraries,
})
const issues = (g: Graph) => check(g, scope()).map((i) => i.field)
const preview = (g: Graph) => simulate(g, scope().libraries)
const noStore = () => {
  throw Error('不应写入文档')
}
describe('FLOW-R1 加工流程', () => {
  it('目录保留跨分类入口，新增动作都有输出实现和算子', () => {
    const keys = Object.values(categories).flatMap((groups) => Object.values(groups).flat())
    expect(keys).toHaveLength(39)
    expect(new Set(keys).size).toBe(37)
    expect(extras).toHaveLength(30)
    const ops = scope().operators
    for (const k of extras) {
      expect(keys).toContain(k)
      expect(actions).toContain(k)
      expect(ops.filter((op) => op.kind === k)).toHaveLength(1)
      const n = node(k)
      n.options.setting = '标题'
      const out = runTool(n, '文本样例', undefined, [], '甲.pdf', '正文', [], new Map())
      expect(Object.keys(out), k).toEqual(expect.arrayContaining(Object.keys(outputs(n))))
    }
  })
  it('分隔符、语义分组、重叠、位置和极端参数', () => {
    const n = node('split'),
      o = n.options
    Object.assign(o, { mode: '分隔符切片', separator: '\\n', keepPosition: false })
    expect(chunkText(n, '甲\n乙\n丙').map((p) => p.text)).toEqual(['甲', '乙', '丙'])
    Object.assign(o, { mode: '语义切片', similarity: 0.8 })
    expect(chunkText(n, '甲。甲。乙。')).toHaveLength(2)
    o.similarity = 0
    expect(chunkText(n, '甲。甲。乙。')).toHaveLength(1)
    Object.assign(o, { mode: '固定长度', length: 4000, overlap: 3999, unit: '字符' })
    expect(() => chunkText(n, '甲'.repeat(8000))).toThrow('容量')
  })
  it('格式兜底及文件大小参与检查和调试', () => {
    const g = basic(),
      [upload, parse] = g.nodes
    upload.formats = ['图片']
    expect(issues(g)).toContain('parsers')
    parse.options.fallback = 'MinerU'
    expect(issues(g)).not.toContain('parsers')
    expect(simulate(g, [], { ...sampleInput(), format: '图片' })[1].out.解析引擎).toBe('MinerU')
    upload.options.maxMB = 1
    expect(preview(g)[0].reason).toContain('上传大小')
  })
  it('清洗审核策略、六项评分维度和分类修正', () => {
    const g = longGraph(),
      audit = g.nodes[2],
      verify = g.nodes[5],
      label = g.nodes[6]
    expect(sensitive).toHaveLength(13)
    Object.assign(audit.options, { sensitive: ['手机号码'], strategy: strategies[3] })
    Object.assign(verify.options, { dimensions: { clarity: '标题完整' } })
    Object.assign(label.options, {
      model: '通用文本模型',
      temperature: 1.6,
      manualTitle: '差旅申请表',
      terms: '差旅,报销',
      fix: '差旅申请 | 申请单 | 规范表述',
      customFix: true,
    })
    const rows = preview(g)
    expect(rows[2].out.changes).toEqual(['手机号码 · ' + strategies[3]])
    expect(rows[5].out.评分维度).toHaveLength(6)
    expect(String(rows[5].out.评分维度)).toContain('标题完整')
    expect(rows[6].out.title).toBe('差旅申请表')
    expect(rows[6].out.text).toContain('申请单')
    Object.assign(label.options, { fix: '错误格式', temperature: 2.1, length: 51 })
    expect(issues(g)).toEqual(expect.arrayContaining(['fix', 'temperature', 'length']))
  })
  it('条件按上游文本判断，删除引用后阻止发布', () => {
    const g = chain('分支验证', ['upload', 'readFile', 'end'])
    const [upload, read] = g.nodes
    read.input = bind(upload, 'upload.file')
    insert(g, g.edges[1], 'branch')
    const branch = g.nodes[2]
    branch.parameter = bind(read, 'text')
    expect(issues(g)).toContain('setting')
    branch.options.setting = '差旅'
    expect(preview(g)[2].out.hit).toBe(true)
    removeNode(g, read.id)
    expect(issues(g)).toContain('setting')
  })
  it('并行两路汇聚，文件路由只执行匹配路径', () => {
    const g = chain('路由验证', ['upload', 'join', 'end'])
    insert(g, g.edges[0], 'parallel')
    expect(issues(g)).toEqual([])
    expect(preview(g)[4].out.count).toBe(2)
    const r = g.nodes[1]
    r.kind = 'route'
    r.input = bind(g.nodes[0], 'upload.file')
    r.options.method = 'Word'
    expect(preview(g).map((p) => p.state)).toEqual(['成功', '成功', '跳过', '成功', '成功', '成功'])
    expect(preview(g)[4].out.count).toBe(1)
  })
  it('流程变量只在本次模拟中生效，禁用新算子阻止执行', () => {
    const g = chain('更新变量', ['upload', 'updateVar', 'convert', 'end'])
    g.variables = [{ id: 'v', name: '合同', value: 'before' }]
    const [, update, convert] = g.nodes
    Object.assign(update.options, { destination: 'v', setting: 'after' })
    convert.input = { key: 'v', label: '合同', source: 'variables', type: '文本' }
    convert.options.method = '英文转大写'
    expect(preview(g)[2].out.text).toBe('AFTER')
    expect(g.variables[0].value).toBe('before')
    const s = scope()
    s.operators.find((op) => op.kind === 'convert')!.enabled = false
    expect(check(g, s).some((i) => i.reason.includes('停用'))).toBe(true)
  })
  it('每月跨短月及每周的北京时间匹配', () => {
    const t = node('timer')
    t.daily = true
    t.at = '08:00'
    Object.assign(t.options, { period: '每月', day: 31 })
    expect(nextTime(t, Date.parse('2026-04-02T12:00:00+08:00'))).toBe('2026-05-31T08:00')
    Object.assign(t.options, { period: '每周', day: 1 })
    expect(matchesTime(t, '2026-12-14T08:00')).toBe(true)
    expect(matchesTime(t, '2026-12-15T08:00')).toBe(false)
  })
  it('分组管理校验权限、重名、并发冲突和历史保护', async () => {
    const m = { ...seed(), studio: seedStudio() }
    const group = { op: 'group' as const, name: '内审' }
    await expect(applyFlow(m, noStore, 'editor', group)).rejects.toThrow('权限')
    await applyFlow(m, noStore, 'a', group)
    await expect(applyFlow(m, noStore, 'a', group)).rejects.toThrow('重复')
    await expect(
      applyFlow(m, noStore, 'a', { op: 'delete', id: 'P', revision: 1 }),
    ).rejects.toThrow('保留')
    await applyFlow(m, noStore, 'a', { op: 'organize', id: 'Q', revision: 1, group: '内审' })
    await expect(
      applyFlow(m, noStore, 'a', { op: 'delete', id: 'Q', revision: 1 }),
    ).rejects.toThrow('冲突')
    expect(m.studio.flows.find((f) => f.id === 'Q')?.group).toBe('内审')
  })
})
