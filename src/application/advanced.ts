import { supports, validField } from '../domain/managedFields'
import { catalog, system } from '../domain/system'
import {
  abnormal,
  checkFields,
  qaFields,
  recordText,
  rowError,
  similar,
  sources,
  splitText,
  tables,
  type DataModel,
  type Field,
  type Online,
  type Template,
} from '../domain/advanced'
import {
  available,
  itemLevel,
  libraryLevel,
  members,
  newItem,
  validateDraft,
  type Config,
  type Item,
  type Library,
} from '../domain/knowledge'
import { beijing, type Upload } from '../domain/documents'
import type { Meta, Role } from '../domain/model'
import type { WriteTable } from '../infra/database'
import { applyDocument, checkName } from './documents'

import { workbook } from '../infra/workbook'
type ImportRow = { key: string; cells: string[] }
export type AdvancedIntent =
  | { op: 'table'; name: string; fields: Field[] }
  | { op: 'rows'; id: string; rows: ImportRow[]; index?: number }
  | { op: 'release'; id: string }
  | { op: 'info'; id: string; values: Record<string, string>; labels?: string[] }
  | { op: 'fields'; names: string[] }
  | { op: 'config'; config: Config }
  | { op: 'map'; names: string[]; fault: boolean }
  | { op: 'connect'; source: string; active: boolean }
  | { op: 'model'; model: DataModel }
  | { op: 'template'; template: Template }
  | { op: 'draft'; id: string; parent: string; content: Online; submit: boolean }
  | { op: 'qaBatch'; parent: string; rows: ImportRow[] }
export type AdvancedCommand = { library: string; revision: number; intent: AdvancedIntent }
export const draftKey = (m: Meta, l: Library, i: Item) => [m.epoch, 'kb', l.id, i.id, 'draft']

