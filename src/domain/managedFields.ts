import { metadataFields, validDate } from './advanced'
export type Definition = {
  id: string
  name: string
  key: string
  kind: '文本' | '日期' | '枚举' | '数字'
  scope: string
  values: string[]
  enabled: boolean
}
export const builtins: Definition[] = metadataFields.map((name, i) => ({
  id: 'base' + i,
  name,
  key: ['source', 'dept', 'code', 'date'][i],
  kind: i === 3 ? '日期' : '文本',
  scope: '全部',
  values: [],
  enabled: true,
}))
export function supports(f: Definition, scope: string) {
  return f.enabled && (f.scope === '全部' || f.scope === scope)
}
export function validField(def: Definition | undefined, text: string) {
  if (!def?.enabled || text.length > 200) return false
  if (!text) return true
  return def.kind === '枚举'
    ? def.values.includes(text)
    : def.kind === '数字'
      ? Number.isFinite(Number(text))
      : def.kind === '日期'
        ? validDate(text)
        : true
}
