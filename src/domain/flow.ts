export type Step = { id: number; name: string; ref?: [number, string]; output?: string }
export type Edge = [number, number]
export const steps: Step[] = [
  '文件上传',
  '格式识别',
  '数据清洗',
  '文档解析',
  '文本切片',
  '条件判断',
  '自动标注',
  '默认处理',
  '知识校验',
  '切片整理',
  '元数据映射',
  '写入知识库',
  '结束',
].map((name, i) => ({ id: i + 1, name }))
steps[3].output = 'JSON'
steps[4].output = '切片'
steps[8].ref = [4, 'JSON']
steps[9].ref = [5, '切片']
export function edges(nodes: Step[], cycle = false) {
  const result: Edge[] = []
  for (let i = 0; i < nodes.length - 1; i++) {
    const id = nodes[i].id
    if (id === 6) result.push([6, 7], [6, 8])
    else if (id === 7) result.push([7, nodes[i + 2].id])
    else result.push([id, nodes[i + 1].id])
  }
  if (cycle) result.push([13, 1])
  return result
}
export function validate(nodes: Step[], links: Edge[]) {
  const seen = new Map<number, Set<number>>()
  while (seen.size < nodes.length) {
    const before = seen.size
    for (const node of nodes) {
      if (seen.has(node.id)) continue
      const parents = links.filter((e) => e[1] === node.id).map((e) => e[0])
      if (!parents.length && node.id !== 1) return '节点 ' + node.id + ' 未连接'
      if (parents.some((id) => !seen.has(id))) continue
      const mandatory = new Set<number>(seen.get(parents[0]))
      for (const id of mandatory)
        if (parents.some((p) => !seen.get(p)?.has(id))) mandatory.delete(id)
      if (node.ref) {
        const [from, field] = node.ref
        if (!mandatory.has(from) || nodes.find((n) => n.id === from)?.output !== field)
          return '节点 ' + node.id + ' 引用无效 · #' + from + ' ' + field
      }
      mandatory.add(node.id)
      seen.set(node.id, mandatory)
    }
    if (before === seen.size) return '检测到循环连线，无法发布'
  }
  return ''
}
