import { validField } from '../domain/managedFields'
import { catalog, system } from '../domain/system'
import { applyDocument } from './documents'
import { attempt, beijing, type Part } from '../domain/documents'
import { available, itemLevel, kbView, type LibraryView } from '../domain/knowledge'
import { type Job, type Node, type Receipt } from '../domain/pipeline'
import { stamp } from '../domain/execution'
import type { Meta, Role } from '../domain/model'
import type { WriteTable } from '../infra/database'
import type { Result } from '../domain/flowPreview'

export function sourceFor(m: Meta, job: Job, role: Role) {
  const ref = job.exec?.source
  const lib = m.knowledge.libraries.find((l) => l.id === ref?.library)
  const doc = lib?.items.find((i) => i.id === ref?.item)
  const v = doc?.versions?.at(-1)
  if (
    !lib ||
    !doc ||
    !v ||
    !ref ||
    !available(lib, doc) ||
    itemLevel(lib, doc, role) < 4 ||
    ref.version !== v.n ||
    v.flowJob !== job.id ||
    doc.parent !== ref.folder
  )
    throw Error('导入来源、权限或工作版本已变化')
  return { lib, doc, v }
}
// 交付记录与版本、切片和本地接收凭据在同一个事务提交。
export async function writeTarget(
  m: Meta,
  t: WriteTable,
  job: Job,
  role: Role,
  n: Node,
  l: LibraryView,
  rows: Result[],
  file: File | undefined,
  delivery: string,
  slot: number,
) {
  const ledger = [m.epoch, 'delivery', delivery]
  const prior: Receipt | undefined = await t('commands').get(ledger)
  if (prior) return prior
  for (const [field, value] of Object.entries(n.metadata))
    if (
      !l.fields?.includes(field) ||
      !validField(
        catalog(system(m)).fields.find((f) => f.name === field),
        value,
      )
    )
      throw Error('目标字段已失效或类型不符，请修复映射：' + field)
  const parts = rows.find((r) => r.id === n.input?.source)?.out.parts as Part[]
  if (!parts?.length) throw Error('上游切片为空')
  const title = String(rows.find((r) => r.id === n.id)!.out.title)
  const target = n.update ? n.document : undefined
  const existing = l.items.find((i) => i.id === target)
  if (!job.exec?.source) {
    if (!file || file.size !== 2097152) throw Error('样例文件已失效')
    await applyDocument(m, t, role, {
      library: l.id,
      revision: l.revision,
      intent: {
        op: 'upload',
        parent: n.folder,
        target,
        files: [
          {
            name: title,
            file,
            path: [],
            parts,
            text: parts.map((p) => p.text).join('\n'),
            note: '知识加工 · ' + job.id + ' · p' + job.n,
            start: existing?.start ?? n.start,
            end: existing?.end ?? n.end,
          },
        ],
      },
    })
  }
  const lib = m.knowledge.libraries.find((v) => v.id === l.id)!
  const doc = job.exec?.source
    ? sourceFor(m, job, role).doc
    : target
      ? lib.items.find((i) => i.id === target)!
      : lib.items[0]
  const version = doc.versions!.at(-1)!
  if (job.exec?.source && (!version.held || version.count)) throw Error('目标版本已接收或失效')
  const key = [m.epoch, 'kb', lib.id, doc.id, version.n]
  if (job.exec?.source && !(await t('files').get([...key.slice(0, -1), version.source])))
    throw Error('原件不可用')
  for (const [field, value] of Object.entries(n.metadata)) {
    if (field === '来源说明') doc.metadata = value
    else (doc.attributes ??= {})[field] = value
  }
  // 只叠加本次流程显式写入的字段。运行期间对文档的其他修改不能改写提交快照。
  const submission = version.submission!
  submission.attributes = { ...submission.attributes, ...n.metadata }
  if (Object.hasOwn(n.metadata, '来源说明')) submission.metadata = n.metadata.来源说明
  const text = parts.map((p) => p.text).join('\n')
  await t('versions').put({ text }, key)
  await Promise.all(parts.map((part, i) => t('chunks').add(part, [...key, i + 1])))
  await t('receipts').add(
    { count: parts.length, attempt: attempt(version)!.id, delivery, at: beijing() },
    key,
  )
  version.flowJob = job.id
  version.summary = text.slice(0, 180)
  delete version.held
  delete version.reason
  version.count = parts.length
  doc.process = version.stage = '已解析'
  version.due = Date.now() + 600
  const receipt: Receipt = {
    library: lib.id,
    folder: n.folder,
    item: doc.id,
    version: version.n,
    count: parts.length,
    at: stamp(),
    slot,
    delivery,
  }
  await t('commands').add(receipt, ledger)
  return receipt
}
export const scopeFor = (m: Meta, role: Role) => ({
  role,
  libraries: kbView(m.knowledge, role).libraries,
  catalog: catalog(system(m)),
  operators: m.studio!.operators,
})
