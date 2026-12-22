import { office, applyManagement, type Management, type ManagementChange } from './management'
import type { Meta, Role } from './model'
import { roles } from './model'
import { beijing, sizeOf, MB } from './documents'
import { charCount, models as embeddings, strategies, tags, type Library } from './knowledge'
import { templates, validateConfig, defaults } from './agents'
import { bindingName, ruleError, type Rule, type AdmissionPlan } from './admissionRules'
import { authorized, scopeOf } from './permissions'
export const kinds = ['大语言', 'Embedding', '重排序'] as const
export type Model = {
  id: string
  code: string
  name: string
  note: string
  kind: (typeof kinds)[number]
  builtin: boolean
  enabled: boolean
  location: string
  dimension: number
  instance: string
  params: string
}
export const formats = [
  'PDF',
  'Word',
  'Excel',
  'PPT',
  'TXT',
  'Markdown',
  'HTML',
  'CSV',
  '图片',
  '视频',
  '音频',
]
export const immutable = ['TXT', 'Markdown']
export type Strategy = {
  id: string
  name: string
  note: string
  version: number
  at: string
  mapping: Record<string, string>
  params: Record<string, string>
}
export type Engine = { id: string; format: string; name: string; enabled: boolean }
export type Prompt = {
  source?: string
  model: string
  vision: string
  strategy: string
  prompt: string
  reply: string
  mode: string
  assist: boolean
  version: number
}
export type Word = {
  id: string
  name: string
  reply: string
  input: boolean
  web: boolean
  enabled: boolean
}
export type Dict = {
  id: string
  key: string
  name: string
  type: string
  value: string
  note: string
  enabled: boolean
  at: string
}
export type Terms = {
  id: string
  type: string
  name: string
  enabled: boolean
  version: number
  rows: { word: string; detail: string }[]
}
export type Brand = { name: string; slogan: string; logo: string; copyright: string }
export type System = {
  office?: Management
  rev: number
  brand: Brand
  rules: Rule[]
  plans: AdmissionPlan[]
  models: Model[]
  engines: Engine[]
  strategies: Strategy[]
  limit: number
  prompts: Prompt[]
  words: Word[]
  dictionary: Dict[]
  terms: Terms[]
}
export function initialSystem(): System {
  const engines = formats
    .slice(0, 8)
    .map((format) => ({ id: 'local-' + format, format, name: format + ' 标准解析', enabled: true }))
  return {
    rev: 1,
    brand: { name: 'AIS', slogan: '', logo: '', copyright: '' },
    limit: 10,
    rules: [
      {
        id: 'r1',
        name: '文件大小检查',
        field: '文件大小',
        attribute: '',
        op: '大于',
        values: ['10485760'],
        enabled: true,
        note: '超过 10 MB 需复核',
        version: 1,
      },
      {
        id: 'r2',
        name: '文件名检查',
        field: '文件名',
        attribute: '',
        op: '包含',
        values: ['禁止入库'],
        enabled: true,
        note: '拦截指定标题',
        version: 1,
      },
    ],
    plans: [],
    models: [
      'Local-Chat',
      'Local-Plus',
      '通用文本模型',
      '长文本模型',
      ...embeddings,
      'Local-Rank',
    ].map((name, i) => ({
      name,
      id: 'm' + i,
      code: name.split(' · ')[0],
      kind: i < 4 ? '大语言' : i < 6 ? 'Embedding' : '重排序',
      dimension: i === 4 ? 1024 : i === 5 ? 512 : 0,
      builtin: true,
      enabled: true,
      note: '内置演示模型',
      instance: '本地模拟',
      location: '本地',
      params: '{}',
    })),
    engines,
    strategies: strategies.map((name, i) => ({
      id: 's' + i,
      name,
      note: '适用于常用办公文档',
      at: '2026-12-15 12:00',
      version: 1,
      mapping: Object.fromEntries(engines.map((e) => [e.format, e.id])),
      params: {},
    })),
    prompts: [
      {
        version: 1,
        prompt: templates[0],
        model: 'Local-Chat',
        vision: 'Local-Plus',
        strategy: strategies[0],
        reply: '',
        mode: '默认回复',
        assist: false,
      },
    ],
    words: [],
    terms: [],
    dictionary: tags.map((name, i) => ({
      id: 'tag' + i,
      type: '业务标签',
      key: 'tag-' + i,
      name,
      value: name,
      enabled: true,
      at: '2026-12-15 12:00',
      note: '知识库标签',
    })),
  }
}
export function system(m: Meta) {
  return (m.system ??= initialSystem())
}
export const modelValue = (x: Model) => (x.builtin ? x.name : x.code)
export const strategyValue = (x: Strategy) =>
  x.version === 1 && ['s0', 's1'].includes(x.id) ? x.name : x.name + ' · v' + x.version
