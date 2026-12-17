import { readCatalog, type Snapshot } from './service'
import { matchArticles } from '../domain/search'

export async function searchArticles(snapshot: Snapshot, term: string) {
  return matchArticles(
    (await readCatalog(snapshot)).filter(
      (d) => !(d.libraryId === 'office' && ['D05', 'D06'].includes(d.id)),
    ),
    term,
  )
}

export async function loadArticle(
  snapshot: Snapshot,
  library: string,
  id: string,
  signal: AbortSignal,
) {
  const find = async () =>
    (await readCatalog(snapshot)).find((d) => d.libraryId === library && d.id === id)
  const doc = await find()
  if (!doc) return
  const response = await fetch('/samples/articles/' + encodeURIComponent(doc.id) + '.json', {
    signal,
  })
  if (!response.ok) throw Error('正文无法读取')
  const article: unknown = await response.json()
  if (
    !article ||
    typeof article !== 'object' ||
    !('id' in article) ||
    article.id !== id ||
    !('body' in article) ||
    typeof article.body !== 'string' ||
    !article.body.trim()
  )
    throw Error('正文为空或不匹配')
  if (!(await find())) return
  return { ...doc, body: article.body }
}
