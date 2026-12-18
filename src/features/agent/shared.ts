import { useSession } from '../../application/session'
import type { AgentCommand } from '../../application/agents'
import type { Kind } from '../../domain/agents'
import './agent.css'
export const editPath = (id: string, kind: Kind = '对话') =>
  kind !== '对话'
    ? '/demo/apps/' + id + '/edit'
    : {
        path: '/legacy-agent/edit',
        query: { mjAppid: id, appType: kind },
      }
export const chatPath = (id: string) => '/agent/' + id + '/chat'
export function usePath(
  id: string,
  kind: Kind = '对话',
  channel: 'sdk' | 'preview' | 'debug' | '' = '',
) {
  return kind === '对话'
    ? chatPath(id) + (channel ? '?' + channel + '=1' : '')
    : '/demo/apps/' + id + (channel ? '/channel/' + channel : '/use')
}
export const send = (command: AgentCommand) => useSession().act({ kind: 'agent', command })
export async function clipboard(text: string) {
  const s = useSession()
  try {
    await navigator.clipboard.writeText(text)
    s.notify('已复制')
  } catch {
    s.notify('复制失败，请手动选择文本', true)
  }
}