export const coverage = (x: Strategy, engines: Engine[]) =>
  formats.filter((f) => engines.some((e) => e.id === x.mapping[f] && e.enabled && e.format === f))
export const quota = (l: Pick<Library, 'personal' | 'limitGB'>) =>
  l.limitGB ?? (l.personal ? 1 : 10)
export const used = (l: Library) =>
  l.items.reduce((n, i) => n + sizeOf(i), 0) + (l.sampleMB ?? 0) * MB
export function catalog(s: System) {
  const o = office(s)
  const pick = (k: Model['kind']) =>
    s.models.filter((x) => x.enabled && x.kind === k).map(modelValue)
  return {
    llm: pick('大语言'),
    embedding: pick('Embedding'),
    rank: pick('重排序'),
    strategies: s.strategies.map(strategyValue),
    plans: s.plans
      .filter((p) => !p.draft && p.enabled)
      .map((p) => ({
        name: bindingName(p),
        count: p.rules.length,
        manual: p.rules.some((x) => x.action === '人工复核'),
      })),
    fields: o.fields,
    labels: o.tags.map(({ id, name, enabled, scopes }) => ({ id, name, enabled, scopes })),
    prompts: o.prompt
      .filter((v) => v.enabled)
      .map(({ id, title, text, version }) => ({ id, title, text, version })),
    templates: o.template
      .filter((v) => v.enabled)
      .map(({ id, title, text, category, version }) => ({ id, title, text, category, version })),
    tags: s.dictionary
      .filter((x) => x.type === '业务标签')
      .map(({ name, value, enabled }) => ({ name, value, enabled }))
      .concat(
        o.tags.map((t) => ({
          value: t.id,
          name: t.name,
          enabled: t.enabled && t.scopes.includes('知识库'),
        })),
      ),
    defaultStrategy: s.prompts.at(-1)!.strategy,
  }
}
export type Catalog = ReturnType<typeof catalog>
export function references(m: Meta, x: Model) {
  const key = modelValue(x)
  const libs = m.knowledge.libraries.filter((l) =>
    x.kind === '大语言'
      ? l.config?.model === key
      : x.kind === 'Embedding' && l.config?.embedding === key,
  ).length
  const apps = (m.agents ?? []).filter(
    (a) =>
      !a.deleted &&
      [a.draft, a.versions.at(-1)?.config].some(
        (c) =>
          c &&
          (x.kind === '大语言'
            ? c.model === key
            : x.kind === '重排序' && c.rerank && c.rankModel === key),
      ),
  ).length
  const flows = (m.studio?.flows ?? []).filter((f) =>
    [f.draft, f.history.at(-1)?.graph].some((g) =>
      g?.nodes.some((n) => {
        const o = n.options
        return n.kind === 'clean' && o.mode === '内容审核' && x.kind === 'Embedding'
          ? o.embedding === x.code
          : (n.kind === 'label' ||
              (n.kind === 'clean' && o.mode === '内容审核') ||
              (n.kind === 'verify' && o.flags.includes('合规'))) &&
              x.kind === '大语言' &&
              o.model === key
      }),
    ),
  ).length
  const p = system(m).prompts.at(-1)!
  const global = Number(x.kind === '大语言' && [p.model, p.vision].includes(key))
  return { libs, apps, flows, global, total: libs + flows + apps + global }
}
export function dictionaryRefs(m: Meta, x: Dict) {
  const count =
    x.type === '业务标签' ? m.knowledge.libraries.filter((l) => l.tags.includes(x.value)).length : 0
  return (
    count + system(m).rules.filter((r) => r.field === x.type && r.values.includes(x.value)).length
  )
}
export function settingsView(m: Meta, can: (id: string, scope?: string) => boolean) {
  const s = system(m)
  return {
    rev: s.rev,
    brand: s.brand,
    limit: can('kl-space') ? s.limit : 0,
    models: can('model') ? s.models.map((x) => ({ ...x, refs: references(m, x) })) : [],
    rules: can('admission') ? s.rules : [],
    plans: can('admission') ? s.plans : [],
    strategies: can('strategy')
      ? s.strategies.map((x) => ({
          ...x,
          bound: m.knowledge.libraries.filter((l) => l.config?.strategy === strategyValue(x))
            .length,
        }))
      : [],
    engines: can('strategy') ? s.engines : [],
    prompts: can('global-prompt') ? s.prompts : [],
    words: can('sensitive') ? s.words : [],
    dictionary: can('dictionary')
      ? s.dictionary.map((x) => ({ ...x, refs: dictionaryRefs(m, x) }))
      : [],
    terms: can('termBase') ? s.terms : [],
    libraries: can('kl-space')
      ? m.knowledge.libraries
          .filter((l) => can('kl-space', scopeOf(l.id)))
          .map((l) => ({
            id: l.id,
            name: l.name,
            creator: roles[l.creator ?? l.owner],
            type: l.personal ? '个人知识库' : l.type,
            created: l.created,
            limit: quota(l),
            used: used(l),
            sample: l.sampleMB ?? 0,
          }))
      : [],
  }
}
export const keyOf = (s: string) => s.trim().toLowerCase()
export function aliases(text: string) {
  return [
    ...new Set(
      text
        .split(/[,，、\n]/)
        .map(keyOf)
        .filter(Boolean),
    ),
  ]
}
export function termError(t: Terms) {
  if (!t.name.trim() || !['行业', '同义词库'].includes(t.type) || !t.rows.length)
    return '请填写名称、类型和术语'
  const terms = new Set<string>()
  for (const [n, row] of t.rows.entries()) {
    const word = keyOf(row.word)
    const list = t.type === '行业' ? [] : aliases(row.detail)
    if (!word || !row.detail.trim() || (t.type !== '行业' && !list.length))
      return '第 ' + (n + 1) + ' 行请填写完整'
    for (const v of [word, ...list]) {
      if (terms.has(v)) return '第 ' + (n + 1) + ' 行冲突 · ' + v
      terms.add(v)
    }
  }
  return ''
}
export function lookup(t: Terms, raw: string) {
  if (!t.enabled) return
  return t.rows.find(
    (row) =>
      keyOf(row.word) === keyOf(raw) ||
      (t.type === '同义词库' && aliases(row.detail).includes(keyOf(raw))),
  )?.word
}
export function sensitiveHit(m: Meta, text: string) {
  const hits = m.system?.words.filter((w) => w.enabled && keyOf(text).includes(keyOf(w.name))) ?? []
  return hits.find((w) => w.input) ?? hits.find((w) => w.web)
}
export type Change =
  | { op: 'management'; value: ManagementChange }
  | { op: 'brand'; value: Brand }
  | { op: 'rule'; value: Rule }
  | { op: 'plan'; value: AdmissionPlan }
  | { op: 'model'; value: Model }
  | { op: 'engine'; value: Engine }
  | { op: 'strategy'; value: Strategy }
  | { op: 'limit'; ids: string[]; value: number }
  | { op: 'sample'; mb: number }
  | { op: 'prompt'; value: Prompt }
  | { op: 'words'; values: Word[] }
  | { op: 'dict'; value: Dict }
  | { op: 'terms'; value: Terms }
  | { op: 'delete'; list: 'models' | 'dictionary' | 'words' | 'terms' | 'rules'; ids: string[] }
