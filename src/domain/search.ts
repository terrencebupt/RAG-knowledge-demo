import type { ArticleSummary } from './model'
const segmenter = new Intl.Segmenter('zh', { granularity: 'grapheme' })
export function searchInput(raw: string) {
  let count = 0
  for (const { index } of segmenter.segment(raw)) {
    if (count === 100) return { value: raw.slice(0, index), count, limited: true }
    count++
  }
  return { value: raw, count, limited: false }
}

export function matchArticles(rows: ArticleSummary[], raw: string) {
  const word = raw.trim().toLowerCase()
  if (!word) return []
  const keys = new Set<string>()
  return rows.filter((d) => {
    const key = d.libraryId + '/' + d.id
    if (
      keys.has(key) ||
      ![d.title, d.text, ...(d.similar ?? [])].some((field) => field.toLowerCase().includes(word))
    )
      return false
    keys.add(key)
    return true
  })
}

export function remember(words: string[], raw: string) {
  const word = raw.trim()
  if (!word) return words
  return [word, ...words.filter((v) => v.toLowerCase() !== word.toLowerCase())].slice(0, 5)
}
