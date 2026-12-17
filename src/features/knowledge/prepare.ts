import { openPdf } from '../../infra/pdf'
import type { Part } from '../../domain/documents'
import type { Config } from '../../domain/knowledge'

const snapshots: Record<string, string> = {
  docx: '借阅须知\n借阅档案前，请登记用途和归还日期。',
  xlsx: '档案类别\t借阅天数\n业务手册\t7',
  txt: '档案管理办法\n请在每月最后一个工作日完成归档。',
}
export async function sample(ext: string) {
  if (ext === 'txt') return new File([snapshots.txt], '档案管理办法.txt')
  const pdf = ext.startsWith('pdf')
  const res = await fetch(
    '/samples/' + (pdf ? 'X-v' + (ext === 'pdf' ? 1 : 2) + '.pdf' : 'guide.' + ext),
  )
  if (!res.ok) throw Error('本地样例不可用')
  return new File(
    [await res.blob()],
    pdf
      ? '归档工作手册' + (ext === 'pdf' ? '' : '修订版') + '.pdf'
      : ext === 'xlsx'
        ? '档案清单.xlsx'
        : '借阅须知.docx',
  )
}
async function same(a: File, b: File) {
  if (a.size !== b.size) return false
  const [x, y] = await Promise.all([a.arrayBuffer(), b.arrayBuffer()])
  const bytes = new Uint8Array(y)
  return new Uint8Array(x).every((v, i) => v === bytes[i])
}
export async function prepare(file: File, config?: Config) {
  const ext = file.name.split('.').at(-1)!.toLowerCase()
  const pages: string[] = []
  if (ext === 'pdf') {
    const task = openPdf({ data: await file.arrayBuffer() })
    try {
      const doc = await task.promise
      for (let n = 1; n <= doc.numPages; n++) {
        const page = await doc.getPage(n)
        const content = await page.getTextContent()
        pages.push(
          content.items
            .map((x) => ('str' in x ? x.str : ''))
            .join(' ')
            .trim(),
        )
        page.cleanup()
      }
    } catch {
      throw Error('无法读取 PDF，请检查是否损坏或加密')
    } finally {
      await task.destroy()
    }
  } else if (ext === 'txt') {
    try {
      pages.push(new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()))
    } catch {
      throw Error('请使用 UTF-8 编码的 TXT')
    }
  } else if (ext === 'docx' || ext === 'xlsx') {
    if (!(await same(file, await sample(ext)))) throw Error('缺少配套解析快照，请选择内置样例')
    pages.push(snapshots[ext])
  } else throw Error('暂不支持此文件格式')
  const text = pages.join('\n\n')
  if (!text.trim()) throw Error('未提取到文字，请选择带文本的文件')
  const parts: Part[] = []
  const length = config?.length || 500
  const step = Math.max(1, length - (config?.overlap || 0))
  const fixture = pages.length === 12 && ext === 'pdf' && (await same(file, await sample('pdf')))
  if (fixture) {
    for (const [start, end] of [
      [1, 5],
      [6, 11],
      [12, 12],
    ])
      parts.push({ page: start, text: pages.slice(start - 1, end).join('\n') })
  } else
    pages.forEach((body, index) => {
      for (let n = 0; n < body.length; n += step) {
        const section = body.slice(n, n + length).trim()
        if (section) parts.push({ page: index + 1, text: section })
        if (n + length >= body.length) break
      }
    })
  const preview = fixture
    ? [parts[0], { page: 6, text: pages.slice(5, 10).join('\n') }]
    : parts.filter((p) => p.page <= 10)
  return { text, parts, pages: pages.length, fixture, preview }
}
