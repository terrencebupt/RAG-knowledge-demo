import { cap, groupsOf } from './permissions'
import { writingTemplate, writingError, type Article, type WritingConfig } from './agentWriting'
import { taskTemplate, taskError, type Task, type TaskConfig } from './agentTasks'
import { beijing } from './documents'
import { charCount } from './knowledge'
import type { Role, Meta } from './model'

export const kinds = ['对话', '任务', '写作'] as const
export type Kind = (typeof kinds)[number]
export const ranks = ['使用者', '维护者', '管理者'] as const
export type Members = Partial<Record<Role | 'team', (typeof ranks)[number]>>
export type Link = {
  title: string
  type: '预设问题' | '授权文档' | '本地页面'
  target: string
  order: number
  at: string
}
export const variables = ['当前时间', '昨天', '明天', '上下文', '用户问题']
export const templates = [
  '请根据{{上下文}}回答{{用户问题}}，并注明依据。',
  '今天是{{当前时间}}。请核对{{上下文}}，分点回答{{用户问题}}。无依据时请说明。',
]
export function defaults(name = '对话智能体', description = '', libraries: string[] = []) {
  return {
    name,
    writing: undefined as WritingConfig | undefined,
    task: undefined as TaskConfig | undefined,
    description,
    avatar: '',
    tags: [] as string[],
    libraries,
    space: false,
    global: undefined as import('./system').Prompt | undefined,
    model: 'Local-Chat',
    creativity: 90,
    diversity: 70,
    rag: true,
    recall: 20,
    limit: 15,
    weight: 0.5,
    near: 0,
    qms: '',
    kms: '',
    rounds: 5,
    aggregate: true,
    rerank: false,
    rankModel: '',
    promptSource: undefined as string | undefined,
    prompt: templates[0],
    welcome: '你好，有什么可以帮你？',
    first: '输入你的问题',
    placeholder: '继续提问',
    signature: '',
    title: '',
    brand: '',
    hint: '回答来自本地模拟，请核对引用原文。',
    color: '#29489A',
    questions: [] as string[],
    links: [] as Link[],
  }
}
export type Config = ReturnType<typeof defaults>
export const sections = ['基础配置', '知识配置', '参数配置', '界面配置', '导航配置'] as const
export type Section = (typeof sections)[number] | '任务配置' | '写作配置'
export function pagesFor(kind: Kind): readonly Section[] {
  if (kind === '写作') return ['基础配置', '写作配置', '知识配置']
  return kind === '任务' ? ['基础配置', '任务配置', '知识配置'] : sections
}
export const fields = {
  写作配置: ['writing'],
  任务配置: ['task'],
  基础配置: ['name', 'description', 'avatar', 'tags'],
  知识配置: ['libraries', 'space'],
  参数配置: [
    'model',
    'creativity',
    'diversity',
    'rag',
    'recall',
    'limit',
    'weight',
    'near',
    'kms',
    'qms',
    'rounds',
    'aggregate',
    'rerank',
    'rankModel',
    'prompt',
    'promptSource',
  ],
  界面配置: [
    'welcome',
    'first',
    'placeholder',
    'signature',
    'title',
    'brand',
    'hint',
    'color',
    'questions',
  ],
  导航配置: ['links'],
} satisfies Record<Section, (keyof Config)[]>
export const theme = {
  welcome: '欢迎语',
  first: '开场输入提示',
  placeholder: '输入占位',
  signature: '签名',
  title: '标题',
  brand: '品牌',
  hint: '辅助文案',
}
export const models = ['Local-Chat', 'Local-Plus']
export const limits = (key: string) => (['title', 'signature'].includes(key) ? 20 : 100)
export const unique = (items: string[]) => [...new Set(items.map((s) => s.trim()).filter(Boolean))]
export const bound = (c: Config) => unique([...c.libraries, ...(c.space ? ['A', 'B'] : [])])
export const validColor = (s: string) => /^#[\da-f]{6}$/i.test(s)
export function validateConfig(c: Config, section: string, options?: import('./system').Catalog) {
  const integer = (n: number, min = 0, max = Number.MAX_SAFE_INTEGER) =>
    Number.isInteger(n) && n >= min && n <= max
  switch (section) {
    case '写作配置':
      return writingError(c.writing)
    case '任务配置':
      return taskError(c.task)
    case '基础配置':
      if (!c.name.trim() || charCount(c.name.trim()) > 100) return '名称须为 1–100 字'
      if (!c.description.trim() || charCount(c.description.trim()) > 200) return '描述须为 1–200 字'
      break
    case '参数配置': {
      if (!(options?.llm ?? models).includes(c.model)) return '模型已停用，请重新选择'
      if (!integer(c.creativity, 0, 100)) return '创造性须为 0–100 的整数'
      if (!integer(c.diversity, 0, 100)) return '多样性须为 0–100 的整数'
      if (!integer(c.recall, 1)) return '召回数量须为正整数'
      if (!integer(c.limit, 1, c.recall)) return '上下文数量须为正整数且不超过召回数量'
      if (!integer(c.near)) return '邻近片数须为非负整数'
      if (!integer(c.rounds)) return '多轮轮次须为非负整数'
      if (typeof c.weight !== 'number' || !(c.weight >= 0 && c.weight <= 1))
        return '混合检索权重范围为 0–1'
      for (const k of ['qms', 'kms'] as const)
        if (!Number.isFinite(Number(c[k]))) return k + ' 须为数值'
      if (c.rerank && !(options?.rank ?? ['Local-Rank']).includes(c.rankModel))
        return '请选择重排模型'
      const rest = c.prompt.replace(/\{\{([^{}]+)\}\}/g, (_, name) =>
        variables.includes(name) ? '' : '未知变量 ' + name,
      )
      if (/[{}]/.test(rest)) return 'Prompt 变量未闭合'
      if (rest.includes('未知变量')) return 'Prompt 含未知变量'
      if (!c.prompt.includes('{{用户问题}}')) return 'Prompt 缺少用户问题'
      if (c.rag && !c.prompt.includes('{{上下文}}')) return 'Prompt 缺少上下文'
      break
    }
    case '界面配置':
      for (const [key, label] of Object.entries(theme))
        if (charCount(c[key as keyof typeof theme]) > limits(key))
          return label + '最多 ' + limits(key) + ' 字'
      if (!validColor(c.color)) return '颜色须为六位十六进制色值，如 #29489A'
      break
    case '导航配置':
      if (c.links.some((x) => !x.title.trim() || !x.target.trim() || !integer(x.order)))
        return '导航标题、目标必填，排序须为非负整数'
  }
  return ''
}
export function expand(prompt: string, q: string, context: string, time: number) {
  const today = beijing(time)
  const values = [
    today.replace('T', ' '),
    beijing(time - 86400000).slice(0, 10),
    beijing(time + 86400000).slice(0, 10),
    context,
    q,
  ]
  return prompt.replace(/\{\{([^{}]+)\}\}/g, (_, key) => values[variables.indexOf(key)] ?? '')
}
export type Source = {
  library: string
  item: string
  v: number
  page: number
  index: number
  quote: string
  title: string
  scope: string
  path: string
  score: number
  summary?: boolean
}
export const categories = ['不准确', '缺失或不完整', '知识缺失', '敏感有害', '其他']
export type Feedback = {
  id: string
  positive: boolean
  categories: string[]
  note: string
  at: number
  updated: number
  revision: number
  status: '无需处理' | '待处理' | '处理中' | '已处理'
  log: string[]
  handler?: Role
}
export type Turn = {
  retrieved?: boolean
  conflict?: boolean
  sessionRevision?: number
  id: string
  user: Role
  thread: string
  question: string
  time: number
  attempt: number
  channel: '调试' | '站内' | 'SDK' | '预览'
  version: number
  appName: string
  debug?: Config
  due: number
  fault: string
  state: '等待中' | '已停止' | '失败' | '已完成'
  answer: string
  answerId?: string
  sources: Source[]
  candidates: Source[]
  context: Source[]
  feedback?: Feedback
}
export type Agent = {
  id: string
  kind: Kind
  owner: Role
  creator?: Role
  created: number
  updated: number
  revision: number
  draft: Config
  versions: { config: Config; by: Role; at: number }[]
  prompts: { text: string; by: Role; at: number }[]
  members: Members
  open: boolean
  sdk: boolean
  deleted?: boolean
  articles?: Article[]
  tasks?: Task[]
  turns: Turn[]
}
export function createAgent(
  id: string,
  kind: Kind,
  owner: Role,
  draft = defaults(kind + '智能体'),
  now = Date.now(),
): Agent {
  if (kind === '写作') draft.writing ??= writingTemplate()
  if (kind === '任务') draft.task ??= taskTemplate()
  return {
    id,
    kind,
    owner,
    draft,
    created: now,
    updated: now,
    revision: 1,
    versions: [],
    prompts: [{ text: draft.prompt, by: owner, at: now }],
    members: {},
    open: false,
    sdk: false,
    turns: [],
  }
}
export function agents(m: Meta) {
  if (!m.agents) {
    const time = Date.parse('2026-12-15T10:00:00+08:00')
    const g = createAgent(
      'G',
      '对话',
      'a',
      defaults('差旅助手', '查询出差归档材料、申请流程和相关制度。', ['A']),
      time,
    )
    g.members = { b: '使用者', editor: '维护者', qa: '使用者' }
    g.sdk = true
    g.draft.tags = ['差旅', '制度']
    g.draft.welcome = '你好，我是差旅助手'
    g.draft.questions = [
      '本次归档要交什么？',
      '只交行程单就够了吗？',
      '如何申请出差？',
      '出行前要做哪些准备？',
    ]
    const h = createAgent(
      'H',
      '对话',
      'b',
      defaults('办公助手', '查询会议室预约与远程办公说明。', ['B', 'office']),
      time - 60000,
    )
    h.members = { a: '使用者' }
    h.draft.tags = ['办公']
    h.draft.questions = ['如何预约会议室？']
    for (const app of [g, h])
      app.versions.push({ config: structuredClone(app.draft), at: app.updated, by: app.owner })
    m.agents = [
      g,
      h,
      createAgent('T', '任务', 'a', defaults('材料核对'), time - 120000),
      createAgent('W', '写作', 'a', defaults('内部提醒'), time - 180000),
    ]
  }
  for (const a of m.agents) {
    if (a.kind === '写作') a.draft.writing ??= writingTemplate()
    if (a.kind === '任务') a.draft.task ??= taskTemplate()
  }
  return m.agents
}
export function access(a: Agent, r: Role) {
  if (a.deleted || r === 'c' || !cap(a, r, 'agent', 'agent')) return 0
  if (a.owner === r) return 4
  return Math.max(
    a.open && r !== 'outside' ? 1 : 0,
    ranks.indexOf(a.members[r]!) + 1,
    ...groupsOf(a, r).map((k) => ranks.indexOf(a.members[k as keyof Members]!) + 1),
  )
}
export const official = (t: Pick<Turn, 'channel'>) => t.channel === '站内' || t.channel === 'SDK'
export const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value))
export function mergeConfig(base: Config, next: Config, keys: (keyof Config)[]) {
  const result = copy(base)
  for (const key of keys) Object.assign(result, { [key]: next[key] })
  return result
}
