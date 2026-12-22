import type { Catalog } from './system'
import { validPrincipal, participants, hasDirectory } from './permissions'
import type { Role } from './model'
import {
  available,
  ancestors,
  libraryLevel,
  itemLevel,
  makeLibrary,
  newItem,
  members,
  validateDraft,
  tags,
  scopes,
  types,
  widgets,
  grids,
  charCount,
  type Knowledge,
  type Draft,
  type Layout,
  type Grants,
  type Library,
} from './knowledge'
export type Intent =
  | { op: 'follow'; value: boolean }
  | {
      op: 'archive' | 'delete' | 'restore' | 'finish' | 'sync'
      item?: string
      destination?: string
    }
  | { op: 'folder'; parent: string; name: string; key: string }
  | { op: 'rename'; item: string; name: string }
  | { op: 'access'; item?: string; grants: Grants; scope: Draft['scope']; external: boolean }
  | { op: 'layout'; layout: Layout[] }
  | { op: 'describe'; name: string; intro: string; category: string; tags: string[] }
export type KnowledgeCommand =
  | { op: 'category'; name: string }
  | { op: 'create'; id: string; draft: Draft }
  | { op: 'change'; id: string; revision: number; intent: Intent }
function validateGrants(grants: Grants, owner: Role, source: object) {
  for (const [id, n] of Object.entries(grants)) {
    if (
      (!validPrincipal(source, id) &&
        (!Object.hasOwn(members, id) || (id === 'team' && hasDirectory(source)))) ||
      id === owner ||
      !Number.isInteger(n) ||
      n < 1 ||
      n > 5
    )
      throw Error('协作者或角色无效')
  }
}
export function layoutError(rows: Layout[]) {
  if (!rows.length) return '至少保留一个布局'
  const seen = new Set<string>()
  for (const row of rows) {
    if (
      !grids[row.style] ||
      row.columns.length !== grids[row.style].split(' ').length ||
      !row.columns.flat().length
    )
      return '请在空布局中添加组件或移除布局'
    for (const w of row.columns.flat()) {
      if (seen.has(w.kind)) return '主页组件不能重复添加'
      seen.add(w.kind)
      if (!widgets.includes(w.kind) || !w.title.trim() || charCount(w.title.trim()) > 32)
        return '组件标题须为 1–32 个字符'
      if (!Number.isInteger(w.limit) || w.limit < 1 || w.limit > 50)
        return '展示数量须为 1–50 的整数'
    }
  }
  return ''
}
function change(
  lib: Library,
  who: Role,
  x: Intent,
  day: string,
  categories: string[],
  options?: Catalog,
) {
  const item = 'item' in x && x.item ? lib.items.find((i) => i.id === x.item) : undefined
  if ('item' in x && x.item && !item) throw Error('对象已失效')
  const level = item ? itemLevel(lib, item, who) : libraryLevel(lib, who)
  const edit = x.op === 'rename' || x.op === 'folder'
  if (level < (edit ? 4 : 5)) throw Error('管理或编辑权限不足')
  if (x.op === 'restore') {
    const target = item ?? lib
    if (target.state === '使用中') throw Error('当前对象已恢复')
    if (item) {
      const dest = x.destination ?? item.parent
      if (
        lib.items.some(
          (i) => i !== item && i.parent === dest && i.name === item.name && i.state !== '已删除',
        )
      )
        throw Error('目标目录已有同名项，请先重命名')
      if (dest !== '0') {
        const dir = lib.items.find((i) => i.id === dest && i.kind === 'folder')
        if (!dir || !available(lib, dir) || itemLevel(lib, dir, who) < 4)
          throw Error('请选择可写的使用中目录')
      }
      item.parent = dest
    }
    target.state = '使用中'
    return '已恢复'
  }
  if (lib.state !== '使用中' || (item && !available(lib, item)))
    throw Error('对象已停用或上级不可用')
  switch (x.op) {
    case 'archive':
    case 'delete':
      if (!item && lib.personal) throw Error('个人知识库不可归档或删除')
      if (lib.task) throw Error('存在进行中的同步任务，请先结束任务')
      if (
        lib.items.some(
          (i) =>
            i.versions?.at(-1)?.due &&
            (!item || item === i || ancestors(lib, i.parent)?.includes(item)),
        )
      )
        throw Error('请先结束进行中的文档任务')
      if (item) item.state = x.op === 'archive' ? '已归档' : '已删除'
      else lib.state = x.op === 'archive' ? '已归档' : '已删除'
      return x.op === 'archive' ? '已归档' : '已移入回收站'
    case 'folder':
    case 'rename': {
      const parent = x.op === 'folder' ? x.parent : item!.parent
      if (x.op === 'folder' && parent !== '0') {
        const dir = lib.items.find((i) => i.id === parent && i.kind === 'folder')
        if (!dir || !available(lib, dir) || itemLevel(lib, dir, who) < 4)
          throw Error('无法写入此目录')
      }
      const name = x.name.trim()
      const max = item?.kind === 'file' ? 1000 : 100
      if (!name || charCount(name) > max) throw Error('请输入 1–' + max + ' 个字符')
      if (
        lib.items.some(
          (i) => i !== item && i.parent === parent && i.name === name && i.state !== '已删除',
        )
      )
        throw Error('当前目录已有同名项')
      if (x.op === 'folder') {
        if (lib.items.some((i) => i.id === x.key)) throw Error('目录已创建')
        lib.items.push(newItem(x.key, name, parent, day, members[who as keyof typeof members][0]))
        return '已创建文件夹'
      }
      item!.name = name
      for (const version of item!.versions ?? [])
        if (version.n === item!.published || version === item!.versions?.at(-1))
          version.title = name
      item!.updated = day
      item!.editor = members[who as keyof typeof members][0]
      return '已重命名'
    }
    case 'access': {
      const target = item ?? lib
      if (!item && lib.personal) throw Error('个人库不开放协作')
      validateGrants(x.grants, lib.owner, lib)
      if (x.grants[who] !== target.grants[who]) throw Error('不能更改自己的角色')
      if (item) {
        for (const [id, n] of Object.entries(x.grants)) {
          if (n === item.grants[id]) continue
          const users = participants(lib, id) ?? [id === 'team' ? 'b' : id]
          if (users.some((r) => n > libraryLevel(lib, r as Role)))
            throw Error('直接授权不能超过库级权限，请先核对库成员')
        }
      }
      if (!item) {
        if (!scopes.includes(x.scope)) throw Error('范围无效')
        lib.scope = x.scope
        lib.external = x.external
      }
      target.grants = x.grants
      return '权限已保存'
    }
    case 'describe': {
      const errors = validateDraft({ ...lib, ...x }, categories, options)
      if (Object.keys(errors).length) throw Error(Object.values(errors)[0])
      lib.name = x.name.trim()
      lib.intro = x.intro
      lib.category = x.category
      lib.tags = [
        ...new Set(
          x.tags.filter(
            (t) =>
              lib.tags.includes(t) ||
              (options ? options.tags.some((d) => d.enabled && d.value === t) : tags.includes(t)),
          ),
        ),
      ]
      return '已更新基础配置'
    }
    case 'layout': {
      const error = layoutError(x.layout)
      if (error) throw Error(error)
      lib.layout = x.layout
      return '主页已发布'
    }
    case 'sync':
      if (!lib.source || lib.task) throw Error('无可用数据源或已有同步任务')
      lib.task = '同步 · ' + lib.source
      return '已创建模拟同步任务'
    case 'finish':
      if (!lib.task) throw Error('没有进行中的任务')
      delete lib.task
      return '模拟同步已完成'
    default:
      throw Error('无效操作')
  }
}
export function applyKnowledge(
  k: Knowledge,
  who: Role,
  cmd: KnowledgeCommand,
  now: string,
  options?: Catalog,
  limit = 10,
) {
  if (cmd.op === 'change') {
    const lib = k.libraries.find((l) => l.id === cmd.id)
    const x = cmd.intent
    if (!lib || libraryLevel(lib, who) < 2) throw Error('资料暂不可访问')
    if (x.op === 'follow') {
      if (lib.state !== '使用中') throw Error('知识库不可用')
      const set = new Set(k.following[who])
      const times = (k.followTimes ??= {})
      const own = (times[who] ??= {})
      if (x.value && !set.has(lib.id)) own[lib.id] = now
      if (!x.value) delete own[lib.id]
      if (x.value) set.add(lib.id)
      else set.delete(lib.id)
      k.following[who] = [...set]
      return x.value ? '已关注' : '已取消关注'
    }
    if (cmd.revision !== lib.revision) throw Error('内容已更新，请重新载入后核对')
    const message = change(lib, who, x, now.slice(0, 10), k.categories, options)
    lib.revision++
    if (!['layout', 'sync', 'finish'].includes(x.op)) k.accessRevision++
    lib.events.unshift(message + ' · ' + now)
    return message
  }
  if (who !== 'a') throw Error('无建库或分类维护权限')
  if (cmd.op === 'category') {
    const name = cmd.name.trim()
    if (!name || charCount(name) > 50) throw Error('分类名称须为 1–50 个字符')
    if (k.categories.some((c) => c.toLowerCase() === name.toLowerCase()))
      throw Error('同级分类名称重复')
    k.categories.push(name)
    return '分类已创建'
  }
  if (k.libraries.some((l) => l.id === cmd.id)) throw Error('知识库已创建')
  const d = cmd.draft
  const error = Object.values(validateDraft(d, k.categories, options))[0]
  if (error) throw Error(error)
  validateGrants(d.grants, who, k)
  const config = d.type === types[1] ? undefined : { ...d.config! }
  if (config) {
    if (!['语义分块', '固定长度'].includes(config.chunk)) {
      delete config.length
      delete config.overlap
    }
    if (config.chunk !== '分隔符') delete config.separator
  }
  const library = makeLibrary(
    cmd.id,
    who,
    {
      ...d,
      config,
      tags: d.tags.filter((t) =>
        options ? options.tags.some((x) => x.enabled && x.value === t) : tags.includes(t),
      ),
      name: d.name.trim(),
    },
    now,
  )
  library.limitGB = limit
  k.libraries.push(library)
  return '知识库已创建'
}
