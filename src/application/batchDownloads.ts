import { historyOf } from '../domain/documents'
import type { Batch, BatchPart } from '../domain/personal'
import { workbook } from '../infra/workbook'
import { readVersion, type Snapshot } from './service'
import { useSession } from './session'

async function materialize(snapshot: Snapshot, batch: Batch, part: BatchPart) {
  const item = snapshot.knowledge.libraries
    .find((l) => l.id === batch.library)
    ?.items.find((i) => i.id === part.id)
  const v = item && historyOf(item).find((v) => v.n === part.version)
  if (!item || !v) throw Error('来源版本暂不可访问')
  const result = await readVersion(snapshot.context, batch.library, item.id, v.n, true)
  if (batch.operation === 2)
    return workbook(v.title, [
      ['标准问题', '相似问题', '答案'],
      [v.title, v.similar.join('；'), result.text],
    ])
  if (batch.operation === 1) {
    if (!result.text) throw Error('无解析结果')
    return new File(['# ' + v.title + '\n\n' + result.text], v.title + '.md', {
      type: 'text/markdown',
    })
  }
  let blob = result.blob
  if (!v.source && v.format === 'pdf') {
    const res = await fetch('/samples/' + (item.id === 'X' ? 'X-v1' : 'D02') + '.pdf')
    if (!res.ok) throw Error('缺少原件')
    blob = await res.blob()
  } else if (!v.source) blob = new Blob([result.text])
  if (!blob?.size) throw Error('原件不可用')
  return new File([blob], v.filename, { type: blob.type })
}

// 初次提交和回访重试共用同一份清单，成功项沿用已保存文件，不再次生成或自动下载。
export async function submitBatch(
  s: ReturnType<typeof useSession>,
  batch: Batch,
  module: string,
  previous?: string,
  fail = false,
) {
  const snapshot = s.data!
  const parts: BatchPart[] = []
  const generated: string[] = []
  for (const input of batch.parts) {
    const part = { ...input }
    parts.push(part)
    if (part.status !== '失败') continue
    try {
      if (fail) {
        fail = false
        throw Error('模拟下载失败')
      }
      part.file = await materialize(snapshot, batch, part)
      part.status = '成功'
      part.reason = ''
      generated.push(part.id)
    } catch (e) {
      part.reason = (e as Error).message
    }
  }
  const { id } = await s.archive(snapshot, { batch: { ...batch, parts }, module, previous })
  return { id, generated }
}
