import { invalidateFiles } from '../domain/personal'
import { prepareDirectory } from '../domain/directory'
import { captureMonthEnd } from '../domain/assets'
import { trackInventory } from '../domain/assetJournal'
import { openDB, type IDBPDatabase, type IDBPObjectStore } from 'idb'
import { initialize } from '../domain/advanced'
import { extras } from '../domain/flowCatalog'
import { seedStudio, defaultOperator } from '../domain/pipeline'
import { prepareWorkspace } from '../application/workbench'
import { seed, type Meta } from '../domain/model'
export const dbName = 'ais-knowledge-demo'
const stores = [
  'meta',
  'versions',
  'files',
  'chunks',
  'audit',
  'runs',
  'receipts',
  'commands',
] as const
export type WriteTable = (name: Table) => IDBPObjectStore<unknown, Table[], Table, 'readwrite'>
export type ReadTable = (name: Table) => IDBPObjectStore<unknown, Table[], Table, 'readonly'>
type Table = (typeof stores)[number]
let conn: Promise<IDBPDatabase> | undefined
export function database() {
  if (!conn)
    conn = openDB(dbName, 2, {
      upgrade(db, old, _, tx) {
        for (const key of stores) if (!db.objectStoreNames.contains(key)) db.createObjectStore(key)
        // v1 旧数据保留文件、版本与切片的关联，补齐新增的会话、策略与调度字段。
        const table = tx.objectStore('meta')
        if (old === 0) void table.put(seed(), 'active')
        else if (old === 1)
          void table.get('active').then((prev) => {
            if (!prev || typeof prev.title !== 'string' || !Number.isInteger(prev.revision)) {
              tx.abort()
              return
            }
            return table.put({ ...seed(), ...prev }, 'active')
          })
      },
      blocked() {
        window.dispatchEvent(new Event('ais-blocked'))
      },
      blocking() {
        const old = conn
        conn = undefined
        void old?.then((db) => db.close())
        window.dispatchEvent(new Event('ais-upgrade'))
      },
      terminated() {
        conn = undefined
      },
    }).catch((e) => {
      conn = undefined
      throw e
    })
  return conn
}
export async function transact<T, Mode extends 'readonly' | 'readwrite'>(
  mode: Mode,
  fn: (
    meta: Meta,
    table: (name: Table) => IDBPObjectStore<unknown, Table[], Table, Mode>,
  ) => Promise<T>,
) {
  const db = await database()
  const tx = db.transaction([...stores], mode)
  // done 和每个请求分别捕获异常，避免配额不足时出现未处理的拒绝。
  const done = tx.done
  void done.catch(() => {})
  try {
    const meta: Meta = await tx.objectStore('meta').get('active')
    if (!meta?.epoch) throw Error('样本结构异常，已停止写入')
    if (!meta.knowledge) {
      const defaults = seed()
      meta.knowledge = defaults.knowledge
      meta.sessions = { ...defaults.sessions, ...meta.sessions }
    }
    meta.studio ??= seedStudio()
    for (const kind of extras)
      if (!meta.studio.operators.some((o) => o.kind === kind))
        meta.studio.operators.push(defaultOperator(kind))
    prepareWorkspace(meta)
    initialize(meta.knowledge)
    prepareDirectory(meta)
    if (mode === 'readwrite') captureMonthEnd(meta)
    const capture = mode === 'readwrite' ? trackInventory(meta) : undefined
    // 写入前先捕获自然到期的引用，避免下一笔延长有效期的操作复活旧文件。
    if (mode === 'readwrite' && meta.directory && meta.personal) invalidateFiles(meta)
    const result = await fn(meta, (key) => tx.objectStore(key))
    if (mode === 'readwrite' && meta.directory && meta.personal) invalidateFiles(meta)
    capture?.()
    const table = tx.objectStore('meta')
    if (mode === 'readwrite' && table.put) await table.put(meta, 'active')
    await done
    return result
  } catch (err) {
    try {
      tx.abort()
    } catch {
      /* 事务可能已由浏览器中止 */
    }
    await done.catch(() => {})
    throw err
  }
}
