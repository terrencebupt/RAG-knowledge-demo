import { computed } from 'vue'
import { useSession } from '../../application/session'
import type { FlowCommand } from '../../application/pipelines'
import {
  FileUp,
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
export const icons = {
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
