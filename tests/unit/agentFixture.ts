import { agents } from '../../src/domain/agents'
import { seed, type Meta, type Role } from '../../src/domain/model'
import { applyAgent } from '../../src/application/agents'
import { agentView, finishAnswers } from '../../src/application/agentAnswers'
export const noStore = () => {
  throw Error('seed does not read IndexedDB')
}
export function setup() {
  const m = seed(),
    g = agents(m)[0],
    l = m.knowledge.libraries[0],
    x = l.items.find((i) => i.id === 'X')!
  return { m, g, l, x }
}
export const ask = (
  m: Meta,
  turn = '1',
  question = '本次归档要交什么？',
  user: Role = 'b',
  thread = 'one',
) => applyAgent(m, user, { op: 'send', channel: '站内', turn, question, id: 'G', thread }, 100)
export const done = (m: Meta) => finishAnswers(m, noStore, 1100)
export const read = (m: Meta, r: Role = 'b') =>
  agentView(m, r)
    .find((a) => a.id === 'G')!
    .turns.at(-1)!
