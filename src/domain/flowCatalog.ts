// 分类和操作名来自部署页。未连接的服务只生成本地预览。
import type { Kind, Type, Node } from './pipeline'
export const extraTitles = {
  createEntry: '创建节点',
  fileWrite: '文件写入',
  normalize: '文本规范化',
  qa: 'QA对',
  exportFile: '文件导出',
  writeDoc: '写入知识库文档',
  readDoc: '读取知识库文档',
  readFile: '读取文件内容',
  metadata: '元数据更新',
  extract: '知识抽取',
  rules: '规则导出',
  llm: 'AI大模型',
  parameters: '参数提取',
  retrieve: '知识检索',
  http: 'HTTP请求',
  download: '网络文件下载',
  oss: 'OSS文件上传',
  convert: '文本转换',
  sql: 'SQL执行器',
  defineVar: '创建流程变量',
  updateVar: '更新流程变量',
  route: '文件路由',
  parallel: '并行分发',
  join: '合并汇聚',
  loop: '循环',
  filter: '条件筛选',
  ding: '钉钉机器人',
  wechat: '企微机器人',
  feishu: '飞书机器人',
  mail: '邮件',
}
export type ExtraKind = keyof typeof extraTitles
export const extras = Object.keys(extraTitles) as ExtraKind[]
export const categories: Record<string, Record<string, Kind[]>> = {
  知识库: {
    基础操作: ['createEntry', 'write', 'fileWrite'],
    质量校验: ['verify', 'label'],
    文件操作: ['parse', 'split', 'clean', 'normalize', 'qa', 'exportFile'],
    内容操作: ['writeDoc', 'readDoc', 'readFile', 'metadata'],
  },
  AI: { AI能力: ['extract', 'rules', 'llm', 'parameters'], 质量校验: ['verify', 'label'] },
  检索: { 内置工具: ['retrieve'] },
  '逻辑/工具': {
    内置工具: ['http', 'download', 'oss', 'convert', 'sql'],
    流程变量: ['defineVar', 'updateVar'],
    执行逻辑: ['branch', 'route', 'parallel', 'join', 'loop', 'filter'],
  },
  通知: { 内置工具: ['ding', 'wechat', 'feishu', 'mail'] },
}
export const cleaning = {
  繁体转简体: '转换示例中的繁体用字',
  英文转小写: '统一拉丁字母大小写',
  去除页眉页脚: '过滤页码、页眉和页脚',
  去除水印: '清除样例水印和装饰线',
  空白行: '忽略空行及仅有空格的段落',
  重复段落: '保留连续重复段落的第一段',
  去除纯标点符号: '过滤只含标点的段落',
  去除乱码字符: '识别异常编码和控制字符',
  语义去重: '使用样例模拟近义段落合并',
}
export const sensitive = [
  '手机号码',
  '身份证号码',
  '银行卡号码',
  '电子邮箱',
  '护照号码',
  '车牌号码',
  '固定电话',
  '密码',
  '存折账号',
  '增值税税号',
  '增值税账号',
  '日期时间',
  '金融账号',
]
export const strategies = [
  '掩码（部分遮盖）',
  '遮蔽（全遮盖）',
  '保留（标记不处理）',
  '剔除（删除）',
]
export const dimensions = {
  clarity: '清晰度',
  completeness: '完整性',
  accuracy: '准确性',
  compliance: '合规性',
  readability: '可读性',
  density: '信息密度',
}
export const branches = (k?: Kind) => k === 'branch' || k === 'parallel' || k === 'route'
export const writing = ['createEntry', 'writeDoc', 'fileWrite', 'metadata']
export const libraryTools = [...writing, 'readDoc', 'retrieve']
export const notices = ['ding', 'wechat', 'feishu', 'mail']
export const usesModel = (k: Kind) => ['llm', 'extract', 'parameters', 'qa'].includes(k)
type Spec = {
  help: string
  input?: Type[]
  out: Record<string, Type>
  label?: string
  modes?: string[]
  prompt?: string
}
const text: Type[] = ['文本', 'MD 文件', 'JSON 文件', '文件列表', '文件']
const file: Type[] = ['文件', 'MD 文件', 'JSON 文件']
const message: Spec = {
  help: '组装通知内容，展示本地回执',
  label: '消息内容',
  out: { text: '文本', destination: '文本' },
}
export const definitions: Record<ExtraKind, Spec> = {
  createEntry: {
    help: '在知识库目录预览新建文档或文件夹',
    modes: ['文档', '文件夹'],
    label: '节点标题',
    out: { title: '文本', destination: '文本' },
  },
  fileWrite: {
    help: '将文件映射到目标知识库',
    input: file,
    out: { destination: '文本', title: '文本' },
  },
  normalize: {
    help: '统一日期和计量单位的表述',
    input: text,
    modes: ['日期和单位', '仅日期', '仅计量单位'],
    out: { text: '文本', changes: '文本列表' },
  },
  qa: {
    help: '生成问答对并查看质量评估',
    input: text,
    out: { text: '文本', labels: '文本列表', score: '数字' },
    modes: ['事实问答', '操作指引'],
  },
  exportFile: {
    help: '生成带有效期的文件导出示例',
    input: file,
    modes: ['限时访问', '公开链接'],
    out: { url: '文本', title: '文本' },
  },
  writeDoc: {
    help: '预览向已有文档写入内容',
    input: text,
    modes: ['追加', '覆盖'],
    out: { text: '文本', destination: '文本' },
  },
  readDoc: { help: '从可访问的知识库中选取文档样例', out: { text: '文本', title: '文本' } },
  readFile: {
    help: '读取上游文件的本地样例正文',
    input: file,
    out: { text: '文本', title: '文本' },
  },
  metadata: {
    help: '预览已有文档的字段变更',
    label: '字段值',
    out: { text: '文本', destination: '文本' },
  },
  extract: {
    help: '按照指定字段整理结构化知识包',
    input: text,
    label: '抽取字段',
    prompt: '标题，正文，摘要',
    out: { json: 'JSON 文件', text: '文本' },
  },
  rules: {
    help: '将规则集导出为指定格式',
    input: text,
    modes: ['JSON', 'Markdown'],
    out: { export: '文件', text: '文本' },
  },
  llm: {
    help: '使用上游内容和提示词预览模型回答',
    input: text,
    label: '提示词',
    prompt: '概括输入内容，列出关键信息。',
    out: { text: '文本' },
  },
  parameters: {
    help: '提取命名参数并供下游引用',
    input: text,
    label: '参数名称',
    prompt: '主题，关键词',
    out: { text: '文本', json: 'JSON 文件' },
  },
  retrieve: {
    help: '在选定库内按标题检索有效文档',
    label: '查询内容',
    out: { text: '文本', labels: '文本列表', count: '数字' },
  },
  http: {
    help: '构造本地请求与响应示例',
    label: '示例路径',
    prompt: '/demo/documents',
    modes: ['GET', 'POST', 'PUT', 'DELETE'],
    out: { text: '文本', score: '数字' },
  },
  download: {
    help: '从示例地址获得文件名及下载回执',
    label: '示例文件地址',
    prompt: 'https://files.example.invalid/demo.pdf',
    out: { export: '文件', title: '文本' },
  },
  oss: {
    help: '生成对象存储路径和本地回执',
    input: file,
    label: '对象目录',
    prompt: 'documents',
    out: { url: '文本', title: '文本' },
  },
  convert: {
    help: '转换文本格式并保留结果',
    input: ['文本'],
    modes: ['去除首尾空格', '英文转小写', '英文转大写', '替换文本', '转为 JSON'],
    out: { text: '文本' },
  },
  sql: {
    help: '对照内置数据表预览查询结果',
    modes: ['文档清单', '运行汇总'],
    label: '查询说明',
    prompt: '查看前 10 条记录',
    out: { text: '文本', count: '数字' },
  },
  defineVar: { help: '声明文本变量，通过节点输出引用', label: '变量名', out: { text: '文本' } },
  updateVar: { help: '更新本次运行中的流程变量', label: '变量值', out: { text: '文本' } },
  route: {
    help: '按文件格式选择命中或默认路径',
    input: file,
    modes: ['PDF', 'Word', 'PPT', 'Excel', '文本', '图片', '音频', '视频'],
    out: { hit: '布尔' },
  },
  parallel: { help: '两条路径均执行，可添加合并汇聚节点', out: { count: '数字' } },
  join: {
    help: '组合已执行分支的最后一项输出',
    modes: ['换行拼接', '逗号拼接', 'JSON 列表'],
    out: { text: '文本', count: '数字' },
  },
  loop: {
    help: '对每条输入依次套用文本模板',
    input: ['文本列表', '文件列表', '文本'],
    label: '循环模板',
    prompt: '第 {index} 条 · {item}',
    out: { labels: '文本列表', count: '数字', text: '文本' },
  },
  filter: {
    help: '按关键词保留或排除输入项',
    input: ['文本列表', '文件列表', '文本'],
    label: '筛选关键词',
    modes: ['包含', '不包含'],
    out: { labels: '文本列表', count: '数字', text: '文本' },
  },
  ding: message,
  wechat: message,
  feishu: message,
  mail: { ...message, label: '邮件正文' },
}
export function spec(k: Kind): Spec | undefined {
  return Object.hasOwn(extraTitles, k) ? definitions[k as ExtraKind] : undefined
}
export const hints: Partial<Record<Kind, string>> = {
  upload: '收到符合条件的本地文件时触发',
  event: '接收离线 Webhook 事件',
  timer: '按单次或周期计划触发',
  clean: '预处理文本、审核敏感信息和检查语言质量',
  parse: '按格式选择解析引擎，输出 Markdown 与 JSON',
  split: '按长度、语义或分隔符组织文本',
  verify: '检查字段、合规规则并评估六项质量指标',
  label: '生成标题、分类、标签和摘要',
  write: '将切片写入指定知识库目录',
  branch: '根据条件选择一条执行路径',
  pass: '不改变上游数据，继续执行',
  notify: '使用已授权的群组通知配置',
}
export const describeAction = (k: Kind) => spec(k)?.help ?? hints[k] ?? ''
export function optionValue(n: Node) {
  return n.options.setting ?? spec(n.kind)?.prompt ?? ''
}
export function toolMode(n: Node) {
  return n.options.method ?? spec(n.kind)?.modes?.[0] ?? ''
}
