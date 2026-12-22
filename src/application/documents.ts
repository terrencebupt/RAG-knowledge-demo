import { system, catalog, quota, used, strategyValue, coverage } from '../domain/system'
import { bindingName } from '../domain/admissionRules'
import { policies } from '../domain/documents'
import { ancestors } from '../domain/knowledge'
import { advanceMap, splitText } from '../domain/advanced'
import {
  advance,
  attempt,
  beijing,
  historyOf,
  MB,
  preflight,
  qaError,
  seededParts,
  sizeOf,
  sizeText,
  until,
  startAttempt,
  validPeriod,
  type Part,
  type Period,
  type Upload,
  type Version,
} from '../domain/documents'
import {
  available,
  effective,
  itemLevel,
  kbView,
  libraryLevel,
  newItem,
  members,
  type Item,
  type Library,
} from '../domain/knowledge'
import type { Meta, Role } from '../domain/model'
import type { WriteTable, ReadTable } from '../infra/database'

export type DocumentIntent =
  | {
      op: 'upload'
      parent: string
      files: Upload[]
      target?: string
      workflow?: { id: string; n: number }
    }
  | {
      op: 'transferFailure'
      item?: string
      parent: string
      workflow: boolean
      files: { name: string; size: number }[]
    }
  | { op: 'retry' | 'cancel'; item: string; run: string }
  | { op: 'reprocess'; item: string }
  | { op: 'revise'; item: string; n: number; parts: Part[] }
  | { op: 'properties'; item: string; labels: string[]; metadata: string; period: Period }
  | { op: 'mark'; item: string; key: 'favorite' | 'watching' | 'liked'; value?: boolean }
  | { op: 'purge'; item: string }
