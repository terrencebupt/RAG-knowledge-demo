import { useSession } from '../../application/session'
import { computed } from 'vue'
import { leaf } from '../../domain/permissions'
import { type Change } from '../../domain/directory'
import './admin.css'
export const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value))
export const uid = () => crypto.randomUUID()
export const today = () => new Date(Date.now() + 28800000).toISOString().slice(0, 10)
export function useDirectory() {
  const s = useSession(),
    d = computed(() => s.data!.directory!)
  const can = (section: string, operation: string) =>
    s.data?.rights.includes(leaf(section, operation)) ?? false
  const submit = (change: Change, version: number, attempt = uid(), simulateFailure = false) =>
    s.act({ kind: 'directory', command: { change, version, attempt, simulateFailure } })
  const person = (id: string) => d.value.people.find((x) => x.id === id)?.name ?? '—'
  const org = (id: string) => d.value.orgs.find((x) => x.id === id)?.name ?? '—'
  return { s, d, can, submit, person, org }
}
