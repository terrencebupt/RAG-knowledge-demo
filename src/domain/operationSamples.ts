import type { Feedback, Turn, Source } from './agents'
import type { Role } from './model'
export const examples = ['统计样例', '60 天边界', '分页样例', '来源失效']
export function exampleTurns(sample: string, app: string) {
  if (!examples.includes(sample) || !['G', 'H'].includes(app)) return []
  function make(
    n: number,
    user: Role,
    question: string,
    day = '12-15',
    time = '10:00',
    pieces: number[] = [],
  ): Turn {
    const millis = Date.parse('2026-' + day + 'T' + time + ':00+08:00')
    const at = Date.parse('2026-12-15T11:' + String(n).padStart(2, '0') + ':00+08:00')
    const f: Feedback | undefined =
      n === 4 || n === 5 || n === 21 || n === 22
        ? undefined
        : {
            id: 'F' + n,
            revision: 1,
            positive: n === 1,
            at,
            updated: at,
            status: n === 1 ? '无需处理' : n === 3 ? '已处理' : '待处理',
            categories: n === 1 ? [] : n === 2 ? ['知识缺失', '缺失或不完整'] : ['不准确'],
            note: n === 2 ? '请补充住宿标准。' : '',
            handler: n === 3 ? 'a' : undefined,
            log: n === 3 ? ['2026-12-15 11:03 · 甲 · 已处理 · 内容质量 · 已核对归档条件'] : [],
          }
    const x = app === 'G'
    const sources: Source[] = pieces.map((index) => ({
      library: x ? 'A' : 'B',
      item: x ? 'X' : 'Y',
      v: 1,
      scope: x ? '差旅制度库' : '员工培训资料',
      title: x ? '出差样例甲' : '培训归档样例 Y',
      index: index - 1,
      page: x ? 12 : 1,
      quote: x ? '归档需提交行程单和费用凭证。' : '培训记录按部门归档。',
      score: 1,
      path: x ? '/knowledge/A/X/preview?v=1&page=12' : '',
    }))
    return {
      id: 'T' + n,
      thread: 'S' + (n === 1 ? 1 : n - 1),
      user,
      question,
      time: millis,
      channel: n === 5 ? '调试' : n === 3 ? 'SDK' : '站内',
      version: 1,
      appName: x ? '差旅助手' : '办公助手',
      attempt: 1,
      due: 0,
      fault: '',
      state: '已完成',
      answerId: 'Q' + n,
      answer: sources[0]?.quote ?? '当前资料中未找到依据。',
      sources,
      context: [],
      candidates: [],
      feedback: f,
    }
  }
  return app === 'H'
    ? [
        make(3, 'b', '培训档案如何归档？', '12-14', '16:00', [1]),
        make(4, 'b', '还有别的要求吗？', '12-15', '10:30'),
      ]
    : [
        make(1, 'a', '出差归档需要什么材料？', '12-15', '09:00', [1, 3]),
        make(2, 'a', '住宿上限是多少？'),
        make(5, 'editor', '归档材料是否齐全？', '12-15', '10:40', [3]),
        ...(sample === '分页样例'
          ? Array.from({ length: 8 }, (_, i) => make(i + 6, 'a', '归档补充问题 ' + (i + 1)))
          : []),
        ...(sample === '60 天边界'
          ? [
              make(21, 'guest', '边界前', '10-16', '23:59'),
              make(22, 'qa', '边界后', '10-17', '00:00'),
            ]
          : []),
      ]
}