export type DocumentCommand = { library: string; revision: number; intent: DocumentIntent }
const key = (m: Meta, l: Library, i: Item, n: number) => [m.epoch, 'kb', l.id, i.id, n]
const range = (prefix: (string | number)[]) => IDBKeyRange.bound(prefix, [...prefix, []])
const conflict = '内容已更新，请重新打开后核对'
function writable(l: Library, i: Item, who: Role) {
  return available(l, i) && itemLevel(l, i, who) >= 4
}
export function checkName(l: Library, parent: string, name: string, ignore?: Item) {
  if (
    l.items.some(
      (j) =>
        j !== ignore &&
        j.parent === parent &&
        j.state !== '已删除' &&
        [j.name, j.versions?.find((v) => v.n === j.published)?.title].includes(name),
    )
  )
    throw Error('目录已有同名项，请改名或更新文件')
}
function directory(
  l: Library,
  who: Role,
  parent: string,
  path: string[],
  date: string,
  editor: string,
) {
  if (
    parent !== '0' &&
    !l.items.some((i) => i.id === parent && i.kind === 'folder' && writable(l, i, who))
  )
    throw Error('当前目录不可写')
  for (const name of path) {
    if (!name.trim() || ['.', '..'].includes(name) || name.includes('/'))
      throw Error('目录名称无效')
    const dir = l.items.find((i) => i.parent === parent && i.name === name && i.state !== '已删除')
    if (dir) {
      if (dir.kind !== 'folder' || !writable(l, dir, who)) throw Error('目标目录不可写或有同名文件')
      parent = dir.id
    } else {
      const folder = newItem(crypto.randomUUID(), name, parent, date, editor)
      l.items.unshift(folder)
      parent = folder.id
    }
  }
  return parent
}
function begin(
  m: Meta,
  l: Library,
  i: Item,
  v: Version,
  who: Role,
  now: number,
  content = v.summary,
) {
  const previous = i.versions?.at(-1)
  if (previous?.stage === '等待准入' && previous.end && until(previous.end) <= now) {
    previous.admission = '已驳回'
    previous.stage = '已解析'
    previous.reason = attempt(previous)!.result = '提交已过期，已由新版本替代'
    previous.reviewed = beijing(now)
  }
  if (previous?.stage === '等待准入' || previous?.held || previous?.due)
    throw Error('请先结束当前处理任务')
  const choices = catalog(system(m))
  if (
    l.config &&
    (!choices.embedding.includes(l.config.embedding) || !choices.llm.includes(l.config.model))
  )
    throw Error('模型已下架，请先更新解析配置')
  const settings = system(m)
  const strategy = settings.strategies.find((x) => strategyValue(x) === l.config?.strategy)
  const format = (
    { pdf: 'PDF', docx: 'Word', xlsx: 'Excel', txt: 'TXT' } as Record<string, string>
  )[v.format]
  if (strategy && format && !coverage(strategy, settings.engines).includes(format))
    throw Error('当前解析策略不处理 ' + format + '，请先更换策略')
  v.strategyVersion = strategy ? strategy.name + ' · v' + strategy.version : l.config?.strategy
  const policy = m.governance?.[l.id]?.policy
  if (v.review) {
    delete v.review
    v.admission = '免准入'
    v.policy = '默认策略 · 免审'
  }
  if (policy?.enabled) {
    const plan = system(m).plans.find(
      (p) => p.enabled && !p.draft && bindingName(p) === policy.policy,
    )
    if (!policies.includes(policy.policy) && !plan) throw Error('绑定策略已停用，请更换准入策略')
    if (plan?.rules.some((x) => x.action === '人工复核') && !policy.reviewers.length)
      throw Error('请配置审批节点')
    v.review = {
      ...policy,
      rules: plan ? structuredClone(plan.rules) : undefined,
      reviewers: [...policy.reviewers],
      node: 0,
      records: [],
      results: [],
    }
    v.policy = policy.policy
    v.admission = '未提交'
  }
  v.submission = {
    title: v.title,
    start: v.start,
    end: v.end,
    // 展示名称随提交冻结，规则匹配仍使用下方 facts 中的稳定标签标识。
    labels: (i.labels ?? []).map((id) => choices.labels.find((t) => t.id === id)?.name ?? id),
    attributes: { ...(i.metadata ? { 来源说明: i.metadata } : {}), ...i.attributes },
    metadata: i.metadata ?? '',
    facts: {
      文件大小: String(v.bytes),
      正文字数: v.review?.rules?.some((b) => b.rule.field === '正文字数')
        ? String(Array.from(content).length)
        : '',
      文件名: v.filename,
      文件路径: [...(ancestors(l, i.parent) ?? []).map((x) => x.name), v.filename].join('/'),
      创建时间: i.created.slice(0, 10),
      更新时间: v.at.slice(0, 10),
      创建人: i.createdBy ?? who,
      业务标签: [...l.tags, ...(i.labels ?? [])],
      文件类型: v.format.toUpperCase(),
      文档语言: /[\u4e00-\u9fff]/.test(content) ? '中文' : '英文',
      来源类型: i.kind === 'qa' ? 'QA' : i.online ? '在线编辑' : '文件上传',
    },
  }
  startAttempt(v, who, now)
  i.versions!.push(v)
  i.process = v.stage
  i.updated = v.at.slice(0, 10)
  i.editor = v.editor
}
type Content = { text: string; pending?: Part[] }
export async function applyDocument(m: Meta, t: WriteTable, who: Role, command: DocumentCommand) {
  const l = m.knowledge.libraries.find((l) => l.id === command.library)
  if (
    !l ||
    l.state !== '使用中' ||
    (l.type !== '通用知识库' &&
      !(l.type === '结构化知识库' && ['mark', 'purge'].includes(command.intent.op))) ||
    libraryLevel(l, who) < 2
  )
    throw Error('知识库不可用')
  const now = Date.now(),
    at = beijing(now),
    day = at.slice(0, 10),
    editor = members[who as keyof typeof members][0]
  const x = command.intent
  const item = l.items.find((i) => i.id === (x.op === 'upload' ? x.target : x.item))
  if (x.op === 'mark') {
    if (
      !item ||
      !kbView(m.knowledge, who)
        .libraries.find((lib) => lib.id === l.id)
        ?.items.some((i) => i.id === item.id && available(l, i))
    )
      throw Error('资料不可访问')
    const marks = (item.marks ??= {})
    const own = (marks[who] ??= {})
    const next = x.value ?? !own[x.key]
    if (x.key === 'liked') {
      own.liked = next
      return next ? '已点赞文档' : '已取消文档点赞'
    }
    const time = x.key === 'watching' ? 'watchingAt' : 'favoriteAt'
    if (next && !own[x.key])
      own[time] = new Date(now + 28800000).toISOString().slice(0, 23).replace('T', ' ')
    if (!next) delete own[time]
    own[x.key] = next
    return (own[x.key] ? '已' : '已取消') + (x.key === 'favorite' ? '收藏' : '关注')
  }
  if (l.revision !== command.revision) throw Error(conflict)
  if (libraryLevel(l, who) < 4) throw Error('编辑权限不足')
  if (x.op === 'transferFailure') {
    const parent = l.items.find((i) => i.id === x.parent)
    if (
      x.item
        ? !item || !writable(l, item, who)
        : x.parent !== '0' && (!parent || !writable(l, parent, who))
    )
      throw Error('目标不可写')
    for (const f of x.files)
      (m.transfers ??= []).unshift({
        library: l.id,
        parent: x.parent,
        target: x.item,
        record: {
          at,
          id: crypto.randomUUID(),
          user: editor,
          source: x.workflow ? '知识加工' : '知识库',
          file: f.name,
          type: f.name.split('.').at(-1)!,
          size: sizeText(f.size),
          status: '失败',
          reason: '传输中断',
          external: false,
        },
      })
    return '已记录传输中断'
  }
  if (x.op === 'purge') {
    if (!item || item.kind === 'folder' || item.state !== '已删除' || itemLevel(l, item, who) < 5)
      throw Error('无法彻底移除')
    const prefix = key(m, l, item, 0).slice(0, -1)
    for (const store of ['files', 'versions', 'chunks', 'receipts'] as const)
      await t(store).delete(range(prefix))
    l.items.splice(l.items.indexOf(item), 1)
  } else if (x.op === 'upload') {
    if (!x.files.length || (x.target && (!item || x.files.length !== 1 || !writable(l, item, who))))
      throw Error('更新目标不可用')
    const batch = crypto.randomUUID()
    const total = x.files.reduce((n, u) => n + u.file.size, 0)
    const remaining = quota(l) * 1024 * MB - used(l) + (item ? sizeOf(item) : 0)
    for (const u of x.files) {
      const qa = !!u.similar
      const title = u.name.trim()
      const err = qa
        ? qaError(title, u.text, u.similar!)
        : preflight(title, u.file.size, total, remaining)
      if (err || total > remaining || !validPeriod(u) || !u.parts.length)
        throw Error(err || '请核对有效期、容量与解析结果')
      const format = u.file.name.split('.').at(-1)!.toLowerCase()
      if (!['txt', 'docx', 'xlsx', 'pdf'].includes(format)) throw Error('不支持此格式')
      const parent = item?.parent ?? directory(l, who, x.parent, u.path, day, editor)
      checkName(l, parent, title, item)
      const i = item ?? newItem(crypto.randomUUID(), title, parent, day, editor, qa ? 'qa' : 'file')
      if (i.kind !== (qa ? 'qa' : 'file')) throw Error('更新类型不符')
      if (!item) {
        i.createdBy = who
        i.versions = []
        l.items.unshift(i)
      }
      i.versions ??= historyOf(i)
      if (item) i.published ??= i.versions.find((v) => v.publishedAt)?.n
      i.name = title
      const n = i.versions.length + 1
      const v: Version = {
        config: l.config,
        title,
        filename: u.file.name,
        format,
        bytes: u.file.size,
        n,
        source: n,
        at,
        editor,
        summary: u.text.slice(0, 180),
        similar: u.similar?.map((s) => s.trim()) ?? [],
        note: u.note,
        start: u.start,
        end: u.end,
        stage: '待处理',
        count: 0,
        policy: u.review ? '模拟复核 · 单节点' : '默认策略 · 免审',
        admission: u.review ? '未提交' : '免准入',
        batch,
        fault: u.fault,
        attempts: [],
      }
      v.upload = true
      begin(m, l, i, v, who, now, u.text)
      const id = key(m, l, i, n)
      await t('files').add(u.file, id)
      await t('versions').add({ text: u.text, pending: u.parts }, id)
      l.events.unshift((item ? '更新' : '新增') + '文档 · ' + at.replace('T', ' '))
    }
  } else {
    if (!item || !writable(l, item, who) || item.kind === 'folder') throw Error('资料不可编辑')
    const v = historyOf(item).at(-1)
    if (!v) throw Error('草稿尚未提交')
    if (x.op === 'properties') {
      if (!validPeriod(x.period) || !v.publishedAt) throw Error('请核对有效期，或等待当前任务结束')
      if (
        x.labels.some((id) =>
          catalog(system(m)).labels.some(
            (t) => t.id === id && (!t.enabled || !t.scopes.includes('文档')),
          ),
        )
      )
        throw Error('标签已失效，请重选')
      item.labels = [...new Set(x.labels.map((s) => s.trim()).filter(Boolean))]
      item.metadata = x.metadata.trim()
      if (item.metadata.length > 200) throw Error('元数据最多 200 字')
      Object.assign(item, x.period)
      const live = item.versions?.find((ver) => ver.n === item.published)
      if (live) Object.assign(live, x.period)
    } else if (x.op === 'reprocess') {
      if (!v.publishedAt || v.due || item.kind !== 'file') throw Error('仅可重处理已发布文件')
      const source = historyOf(item).find((s) => s.n === (v.source || 1))!
      const { text, parts } = await contentFor(m, t, l, item, source, false)
      if (!text.trim()) throw Error('缺少可处理的原文')
      item.versions ??= [v]
      item.published ??= v.n
      const next: Version = {
        ...v,
        n: v.n + 1,
        config: l.config,
        at,
        editor,
        summary: text.slice(0, 180),
        note: '重新处理原件',
        attempts: [],
        batch: crypto.randomUUID(),
        publishedAt: undefined,
        reviewed: undefined,
        count: 0,
        admission: v.admission === '免准入' ? '免准入' : '未提交',
      }
      delete next.flowJob
      next.upload = false
      begin(m, l, item, next, who, now, text)
      await t('versions').add(
        { text, pending: source.format === 'pdf' ? parts : splitText(text, l.config) },
        key(m, l, item, next.n),
      )
      l.events.unshift('重新处理文档 · ' + at)
    } else if (x.op === 'revise') {
      if (!v.publishedAt || v.n !== x.n || v.due || item.kind !== 'file') throw Error(conflict)
      if (!x.parts.length || x.parts.some((p) => !p.text.trim())) throw Error('切片不能为空')
      item.versions ??= [v]
      item.published ??= v.n
      const next = {
        ...v,
        config: l.config,
        n: v.n + 1,
        at,
        editor,
        summary: x.parts[0].text.slice(0, 180),
        note: '人工修订切片',
        attempts: [],
        batch: crypto.randomUUID(),
        publishedAt: undefined,
        reviewed: undefined,
        count: 0,
        admission: v.admission === '免准入' ? '免准入' : '未提交',
      }
      delete next.flowJob
      next.upload = false
      begin(m, l, item, next, who, now, x.parts.map((p) => p.text).join('\n\n'))
      await t('versions').add(
        { text: x.parts.map((p) => p.text).join('\n\n'), pending: x.parts },
        key(m, l, item, next.n),
      )
      l.events.unshift('修订知识切片 · ' + at.replace('T', ' '))
    } else {
      if (v.held) throw Error('请在知识加工运行详情中操作')
      const run = attempt(v)
      if (!run || run.id !== x.run) throw Error(conflict)
      if (x.op === 'cancel') {
        if (!['待处理', '解析中'].includes(v.stage)) throw Error('当前阶段无法取消')
        delete v.due
        run.result = v.stage = '已取消'
      } else {
        if (!['已取消', '处理失败'].includes(v.stage)) throw Error('该任务不可重试')
        startAttempt(v, who, now)
      }
      item.process = v.stage
    }
  }
  l.revision++
  m.knowledge.accessRevision++
  return x.op === 'upload'
    ? '已提交 ' + x.files.length + ' 项，可在任务队列查看进度'
    : x.op === 'retry'
      ? '已重新提交'
      : x.op === 'cancel'
        ? '已取消处理'
        : x.op === 'purge'
          ? '已彻底移除'
          : '已保存'
}
export function nextJob(m: Meta) {
  let due = Infinity
  for (const l of m.knowledge.libraries) {
    for (const i of l.items) due = Math.min(due, i.versions?.at(-1)?.due ?? Infinity)
    for (const n of l.nodes ?? []) due = Math.min(due, n.due ?? Infinity)
  }
  return due
}
// 每次仅推进事务内重新读取、已经到期的一步。重试和取消都会使上一尝试失效。
export async function processDue(m: Meta, t: WriteTable, now: number) {
  let changed = false
  for (const l of m.knowledge.libraries)
    if (advanceMap(l, now, (who) => l.state === '使用中' && libraryLevel(l, who) >= 5))
      changed = true
  for (const l of m.knowledge.libraries)
    for (const i of l.items) {
      const v = i.versions?.at(-1)
      if (!v?.due || v.due > now) continue
      const run = attempt(v)!
      // 已受理的后台任务依发起人的最新授权处理，退出浏览器不等于撤权。
      if (!writable(l, i, run.actor)) {
        v.retryStage = v.stage === '发布中' ? '发布中' : '待处理'
        v.stage = '处理失败'
        run.result = v.reason = '发起人权限已变化'
        delete v.due
      } else if (!advance(v, run.id, now)) continue
      const id = key(m, l, i, v.n)
      if (v.stage === '已解析') {
        const content: Content = await t('versions').get(id)
        if (content.pending) {
          v.count = content.pending.length
          await Promise.all(
            content.pending.map((p, index) => t('chunks').add(p, [...id, index + 1])),
          )
          delete content.pending
          await t('versions').put(content, id)
          await t('receipts').add({ count: v.count, attempt: run.id, at: beijing(now) }, id)
        }
      }
      if (v.stage === '处理完成') {
        i.published = v.n
        i.body = v.summary
        i.start = v.start
        i.end = v.end
        l.revision++
        m.knowledge.accessRevision++
      }
      i.process = v.stage
      changed = true
      await t('audit').put({ action: v.stage, at: beijing(now), actor: run.actor, run: run.id }, [
        m.epoch,
        String(++m.seq),
      ])
    }
  return changed
}
export async function contentFor(
  m: Meta,
  t: ReadTable | WriteTable,
  l: Library,
  i: Item,
  v: Version,
  withFile = true,
) {
  const id = key(m, l, i, v.n)
  const content: Content | undefined =
    i.versions && v.attempts.length ? await t('versions').get(id) : undefined
  const parts: Part[] = v.attempts.length ? await t('chunks').getAll(range(id)) : seededParts(v)
  const text = content?.text ?? (v.attempts.length ? '' : parts.map((p) => p.text).join('\n\n'))
  const blob: Blob | undefined =
    withFile && v.source ? await t('files').get(key(m, l, i, v.source)) : undefined
  const snapshot =
    withFile && v.source && v.n !== v.source && ['docx', 'xlsx'].includes(v.format)
      ? (await t('versions').get(key(m, l, i, v.source)))?.text
      : undefined
  return { text, parts, blob, snapshot }
}
export function readable(
  m: Meta,
  who: Role,
  library: string,
  id: string,
  n: number,
  download: boolean,
) {
  const l = kbView(m.knowledge, who).libraries.find((l) => l.id === library)
  const i = l?.items.find((i) => i.id === id)
  const v = i && historyOf(i).find((v) => v.n === n)
  if (
    !l ||
    !i ||
    !available(l, i) ||
    !v ||
    i.access < (download ? 3 : 2) ||
    (i.access < 4 && (!effective(v) || !v.publishedAt))
  )
    throw Error('来源版本暂不可访问')
  return { l, i, v }
}