export type SystemCommand = { revision: number; attempt: string; change: Change }
const sections = {
  brand: 'system',
  rule: 'admission',
  plan: 'admission',
  model: 'model',
  engine: 'strategy',
  strategy: 'strategy',
  limit: 'kl-space',
  sample: 'kl-space',
  prompt: 'global-prompt',
  words: 'sensitive',
  dict: 'dictionary',
  terms: 'termBase',
}
export function applySystem(m: Meta, role: Role, cmd: SystemCommand) {
  const s = system(m),
    c = cmd.change
  function checkTags(rule: Rule) {
    if (rule.field === '元数据') {
      const f = office(s).fields.find((f) => f.name === rule.attribute && f.enabled)
      if (
        !f ||
        (rule.kind ?? (rule.attribute === '生效日期' ? '日期' : '文本')) !== f.kind ||
        (f.kind === '枚举' && rule.values.some((x) => !f.values.includes(x)))
      )
        throw Error('元数据已失效，请重选')
    }
    if (
      rule.field === '业务标签' &&
      rule.values.some((v) => !catalog(s).tags.some((d) => d.enabled && d.value === v))
    )
      throw Error('请重选有效标签')
  }
  if (cmd.revision !== s.rev) throw Error('配置已更新，请对照最新值后重载')
  const page =
    c.op === 'management'
      ? c.value.page
      : c.op === 'delete'
        ? {
            models: 'model',
            dictionary: 'dictionary',
            words: 'sensitive',
            terms: 'termBase',
            rules: 'admission',
          }[c.list]
        : sections[c.op]
  function check(action: string, scope?: string) {
    if (!m.directory || !authorized(m.directory, role, page, action, scope))
      throw Error('无权执行此操作')
  }
  function save<T extends { id: string }>(rows: T[], value: T) {
    if (!value.id) throw Error('缺少标识')
    const pos = rows.findIndex((x) => x.id === value.id)
    check(pos < 0 ? '新增' : '修改')
    if (pos < 0) rows.unshift(value)
    else rows.splice(pos, 1, value)
  }
  const now = beijing().replace('T', ' ')
  function required(name: string, max = 100) {
    const v = name.trim()
    if (!v || charCount(v) > max) throw Error('名称必填且不超过 ' + max + ' 字')
    return v
  }
  switch (c.op) {
    case 'management':
      applyManagement(m, s, role, c.value)
      break
    case 'brand': {
      check('修改')
      const x = c.value
      if (x.logo && !/^data:image\/(png|jpeg|webp);base64,/.test(x.logo))
        throw Error('图片格式无效')
      s.brand = { ...x, name: required(x.name) }
      break
    }
    case 'rule': {
      const x = c.value,
        err = ruleError(
          x,
          office(s).fields.map((f) => f.name),
        )
      if (err) throw Error(err)
      if (x.enabled) checkTags(x)
      x.name = x.name.trim()
      if (s.rules.some((r) => r.id !== x.id && keyOf(r.name) === keyOf(x.name)))
        throw Error('规则名称重复')
      save(s.rules, { ...x, version: 1 + (s.rules.find((r) => r.id === x.id)?.version ?? 0) })
      break
    }
    case 'plan': {
      const p = c.value
      const prior = s.plans.filter((z) => z.id === p.id)
      check(prior.length ? '修改' : '新增')
      const name = required(p.name)
      if (s.plans.some((z) => z.id !== p.id && keyOf(z.name) === keyOf(name)))
        throw Error('策略名称重复')
      const same = prior.find((z) => z.version === p.version)
      if (same && !same.draft && same.enabled !== p.enabled) {
        same.enabled = p.enabled
        break
      }
      if (!p.rules.length || new Set(p.rules.map((b) => b.rule.id)).size !== p.rules.length)
        throw Error('至少选择一条规则且不能重复')
      const rules = p.rules.map((b) => {
        const rule = s.rules.find((r) => r.id === b.rule.id && r.enabled)
        if (!rule || !['自动驳回', '人工复核'].includes(b.action))
          throw Error('请重选启用的规则和命中动作')
        checkTags(rule)
        return { rule: structuredClone(rule), action: b.action }
      })
      s.plans = s.plans.filter((z) => z.id !== p.id || !z.draft)
      s.plans.unshift({
        id: p.id,
        name,
        rules,
        version: Math.max(0, ...prior.filter((z) => !z.draft).map((z) => z.version)) + 1,
        draft: p.draft,
        enabled: !p.draft,
      })
      break
    }
    case 'model': {
      const x = c.value,
        old = s.models.find((v) => v.id === x.id)
      if (old?.builtin) throw Error('内置模型只读')
      const code = required(x.code)
      if (code.includes(' · ')) throw Error('编码不可包含维度分隔符')
      if (!kinds.includes(x.kind) || (old && (old.code !== code || old.kind !== x.kind)))
        throw Error('编码与类型不可变更')
      if (
        s.models.some(
          (v) =>
            v.id !== x.id &&
            v.kind === x.kind &&
            [v.code, modelValue(v)].map(keyOf).includes(keyOf(code)),
        )
      )
        throw Error('同类型模型编码重复')
      if (x.kind === 'Embedding' && (!Number.isInteger(x.dimension) || x.dimension <= 0))
        throw Error('Embedding 维度须为正整数')
      if (charCount(x.note) > 100) throw Error('简介最多 100 字')
      let params
      try {
        params = JSON.parse(x.params || '{}')
      } catch {
        throw Error('额外参数须为 JSON 对象')
      }
      if (!params || typeof params !== 'object' || Array.isArray(params))
        throw Error('额外参数须为 JSON 对象')
      save(s.models, {
        id: x.id,
        name: required(x.name),
        code,
        kind: x.kind,
        enabled: x.enabled,
        builtin: false,
        dimension: x.dimension,
        instance: '本地模拟',
        location: x.location,
        note: x.note,
        params: x.params,
      })
      break
    }
    case 'engine': {
      const x = c.value
      if (
        !formats.includes(x.format) ||
        immutable.includes(x.format) ||
        s.engines.some((e) => e.id === x.id) ||
        x.id.startsWith('local-')
      )
        throw Error('内置引擎只读')
      save(s.engines, { ...x, name: required(x.name) })
      break
    }
    case 'strategy': {
      const x = c.value,
        prior = s.strategies.filter((y) => y.id === x.id)
      check(prior.length ? '修改' : '新增')
      const name = required(x.name, 50)
      if (charCount(x.note) > 150) throw Error('描述最多 150 字')
      if (s.strategies.some((y) => y.id !== x.id && keyOf(y.name) === keyOf(name)))
        throw Error('策略名重复')
      for (const f of formats) {
        const engine = x.mapping[f]
        if (immutable.includes(f) && (engine !== 'local-' + f || x.params[f]))
          throw Error('内置限制项不可修改')
        if (engine && !s.engines.some((e) => e.id === engine && e.enabled && e.format === f))
          throw Error('请为' + f + '重新选择引擎')
      }
      s.strategies.unshift({
        id: x.id,
        name,
        version: prior.length + 1,
        note: x.note,
        mapping: x.mapping,
        params: x.params,
        at: now,
      })
      break
    }
    case 'limit': {
      check('修改')
      const n = c.value
      if (
        !Number.isFinite(n) ||
        n <= 0 ||
        !Number.isSafeInteger(Math.round(n * 1024 * MB)) ||
        n * 1024 * MB < 1
      )
        throw Error('请输入有效的正数上限')
      if (!c.ids.length) s.limit = n
      for (const id of new Set(c.ids)) {
        check('修改', scopeOf(id))
        const l = m.knowledge.libraries.find((l) => l.id === id)
        if (!l || used(l) > n * 1024 * MB) throw Error('上限不能低于已用空间')
        l.limitGB = n
        l.revision++
      }
      break
    }
    case 'sample': {
      check('修改', 'library')
      const l = m.knowledge.libraries.find((l) => l.id === 'personal')
      if (
        !l ||
        ![0, 512].includes(c.mb) ||
        used(l) + (c.mb - (l.sampleMB ?? 0)) * MB > quota(l) * 1024 * MB
      )
        throw Error('剩余空间不足')
      l.sampleMB = c.mb
      l.revision++
      break
    }
    case 'prompt': {
      check('修改')
      const p = c.value,
        options = catalog(s),
        issue = validateConfig(
          { ...defaults(), model: p.model, prompt: p.prompt },
          '参数配置',
          options,
        )
      if (issue) throw Error(issue)
      if (!options.llm.includes(p.vision) || !options.strategies.includes(p.strategy))
        throw Error('请选择可用模型和策略')
      if (p.mode === '自定义回复' && !p.reply.trim()) throw Error('请填写自定义回复')
      if (p.source && !office(s).prompt.some((t) => t.id === p.source)) throw Error('模板已移除')
      s.prompts.push({ ...p, version: s.prompts.length + 1 })
      break
    }
    case 'words': {
      if (!c.values.length) throw Error('没有有效词条')
      const words = [...s.words]
      for (const w of c.values) {
        if (!w.name.trim() || words.some((x) => x.id !== w.id && keyOf(x.name) === keyOf(w.name)))
          throw Error('敏感词必填且不能重复')
        save(words, { ...w, name: w.name.trim() })
      }
      s.words = words
      break
    }
    case 'dict': {
      const x = c.value,
        old = s.dictionary.find((y) => y.id === x.id)
      const type = required(x.type),
        key = required(x.key),
        value = required(x.value)
      if (
        old &&
        dictionaryRefs(m, old) &&
        (type !== old.type || key !== old.key || value !== old.value)
      )
        throw Error('引用中的类型、键和值只读')
      if (
        s.dictionary.some(
          (y) =>
            y.id !== x.id &&
            keyOf(type) === keyOf(y.type) &&
            (keyOf(key) === keyOf(y.key) || keyOf(value) === keyOf(y.value)),
        )
      )
        throw Error('同类型的键或值重复')
      save(s.dictionary, {
        id: x.id,
        type,
        key,
        value,
        name: required(x.name),
        note: x.note,
        enabled: x.enabled,
        at: now,
      })
      break
    }
    case 'terms': {
      const x = c.value,
        err = termError(x)
      if (err) throw Error(err)
      save(s.terms, {
        ...x,
        name: x.name.trim(),
        version: (s.terms.find((v) => v.id === x.id)?.version ?? 0) + 1,
        rows: x.rows.map((row) => ({
          word: row.word.trim(),
          detail: x.type === '行业' ? row.detail.trim() : aliases(row.detail).join('、'),
        })),
      })
      break
    }
    case 'delete': {
      check('删除')
      for (const id of c.ids) {
        const list = s[c.list],
          i = list.findIndex((x) => x.id === id)
        if (i < 0) throw Error('对象不存在')
        const x = list[i]
        if (
          ('builtin' in x && (x.builtin || references(m, x).total)) ||
          ('key' in x && dictionaryRefs(m, x)) ||
          (c.list === 'rules' && s.plans.some((p) => p.rules.some((b) => b.rule.id === id)))
        )
          throw Error('内置或存在依赖，请先替换引用')
        list.splice(i, 1)
      }
      break
    }
  }
  s.rev++
  return '已保存配置 · v' + s.rev
}
