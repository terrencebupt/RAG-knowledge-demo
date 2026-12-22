import type { Version } from '../../domain/documents'
import { roles } from '../../domain/model'

// 详情与版本记录使用同一份提交快照，不从库的当前策略反推历史节点。
export function reviewNodes(v: Version) {
  const review = v.review
  if (!review) return []
  return review.reviewers.map(
    (role, i) =>
      review.records[i]?.replace('T', ' ') ??
      `节点 ${i + 1} · ${roles[role]} · ${v.admission === '已驳回' ? '已终止' : '未处理'}`,
  )
}
