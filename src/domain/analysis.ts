import { bound, official, type Source } from './agents'
import { beijing, historyOf, published, sizeText } from './documents'
import { available, effective, itemLevel, libraryLevel, type Library } from './knowledge'
import { roles, type Meta, type Role } from './model'
import { percent } from './governance'
export const tabs = {
  visits: ['访问明细', '问题', '用户', '机构'],
  chunks: ['知识点统计', '所属文档'],
  organizations: ['组织机构统计', '机构'],
  uploads: ['文件上传日志统计', '用户', '来源', '文件名', '状态'],
  external: ['外部文件状态统计', '文件编号', '文件名', '状态'],
}
export type Tab = keyof typeof tabs
export type Filters = Record<string, string>
type Request = {
  id: string
  at: string
  user: string
  org: string
  question: string
  hits: Source[]
  cited: string[]
}
export type Upload = {
  at: string
  id: string
  user: string
  source: string
  file: string
  type: string
  size: string
  status: string
  reason: string
  external: boolean
}
type Data = { requests: Request[]; uploads: Upload[] }
export function analysis(m: Meta, l: Library, role: Role) {
  if (l.state !== '使用中' || libraryLevel(l, role) < 5) throw Error('统计权限已失效')
  const docs = l.items.filter(
    (i) => i.kind !== 'folder' && available(l, i) && itemLevel(l, i, role) >= 4,
  )
  const ids = new Set(docs.map((i) => i.id))
  const requests: Request[] = [],
    uploads: Upload[] = []
  for (const a of m.agents ?? [])
    for (const t of a.turns) {
      if (
        !official(t) ||
        t.state !== '已完成' ||
        !a.versions[t.version - 1] ||
        !bound(a.versions[t.version - 1].config).includes(l.id)
      )
        continue
      const accessible = (s: Source) => s.library === l.id && ids.has(s.item)
      requests.push({
        id: t.id,
        at: beijing(t.time),
        user: roles[t.user],
        org: t.user === 'b' ? '机构乙' : '机构甲',
        question: t.question,
        hits: t.candidates.filter(accessible),
        cited: t.sources.filter(accessible).map((s) => s.item),
      })
    }
  for (const d of docs)
    for (const v of d.versions ?? []) {
      if (!(v.upload ?? (v.n === v.source && v.batch))) continue
      uploads.push({
        id: d.id + '-v' + v.n,
        at: v.at,
        user: v.editor,
        source: v.flowJob ? '知识加工' : '知识库',
        file: v.filename,
        type: v.format,
        size: sizeText(v.bytes),
        status: '成功',
        reason: '',
        external: false,
      })
    }
  for (const failed of m.transfers ?? []) {
    if (failed.library !== l.id) continue
    const target = failed.target || failed.parent
    if (
      target === '0' ||
      l.items.some((i) => i.id === target && available(l, i) && itemLevel(l, i, role) >= 4)
    )
      uploads.push(failed.record)
  }
  const valid = docs
    .filter((d) => {
      const v = published(d)
      return v && effective(v)
    })
    .map((d) => d.id)
  const ended = docs
    .map((d) =>
      historyOf(d).findLast(
        (v) =>
          v.stage === '处理失败' ||
          (v.count > 0 && !v.held && !['已取消', '待处理', '解析中'].includes(v.stage)),
      ),
    )
    .filter(Boolean)
  return {
    requests,
    uploads,
    metrics: metrics(requests, valid, ended.filter((v) => v!.count > 0).length, ended.length),
  }
}
export function metrics(
  requests: Pick<Request, 'cited'>[],
  valid: string[],
  success: number,
  ended: number,
) {
  const cited = requests.flatMap((r) => [...new Set(r.cited)])
  return [
    cited.length,
    new Set(cited).size,
    percent(valid.filter((id) => cited.includes(id)).length, valid.length),
    percent(success, ended),
  ]
}
export function example(many: boolean): Data {
  const at = '2026-12-14T10:00'
  const requests = Array.from({ length: many ? 21 : 3 }, (_, i) => ({
    id: 'r' + (i + 1),
    at,
    user: i === 2 ? '乙' : '甲',
    org: i === 2 ? '机构乙' : '机构甲',
    question: '归档资料',
    cited: [],
    hits: (many ? [1] : i === 0 ? [1, 2] : i === 1 ? [1] : []).map((index) => ({
      item: 'X',
      v: 1,
      index: index - 1,
      page: index,
      quote: 's' + index,
      title: '出差样例甲',
      library: 'A',
      scope: '',
      path: '',
      score: 0.92,
    })),
  }))
  const uploads = ['f1', 'f1', 'f2'].map((id, k) => ({
    id,
    at: at.slice(0, -1) + k,
    user: '甲',
    source: '外部同步',
    file: id + '.pdf',
    type: 'pdf',
    size: '2 MB',
    status: k ? '成功' : '失败',
    reason: k ? '' : '源文件不可用',
    external: true,
  }))
  return { requests, uploads }
}
export function table(data: Data, tab: Tab, f: Filters) {
  const match = (key: string, v: string) =>
    v.toLowerCase().includes(f[key]?.trim().toLowerCase() ?? '')
  const range = (at: string) =>
    (!f.start || at.slice(0, 10) >= f.start) && (!f.end || at.slice(0, 10) <= f.end)
  const groups = new Map<string, string[]>(),
    rows: string[][] = []
  let header: string[]
  if (tab === 'external' || tab === 'uploads') {
    const ext = tab === 'external'
    header = [
      '文件编号',
      '文件名',
      '来源',
      '状态',
      ext ? '最近上传时间' : '上传时间',
      '失败原因',
      ...(ext ? [] : ['用户', '类型', '大小']),
    ]
    const uploads = data.uploads.slice().sort((a, b) => b.at.localeCompare(a.at))
    const seen = new Set<string>()
    for (const u of uploads) {
      const key = u.source + '/' + u.id
      if (ext && (!u.external || seen.has(key))) continue
      seen.add(key)
      if (!ext && (!range(u.at) || !match('用户', u.user) || !match('来源', u.source))) continue
      if (!match('文件编号', u.id) || !match('文件名', u.file) || !match('状态', u.status)) continue
      rows.push([
        u.id,
        u.file,
        u.source,
        u.status,
        u.at.replace('T', ' '),
        u.reason || '—',
        ...(ext ? [] : [u.user, u.type, u.size]),
      ])
    }
  } else {
    header =
      tab === 'visits'
        ? ['请求标识', '问题', '知识点', '页码', '分值', '所属文档', '访问时间', '用户', '机构']
        : tab === 'chunks'
          ? ['召回次数', '知识点', '页码', '所属文档', '版本', '切片']
          : ['检索次数', '所属机构']
    const seen = new Set<string>()
    function add(key: string, rest: string[]) {
      groups.set(key, [String(Number(groups.get(key)?.[0] ?? 0) + 1), ...rest])
    }
    for (const r of data.requests.slice().sort((a, b) => b.at.localeCompare(a.at))) {
      if (
        !range(r.at) ||
        !match('问题', r.question) ||
        !match('用户', r.user) ||
        !match('机构', r.org)
      )
        continue
      if (tab === 'organizations') {
        if (!seen.has(r.id)) add(r.org, [r.org])
        seen.add(r.id)
        continue
      }
      for (const s of r.hits) {
        const key = [s.item, s.v, s.index].join('/'),
          pair = r.id + '/' + key
        if (seen.has(pair) || !match('所属文档', s.title)) continue
        seen.add(pair)
        if (tab === 'chunks')
          add(key, [s.quote, String(s.page), s.title, 'v' + s.v, String(s.index + 1)])
        else
          rows.push([
            r.id,
            r.question,
            s.quote,
            String(s.page),
            String(s.score),
            s.title,
            r.at.replace('T', ' '),
            r.user,
            r.org,
          ])
      }
    }
    rows.push(...[...groups.values()].sort((a, b) => Number(b[0]) - Number(a[0])))
  }
  return { header, rows }
}
