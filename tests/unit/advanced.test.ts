import { describe, it, expect } from 'vitest'
import { strFromU8, unzipSync } from 'fflate'
import { workbook } from '../../src/infra/workbook'
import {
  initialize,
  rowError,
  queryModels,
  splitText,
  advanceMap,
  abnormal,
} from '../../src/domain/advanced'
import { initialConfig, kbView, kbHits, knowledgeSeed } from '../../src/domain/knowledge'
import { applyAdvanced } from '../../src/application/advanced'
import { seed } from '../../src/domain/model'

describe('知识库高级功能', () => {
  it('结构表初始化与工作稿隔离，撤权即清除结果', () => {
    const k = knowledgeSeed()
    initialize(k)
    initialize(k)
    const lib = k.libraries.find((l) => l.id === 'S')!
    expect(lib.items).toHaveLength(1)
    const item = lib.items[0]
    lib.grants.b = 2
    item.table!.rows[0][0] = '草稿编号'
    expect(kbView(k, 'b').libraries.find((l) => l.id === 'S')!.items[0].table?.rows[0][0]).toBe(
      'YY-001',
    )
    expect(kbHits(k, 'a').find((hit) => hit.id === 'T1')!.text).not.toContain('草稿编号')
    lib.grants.b = 0
    expect(kbHits(k, 'b').some((hit) => hit.id === 'T1')).toBe(false)
  })
  it('日期与数字按列定义校验', () => {
    const k = knowledgeSeed()
    initialize(k)
    const fields = k.libraries.find((l) => l.id === 'S')!.items[0].table!.fields
    expect(rowError(fields, ['a', '0', '2024-02-29'])).toBe('')
    expect(rowError(fields, ['a', '3', '2026-02-29'])).toContain('有效日期')
    expect(rowError(fields, ['a', '0x60', ''])).toContain('数字')
    expect(rowError(fields, [' ', '45', ''])).toContain('必填')
  })
  it('仅可匹配当前源的开放字段', () => {
    const db = {
      source: '财务样例库',
      active: true,
      models: [{ source: '财务样例库', name: '费用', table: '费用明细', columns: ['部门'] }],
    }
    expect(queryModels(db, '650')).toEqual([])
    expect(queryModels(db, '财务')[0].text).toBe('部门 财务部')
    expect(queryModels({ ...db, active: false }, '财务')).toEqual([])
    expect(queryModels({ ...db, source: '业务样例库' }, '财务')).toEqual([])
  })
  it('按显式换行或指定字符切分', () => {
    const config = { ...initialConfig(), chunk: '分隔符', separator: '\\n' }
    expect(splitText('第一行\n第二行', config, 2)).toEqual([
      { page: 2, text: '第一行' },
      { page: 2, text: '第二行' },
    ])
    expect(splitText('a###b', { ...config, separator: '###' })).toHaveLength(2)
  })
  it('地图任务防重、校验发起权限且不修改资料', async () => {
    const m = seed()
    initialize(m.knowledge)
    const l = m.knowledge.libraries.find((l) => l.id === 'A')!,
      before = structuredClone(l.items)
    const node = l.nodes!.find(abnormal)!
    const cmd = {
      library: 'A',
      revision: l.revision,
      intent: { op: 'map' as const, names: [node.name], fault: false },
    }
    const table = () => {
      throw Error('不应写入文档存储')
    }
    await expect(applyAdvanced(m, table, 'editor', cmd)).rejects.toThrow('管理权限')
    await applyAdvanced(m, table, 'a', cmd)
    await expect(applyAdvanced(m, table, 'a', cmd)).rejects.toThrow('状态已变化')
    advanceMap(l, node.due!, () => true)
    expect(node.state).toBe('处理中')
    advanceMap(l, node.due!, () => false)
    expect(node.state).toBe('失败')
    expect(node.attempts).toBe(1)
    expect(l.items).toEqual(before)
    expect(l.revision).toBe(cmd.revision)
  })
  it('工作簿可解包，保留公式形态文本与宽表列号', async () => {
    const file = workbook('表格', [Array(26).fill('x').concat(['=1+1', '<&>'])])
    const files = unzipSync(new Uint8Array(await file.arrayBuffer()))
    const xml = strFromU8(files['xl/worksheets/sheet1.xml'])
    expect(xml).toContain('r="AA1" t="inlineStr"')
    expect(xml).toContain('=1+1')
    expect(xml).toContain('&lt;&amp;&gt;')
    expect(xml).not.toContain('<f>')
  })
})
