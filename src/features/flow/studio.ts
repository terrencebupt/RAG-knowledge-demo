import { computed, h } from 'vue'
import { useSession } from '../../application/session'
import type { FlowCommand } from '../../application/pipelines'
import {
  FileUp,
  FileText,
  FolderPlus,
  FileOutput,
  FileInput,
  BookOpen,
  Search,
  Wand2,
  Bot,
  Filter,
  Combine,
  Split,
  Repeat2,
  Braces,
  FileQuestion,
  Download,
  CloudUpload,
  Network,
  GitFork,
  Code,
  FilePenLine,
  ListChecks,
  Webhook,
  Clock3,
  Scissors,
  ScanText,
  Eraser,
  Tags,
  FileCheck2,
  Database,
  MessageCircle,
  GitBranch,
  ArrowRight,
  Plus,
  Flag,
  Zap,
} from 'lucide-vue-next'
import type { Role } from '../../domain/model'
import './studio.css'

// 通知产品图标来自 AIS 执行动作目录，随演示包离线提供。
const productIcon =
  (file: string) =>
  ({ size = 24 }: { size?: number }) =>
    h('img', {
      src: '/flow-icons/' + file,
      width: size,
      height: size,
      style: { objectFit: 'contain', flex: 'none' },
      alt: '',
      draggable: false,
    })

export const icons = {
  createEntry: FolderPlus,
  fileWrite: FileInput,
  normalize: Wand2,
  qa: FileQuestion,
  exportFile: FileOutput,
  writeDoc: FilePenLine,
  readDoc: BookOpen,
  readFile: FileText,
  metadata: Tags,
  extract: ListChecks,
  rules: FileOutput,
  llm: Bot,
  parameters: Braces,
  retrieve: Search,
  http: Network,
  download: Download,
  oss: CloudUpload,
  convert: Code,
  sql: Database,
  defineVar: Braces,
  updateVar: Braces,
  route: GitFork,
  parallel: Split,
  join: Combine,
  loop: Repeat2,
  filter: Filter,
  ding: productIcon('dingtalk.png'),
  wechat: productIcon('qywx.svg'),
  feishu: productIcon('feishu.svg'),
  mail: productIcon('email.svg'),
  upload: FileUp,
  event: Webhook,
  timer: Clock3,
  clean: Eraser,
  parse: ScanText,
  split: Scissors,
  verify: FileCheck2,
  label: Tags,
  write: Database,
  notify: MessageCircle,
  branch: GitBranch,
  pass: ArrowRight,
  blank: Plus,
  start: Zap,
  end: Flag,
}
export const person = (role: Role) =>
  ({ a: '甲', editor: '丙', b: '乙' })[role as 'a' | 'editor' | 'b'] ?? '成员'
export const runPath = '/knowledge-production/processing/runs'
export function useStudio() {
  const s = useSession()
  const studio = computed(() => s.data!.studio)
  const admin = computed(() => s.role === 'a')
  const scope = computed(() => ({
    role: s.role,
    libraries: s.data!.knowledge.libraries,
    operators: studio.value.operators,
    catalog: s.data!.catalog,
  }))
  const act = (command: FlowCommand) => s.act({ kind: 'flow', command })
  return { s, studio, admin, scope, act }
}