export function textUpload(title: string, text: string, l: Library): Upload {
  return {
    name: title,
    file: new File([text], title + '.txt', { type: 'text/plain' }),
    path: [],
    text,
    parts: splitText(text, l.config),
    note: '在线提交',
    start: '',
    end: '',
  }
}
function applySettings(l: Library, x: AdvancedIntent, m: Meta, who: Role) {
  if (libraryLevel(l, who) < 5) throw Error('需要管理权限')
  switch (x.op) {
    case 'fields': {
      if (
        new Set(x.names).size !== x.names.length ||
        x.names.some(
          (n) =>
            !l.fields?.includes(n) &&
            !catalog(system(m)).fields.some((f) => f.name === n && supports(f, l.type)),
        ) ||
        !x.names.includes('来源说明')
      )
        throw Error('请选择不重复的可用字段')
      for (const i of l.items)
        for (const name of l.fields ?? []) if (!x.names.includes(name)) delete i.attributes?.[name]
      l.fields = x.names
      return '元数据字段已更新'
    }
    case 'config': {
      if (!l.config || l.type === '数据库直连') throw Error('当前库无解析配置')
      const issue = Object.values(
        validateDraft({ ...l, config: x.config }, m.knowledge.categories, catalog(system(m))),
      )[0]
      if (issue) throw Error(issue)
      if (!['语义分块', '固定长度'].includes(x.config.chunk)) {
        delete x.config.length
        delete x.config.overlap
      }
      if (x.config.chunk !== '分隔符') delete x.config.separator
      ;(l.configHistory ??= []).push(l.config)
      l.config = x.config
      return '解析配置已保存，仅作用于新提交'
    }
    case 'connect': {
      if (l.type !== '数据库直连' || !sources.slice(0, 2).includes(x.source))
        throw Error('该源不可用')
      l.connection = { active: x.active, source: x.source, models: l.connection?.models ?? [] }
      return x.active ? '模拟源已连接' : '已停用数据源'
    }
    case 'model': {
      const db = l.connection,
        model = x.model,
        table = tables.find((t) => t.name === model.table)
      model.name = model.name.trim()
      if (
        l.type !== '数据库直连' ||
        !db?.active ||
        db.source !== model.source ||
        !table ||
        !model.columns.length ||
        model.columns.some((c) => !table.columns.includes(c))
      )
        throw Error('请核对数据源、表和开放字段')
      if (!model.name || db.models.some((d) => d.source === db.source && d.name === model.name))
        throw Error('模型名称为空或已存在')
      db.models.push(model)
      return '已创建模型'
    }
    case 'map': {
      const nodes = l.nodes?.filter((n) => x.names.includes(n.name)) ?? []
      if (!nodes.length || nodes.length !== x.names.length || nodes.some((n) => !abnormal(n)))
        throw Error('节点状态已变化，请刷新')
      const batch = crypto.randomUUID()
      l.mapBatch = batch
      nodes.forEach((n, index) =>
        Object.assign(n, {
          actor: who,
          batch,
          attempts: n.attempts + 1,
          state: '等待处理',
          reason: undefined,
          fail: x.fault && index === 0,
          due: Date.now() + 400,
        }),
      )
      return '已提交 ' + nodes.length + ' 个节点'
    }
    default:
      throw Error('不支持此操作')
  }
}
// QA 批次仅新增。允许先前几行完成发布后继续修复，提交时会重新检查父目录、重名和权限。
function revisionConflict(cmd: AdvancedCommand, l: Library) {
  return cmd.intent.op !== 'qaBatch' && l.revision !== cmd.revision
}
export async function applyAdvanced(m: Meta, t: WriteTable, who: Role, cmd: AdvancedCommand) {
  const l = m.knowledge.libraries.find((l) => l.id === cmd.library)
  if (!l || l.state !== '使用中' || libraryLevel(l, who) < 4) throw Error('无编辑权限')
  if (revisionConflict(cmd, l)) throw Error('内容已更新，已保留当前输入，请重新打开核对')
  const x = cmd.intent,
    now = beijing(),
    day = now.slice(0, 10),
    editor = members[who as keyof typeof members][0]
  const item = 'id' in x ? l.items.find((i) => i.id === x.id) : undefined
  if (item && (!available(l, item) || itemLevel(l, item, who) < 4)) throw Error('资料不可编辑')
  const upload = (parent: string, files: Upload[], target?: string) =>
    applyDocument(m, t, who, {
      library: l.id,
      revision: l.revision,
      intent: { op: 'upload', parent, files, target },
    })
  let message = '已保存'
  switch (x.op) {
    case 'table': {
      const issue = checkFields(x.fields),
        name = x.name.trim()
      if (l.type !== '结构化知识库' || !name || issue) throw Error(issue || '请填写表名')
      checkName(l, '0', name)
      const i = newItem(crypto.randomUUID(), name, '0', day, editor, 'table')
      i.table = { fields: x.fields, rows: [], version: 0, imported: [] }
      i.process = '草稿'
      i.createdBy = who
      l.items.unshift(i)
      break
    }
    case 'rows':
    case 'release': {
      const sheet = item?.table
      if (!sheet || !item) throw Error('结构表不存在')
      if (x.op === 'release') {
        sheet.live = structuredClone(sheet.rows)
        sheet.version++
        sheet.embedding = l.config?.embedding
        item.body = sheet.live.map((row) => recordText(sheet, row)).join('\n')
        item.process = '处理完成'
        message = '已发布 v' + sheet.version
      } else {
        for (const row of x.rows) {
          if (sheet.imported.includes(row.key)) continue
          const err = rowError(sheet.fields, row.cells)
          if (err) throw Error(err)
          const key = sheet.fields.findIndex((f) => f.name === '编号')
          if (
            key >= 0 &&
            row.cells[key].trim() &&
            sheet.rows.some((r, n) => n !== x.index && r[key].trim() === row.cells[key].trim())
          )
            throw Error('编号已存在')
          if (x.index !== undefined) {
            if (!sheet.rows[x.index]) throw Error('行不存在')
            sheet.rows[x.index] = row.cells
          } else sheet.rows.push(row.cells)
          sheet.imported.push(row.key)
        }
        item.process = '草稿'
      }
      item.updated = day
      item.editor = editor
      break
    }
    case 'info': {
      if (!item || item.kind === 'folder') throw Error('无法设置元数据')
      if (x.labels) item.labels = [...new Set(x.labels.map((s) => s.trim()).filter(Boolean))]
      for (const [field, text] of Object.entries(x.values)) {
        const value = text.trim()
        if (
          !l.fields?.includes(field) ||
          (!validField(
            catalog(system(m)).fields.find((f) => f.name === field),
            value,
          ) &&
            item.attributes?.[field] !== value)
        )
          throw Error('请检查字段、日期或文本长度（最多 200 字）')
        if (field === '来源说明') item.metadata = value
        else (item.attributes ??= {})[field] = value
      }
      break
    }
    case 'template': {
      if (l.type !== '通用知识库' || !x.template.title.trim() || !x.template.text.trim())
        throw Error('请填写模板名与内容')
      const list = (l.templates ??= [])
      if (list.some((t) => t.title === x.template.title)) throw Error('模板名重复')
      list.push(x.template)
      break
    }
    case 'qaBatch': {
      if (l.type !== '通用知识库') throw Error('仅支持通用库')
      const keys = (l.qaBatches ??= [])
      const files: Upload[] = []
      for (const row of x.rows) {
        if (keys.includes(row.key)) continue
        const err = rowError(qaFields, row.cells, true)
        if (err) throw Error(err)
        files.push({
          ...textUpload(row.cells[0], row.cells[2], l),
          similar: similar(row.cells[1]),
          note: '批量导入 QA 对',
        })
        keys.push(row.key)
      }
      if (files.length) return upload(x.parent, files)
      return '该批次已导入'
    }
    case 'draft': {
      if (
        !item &&
        x.content.template &&
        !catalog(system(m)).templates.some(
          (t) => t.id === x.content.template?.id && t.version === x.content.template.version,
        )
      )
        throw Error('模板已失效，请重新选择')
      const d = x.content,
        name = d.title.trim()
      if (l.type !== '通用知识库' || !name || name.length > 1000) throw Error('请填写有效标题')
      if (
        x.parent !== '0' &&
        !l.items.some(
          (p) =>
            p.id === x.parent &&
            p.kind === 'folder' &&
            available(l, p) &&
            itemLevel(l, p, who) >= 4,
        )
      )
        throw Error('目录不可写')
      if (item && (!item.online || item.parent !== x.parent || item.versions?.at(-1)?.due))
        throw Error('暂不可编辑')
      checkName(l, x.parent, name, item)
      const i = item ?? newItem(x.id, name, x.parent, day, editor, 'file')
      if (!item) {
        i.online = d.grid ? 'sheet' : 'text'
        i.versions = []
        i.createdBy = who
        l.items.unshift(i)
      }
      const text = d.grid ? d.grid.map((row) => row.join('\t')).join('\n') : d.text
      if (!i.versions?.length) {
        i.name = name
        i.process = '草稿'
      }
      i.saved = new Date().toISOString()
      i.updated = day
      i.editor = editor
      await t('versions').put({ ...d, title: name }, draftKey(m, l, i))
      if (x.submit) {
        if (!text.trim()) throw Error('正文为空，无法提交')
        return upload(
          x.parent,
          [
            {
              ...textUpload(name, text, l),
              ...(d.grid ? { file: workbook(name, d.grid) } : {}),
              start: i.start,
              end: i.end,
            },
          ],
          i.id,
        )
      }
      message = '草稿已保存'
      break
    }
    default:
      message = applySettings(l, x, m, who)
  }
  if (x.op !== 'map') {
    l.revision++
    m.knowledge.accessRevision++
    l.events.unshift(message + ' · ' + now)
  }
  return message
}
