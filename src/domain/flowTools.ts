import { available, effective, type LibraryView } from './knowledge'
import { published } from './documents'
import {
  libraryTools,
  notices,
  optionValue,
  spec,
  toolMode,
  writing,
  usesModel,
} from './flowCatalog'
import { models, optionTerms, titles, type Graph, type Node } from './pipeline'
import type { Scope } from './graph'
import type { Output, Result } from './flowPreview'
export const librariesFor = (n: Node, libs: LibraryView[]) =>
  libs.filter(
    (l) =>
      l.state === '使用中' &&
      !l.sample &&
      l.type === '通用知识库' &&
      l.level >= (writing.includes(n.kind) ? 4 : 2),
  )
export const sourcesFor = (n: Node, l?: LibraryView) =>
  l?.items.filter((i) => {
    const v = published(i)
    return (
      i.kind === 'file' &&
      available(l, i) &&
      i.access >= (writing.includes(n.kind) ? 4 : 2) &&
      !!v &&
      effective(v)
    )
  }) ?? []
export function checkTool(
  n: Node,
  g: Graph,
  scope: Scope,
  warn: (field: string, message: string) => void,
) {
  const def = spec(n.kind),
    o = n.options
  if (!def) return
  if (def.label && !n.parameter && !optionValue(n).trim())
    warn('setting', '请填写' + def.label + '或插入变量')
  if (usesModel(n.kind) && !(scope.catalog?.llm ?? models).includes(o.model))
    warn('model', '请选择可用模型')
  if (libraryTools.includes(n.kind)) {
    const l = librariesFor(n, scope.libraries).find((v) => v.id === n.target)
    if (!l) warn('target', '请选择可用的目标知识库')
    else if (
      ['writeDoc', 'readDoc', 'metadata'].includes(n.kind) &&
      !sourcesFor(n, l).some((i) => i.id === n.document)
    )
      warn('document', '请选择可用的知识库文档')
    else if (
      n.kind === 'metadata' &&
      (!o.destination ||
        !l.fields?.includes(o.destination) ||
        (scope.catalog && !scope.catalog.fields.some((f) => f.name === o.destination && f.enabled)))
    )
      warn('destination', '请重新选择元数据字段')
  }
  if (n.kind === 'convert' && toolMode(n) === '替换文本' && !o.setting)
    warn('setting', '请填写待替换文本')
  if (n.kind === 'updateVar' && !g.variables?.some((v) => v.id === o.destination))
    warn('destination', '请选择流程变量')
  if (n.kind === 'defineVar' && !o.extra?.trim()) warn('extra', '请输入变量初始值')
  if (notices.includes(n.kind) && !o.destination?.trim()) warn('destination', '请选择模拟接收方')
  if (n.kind === 'mail' && !o.extra?.trim()) warn('extra', '请输入邮件主题')
  if (
    ['loop', 'retrieve', 'exportFile', 'qa'].includes(n.kind) &&
    (!Number.isInteger(o.limit ?? 10) || (o.limit ?? 10) < 1 || (o.limit ?? 10) > 100)
  )
    warn('limit', '数量须为 1–100 的整数')
}
type Value = Output[string] | undefined
export function values(v: Value) {
  return Array.isArray(v)
    ? v.map((i) => (typeof i === 'string' ? i : i.text))
    : String(v ?? '').split('\n')
}
export function runTool(
  n: Node,
  up: Value,
  param: Value,
  libs: LibraryView[],
  file: string,
  sourceText: string,
  parents: Result[],
  vars: Map<string, string>,
): Output {
  const o = n.options,
    k = n.kind,
    mode = toolMode(n),
    arg = n.parameter ? values(param).join('\n') : optionValue(n),
    limit = o.limit ?? 10
  const lines = values(
      ['文件', 'MD 文件', 'JSON 文件'].includes(n.input?.type ?? '') ? sourceText : up,
    ),
    text = lines.join('\n').slice(0, 32000),
    title = file.replace(/\.[^.]+$/, '')
  const l = librariesFor(n, libs).find((lib) => lib.id === n.target)
  const docs = sourcesFor(n, l),
    doc = docs.find((i) => i.id === n.document)
  const destination = l?.name + ' / ' + (doc?.name || title)
  switch (k) {
    case 'createEntry':
      return { destination: l?.name + ' / ' + arg, title: arg, 预览: '拟创建' + mode }
    case 'fileWrite':
      return { destination, title, 预览: '已准备文件映射，不写入' }
    case 'normalize': {
      let content = text
      if (mode !== '仅计量单位')
        content = content.replace(
          /(\d{4})年(\d{1,2})月(\d{1,2})日/g,
          (_, y, m, d) => y + '-' + m.padStart(2, '0') + '-' + d.padStart(2, '0'),
        )
      if (mode !== '仅日期') content = content.replace(/千克/g, 'kg').replace(/公里/g, 'km')
      return { text: content, changes: content === text ? [] : [mode] }
    }
    case 'qa': {
      const labels = lines
        .filter(Boolean)
        .slice(0, limit)
        .map(
          (t, i) => (mode === '事实问答' ? '问题' : '如何操作') + (i + 1) + '？ ' + t.slice(0, 100),
        )
      return { labels, text: labels.join('\n'), score: labels.length ? 90 : 0, model: o.model }
    }
    case 'extract':
    case 'parameters': {
      const fields = Object.fromEntries(
        optionTerms(arg).map((field, i) => [
          field,
          field === '标题' ? title : (lines[i] || text).slice(0, 100),
        ]),
      )
      return {
        json: title + '-' + k + '.json',
        text: JSON.stringify(fields, null, 2),
        model: o.model,
      }
    }
    case 'rules':
      return {
        export: title + (mode === 'JSON' ? '.json' : '.md'),
        text: mode === 'JSON' ? JSON.stringify(lines) : lines.map((t) => '- ' + t).join('\n'),
      }
    case 'llm':
      return { text: arg + '\n样例摘要 · ' + text.slice(0, 150), model: o.model }
    case 'writeDoc':
      return { destination, text: mode + '预览 · ' + text }
    case 'readDoc':
      return {
        title: doc?.name ?? '',
        text: doc
          ? published(doc)?.summary || '文档样例 · ' + doc.name + ' · v' + published(doc)?.n
          : '',
      }
    case 'metadata':
      return { destination, text: o.destination + ' → ' + arg }
    case 'readFile':
      return { title, text: sourceText }
    case 'retrieve': {
      const labels = docs
        .filter((d) => d.name.toLowerCase().includes(arg.trim().toLowerCase()))
        .slice(0, limit)
        .map((d) => d.name)
      return { text: labels.join('\n'), labels, count: labels.length }
    }
    case 'exportFile':
    case 'oss':
      return {
        title,
        url:
          'https://files.example.invalid/' +
          encodeURIComponent(k === 'oss' ? arg : mode) +
          '/' +
          encodeURIComponent(file) +
          (mode === '限时访问' ? '?minutes=' + limit : ''),
      }
    case 'download':
      return { export: arg.split('/').at(-1) || 'demo.pdf', title: arg }
    case 'http':
      return {
        text: JSON.stringify({ method: mode, path: arg, body: o.extra || '', simulated: true }),
        score: 200,
      }
    case 'sql':
      return {
        text: JSON.stringify({
          table: mode,
          description: arg,
          rows: mode === '文档清单' ? ['资料甲', '资料乙'] : ['成功', '失败'],
        }),
        count: 2,
      }
    case 'convert':
      return {
        text:
          mode === '英文转大写'
            ? text.toUpperCase()
            : mode === '英文转小写'
              ? text.toLowerCase()
              : mode === '替换文本'
                ? text.replaceAll(o.setting || '', () => o.extra || '')
                : mode === '转为 JSON'
                  ? JSON.stringify({ text })
                  : text.trim(),
      }
    case 'defineVar':
      return { text: o.extra ?? '', 变量名: arg }
    case 'updateVar':
      vars.set(o.destination!, arg)
      return { text: arg }
    case 'route':
      return { hit: file.toLowerCase().endsWith('.' + mode.toLowerCase()) }
    case 'parallel':
      return { count: 2 }
    case 'join': {
      const rows = parents
        .filter((p) => p.state === '成功')
        .map((p) => String(p.out.text ?? p.out.title ?? JSON.stringify(p.out)))
      return {
        text:
          mode === 'JSON 列表'
            ? JSON.stringify(rows)
            : rows.join(mode === '逗号拼接' ? '，' : '\n'),
        count: rows.length,
      }
    }
    case 'filter':
    case 'loop': {
      const labels =
        k === 'filter'
          ? lines.filter((t) => t.includes(arg) === (mode === '包含'))
          : lines.slice(0, limit).map((t, i) =>
              arg
                .replaceAll('{index}', String(i + 1))
                .replaceAll('{item}', () => t.slice(0, 500))
                .slice(0, 1000),
            )
      return { text: labels.join('\n'), count: labels.length, labels }
    }
    default:
      return notices.includes(k)
        ? {
            text: [titles[k], o.extra, arg].filter(Boolean).join(' · '),
            destination: o.destination || '',
            状态: '本地预览，未发送',
          }
        : {}
  }
}
