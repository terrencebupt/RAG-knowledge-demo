import { readFile } from 'node:fs/promises'
import { unzipSync, strFromU8 } from 'fflate'
import { expect, type Page } from '@playwright/test'
import { writeFile, mkdir } from 'node:fs/promises'
import { test } from '../localBrowser'
import { seed, type Meta } from '../../src/domain/model'
import { basic, seedStudio } from '../../src/domain/pipeline'
import { execution, stamp } from '../../src/domain/execution'
import { seeded, travelPages } from '../../src/domain/documents'
import { applyAgent } from '../../src/application/agents'

const chat = '/agent/G/chat'
const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const out = 'artifacts/dev11-r1'
async function arrange(p: Page, blockFallback = false) {
  await p.goto('/agent')
  await expect(p.locator('.ag-list')).toBeVisible()
  await p.goto('/mark.svg')
  const now = Date.now() - 5000
  const m = seed()
  m.studio = seedStudio(now)
  m.studio.jobs.unshift({
    id: 'R1',
    flow: 'P',
    n: 3,
    state: '等待中',
    at: stamp(now),
    exec: execution(basic(), 'a', 'R1', '正常', now),
  })
  const l = m.knowledge.libraries.find((l) => l.id === 'A')!
  const x = l.items.find((i) => i.id === 'X')!
  x.versions = [{ ...seeded(x), attempts: [{ id: 'stored', actor: 'a', at: stamp(now) }] }]
  x.published = 1
  const doc = l.items.find((i) => i.id === 'K2')!
  doc.versions = [
    {
      ...seeded(doc),
      attempts: [{ id: 'doc', actor: 'a', at: stamp(now) }],
      stage: '发布中',
      publishedAt: undefined,
      due: now + 1000,
    },
  ]
  for (const [turn, question] of [
    ['bad', '本次归档要交什么？'],
    ['good', '如何申请出差？'],
  ])
    applyAgent(m, 'a', { op: 'send', id: 'G', channel: '站内', turn, thread: turn, question }, now)
  await p.evaluate(
    async ({ m, parts }) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('ais-knowledge-demo')
        req.onsuccess = () => {
          const db = req.result,
            tx = db.transaction(['meta', 'versions', 'chunks'], 'readwrite')
          const key = [m.epoch, 'kb', 'A', 'X', 1]
          tx.objectStore('meta').put(m, 'active')
          const other = [m.epoch, 'kb', 'A', 'K2', 1]
          const text = m.knowledge.libraries
            .find((l) => l.id === 'A')!
            .items.find((i) => i.id === 'K2')!.body
          tx.objectStore('versions').put({ text }, other)
          tx.objectStore('chunks').put({ page: 1, text }, [...other, 1])
          tx.objectStore('versions').put({ text: parts.map((p) => p.text).join('\n') }, key)
          parts.forEach((part, i) => tx.objectStore('chunks').put(part, [...key, i + 1]))
          tx.oncomplete = () => {
            db.close()
            resolve()
          }
          tx.onabort = () => reject(tx.error)
        }
      }),
    { m, parts: travelPages() },
  )
  // 仅测试页内注入。创建原生 IDBRequest 后主动中止该请求所在的事务。
  await p.addInitScript((block) => {
    if (sessionStorage.getItem('r1Injected')) return
    sessionStorage.setItem('r1Injected', 'yes')
    const get = IDBObjectStore.prototype.get,
      put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.get = function (key) {
      const request = get.call(this, key)
      if (this.name === 'versions' && Array.isArray(key) && key[3] === 'X') {
        const tx = this.transaction
        tx.addEventListener('abort', () =>
          sessionStorage.setItem('aborts', String(Number(sessionStorage.getItem('aborts')) + 1)),
        )
        tx.abort()
      }
      return request
    }
    if (block)
      IDBObjectStore.prototype.put = function (value, key) {
        const req = put.call(this, value, key)
        if (this.name === 'meta' && value.agents?.[0].turns[0].state === '失败') {
          sessionStorage.setItem('fallback', 'aborted')
          this.transaction.abort()
        }
        return req
      }
  }, blockFallback)
  await p.goto(chat)
}
async function status(p: Page) {
  return p.evaluate(
    () =>
      new Promise((resolve) => {
        const req = indexedDB.open('ais-knowledge-demo')
        req.onsuccess = () => {
          const db = req.result,
            read = db.transaction('meta').objectStore('meta').get('active')
          read.onsuccess = () => {
            const m = read.result as Meta
            const turns = m.agents![0].turns
            resolve({
              aborts: Number(sessionStorage.getItem('aborts')),
              fallback: sessionStorage.getItem('fallback'),
              turns: turns.map((t) => [t.state, t.attempt, !!t.answerId, t.sources.length]),
              doc: m.knowledge.libraries
                .find((l) => l.id === 'A')!
                .items.find((i) => i.id === 'K2')!.versions![0].stage,
              flow: m.studio!.jobs.find((j) => j.id === 'R1')!.state,
              completed: turns.filter((t) => t.state === '已完成').length,
            })
            db.close()
          }
        }
      }),
  )
}
test('R1 真实事务中止只影响单轮，文档、流程和另一会话继续，刷新及双标签重试', async ({
  page: p,
}) => {
  await arrange(p)
  await expect.poll(async () => ((await status(p)) as { aborts: number }).aborts).toBe(1)
  await p.locator('.ag-side').getByText('本次归档要交什么？').click()
  await expect
    .poll(() => status(p))
    .toMatchObject({
      aborts: 1,
      turns: [
        ['失败', 1, false, 0],
        ['已完成', 1, true, 1],
      ],
      doc: '处理完成',
      flow: expect.not.stringMatching(/^等待中$/),
      completed: 1,
    })
  const failed = await status(p)
  await p.reload()
  await expect(p.locator('.ag-turn')).toContainText('本次回答未完成')
  await expect(btn(p, '点赞')).toHaveCount(0)
  await expect(p.locator('.ag-cite')).toHaveCount(0)
  await p.screenshot({ path: out + '/failure.png' })
  const second = await p.context().newPage()
  await second.goto(chat)
  await second.locator('.ag-side').getByText('本次归档要交什么？').click()
  await Promise.all(
    [p, second].map((page) => btn(page, '原题重试').evaluate((el) => (el as HTMLElement).click())),
  )
  await second.close()
  await p.bringToFront()
  await expect(p.locator('.ag-cite')).toContainText('第 12 页')
  await expect
    .poll(() => status(p))
    .toMatchObject({
      turns: [
        ['已完成', 2, true, 1],
        ['已完成', 1, true, 1],
      ],
      completed: 2,
    })
  await p.goto('/legacy-agent/edit?mjAppid=G')
  await btn(p, '聊天历史').click()
  await expect(p.locator('tbody tr')).toHaveCount(2)
  await mkdir(out, { recursive: true })
  await writeFile(out + '/isolation.json', JSON.stringify({ failed, recovered: await status(p) }))
})
test('R1 补写也中止时明确提示，暂停该次尝试，刷新后恢复', async ({ page: p }) => {
  await arrange(p, true)
  await expect(p.getByRole('alert')).toContainText('回答状态未能保存')
  const sample = {
    aborts: 1,
    fallback: 'aborted',
    turns: [
      ['等待中', 1, false, 0],
      ['已完成', 1, true, 1],
    ],
    completed: 1,
    doc: '处理完成',
  }
  await expect.poll(() => status(p)).toMatchObject(sample)
  // 等待流程继续推进，确认后续定时唤醒不会重新读取失败轮。
  await expect
    .poll(() => status(p), { timeout: 13000 })
    .toMatchObject({ ...sample, flow: '运行成功' })
  await writeFile(out + '/paused.json', JSON.stringify(await status(p)))
  await p.reload()
  await expect
    .poll(() => status(p))
    .toMatchObject({
      aborts: 1,
      turns: [
        ['已完成', 1, true, 1],
        ['已完成', 1, true, 1],
      ],
      completed: 2,
    })
})

const edit = '/legacy-agent/edit?mjAppid=G&appType=对话'
const latest = (p: Page) => p.locator('.ag-turn').last()
const fact = '我只交了行程单，归档要交什么？'
const follow = '那缺哪一项？'
async function submit(p: Page, question: string) {
  const box = p.getByLabel('提问', { exact: true })
  await box.fill(question)
  await box.press('Enter')
  await expect(latest(p)).toContainText(question)
}
test('R1 乙在 G a2 的一轮窗口，规则题不算事实，未命中占位，关闭后恢复', async ({ page: p }) => {
  await p.goto(edit)
  for (const text of ['参数配置', '检索配置']) await btn(p, text).click()
  await p.getByLabel('多轮轮次').fill('1')
  for (const text of ['保存', '发布渠道', '发布配置', '确认发布']) await btn(p, text).click()
  await expect(p.locator('.ag-editor header')).toContainText('已发布 a2')
  const role = () => sessionStorage.setItem('ais.role', 'b')
  await p.addInitScript(role)
  await p.goto(chat)
  await submit(p, '只交行程单就够了吗？')
  await expect(latest(p)).toContainText('不够。归档需要行程单和费用凭证')
  await expect(latest(p).locator('.ag-cite')).toContainText('第 12 页')
  await submit(p, follow)
  await expect(latest(p)).toContainText('补充你已经提交的材料')
  await p.locator('.ag-new').click()
  await submit(p, fact)
  await expect(latest(p).locator('.ag-cite')).toContainText('第 12 页')
  await submit(p, '火星分部的住宿上限是多少？')
  await expect(latest(p)).toContainText('未找到依据')
  await expect(latest(p).locator('.ag-cite')).toHaveCount(0)
  await submit(p, follow)
  await expect(latest(p)).toContainText('补充你已经提交的材料')
  await p.screenshot({ path: out + '/window.png' })
  await p.locator('.ag-new').click()
  const box = p.getByLabel('提问', { exact: true })
  await box.fill('我只交了行程单')
  await box.press('Shift+Enter')
  await expect(p.locator('.ag-turn')).toHaveCount(0)
  await box.pressSequentially('归档要交什么？')
  await box.press('Enter')
  await expect(latest(p).locator('.ag-cite')).toContainText('第 12 页')
  await submit(p, follow)
  await expect(btn(p, '停止生成')).toBeVisible()
  const context = p.context()
  await p.close()
  const reopened = await context.newPage()
  await reopened.addInitScript(role)
  await reopened.goto(chat)
  await reopened.locator('.ag-side button').filter({ hasText: '我只交了行程单' }).first().click()
  await expect(latest(reopened)).toContainText('还缺费用凭证')
  await expect(reopened.locator('.ag-turn')).toHaveCount(2)
})

async function changeAccess(p: Page, mode: 'archive' | 'owner' | 'revoke') {
  await p.evaluate(
    (mode) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('ais-knowledge-demo')
        req.onsuccess = () => {
          const db = req.result,
            tx = db.transaction('meta', 'readwrite'),
            store = tx.objectStore('meta'),
            read = store.get('active')
          read.onsuccess = () => {
            const m = read.result as Meta
            const l = m.knowledge.libraries.find((l) => l.id === 'A')!
            if (mode === 'archive') l.state = '已归档'
            else if (mode === 'owner') m.agents![0].owner = 'b'
            else l.grants.b = 0
            store.put(m, 'active')
          }
          tx.oncomplete = () => {
            db.close()
            resolve()
          }
          tx.onabort = () => reject(tx.error)
        }
      }),
    mode,
  )
}
test('R1 确认导出时读取最新授权，归档后隐藏原回答，失去导出权后拒绝下载', async ({ page: p }) => {
  await p.goto(chat)
  await submit(p, '本次归档要交什么？')
  await expect(latest(p).locator('.ag-cite')).toHaveCount(1)
  await p.goto(edit)
  await btn(p, '聊天历史').click()
  await btn(p, '导出').click()
  await changeAccess(p, 'archive')
  const downloads: string[] = []
  p.on('download', (file) => downloads.push(file.suggestedFilename()))
  const download = p.waitForEvent('download')
  await btn(p, '确认导出').click()
  const xml = strFromU8(
    unzipSync(await readFile(await (await download).path()))['xl/worksheets/sheet1.xml'],
  )
  expect(xml).toContain('来源版本暂不可访问')
  expect(xml).not.toContain('费用凭证')
  await btn(p, '导出').click()
  await changeAccess(p, 'owner')
  await btn(p, '确认导出').click()
  await expect(p.getByRole('alert')).toContainText('无法导出')
  expect(downloads).toEqual(['聊天历史.xlsx'])
})
test('R1 乙失去知识库权限，旧回答和引用隐藏，追问无泄露', async ({ page: p }) => {
  await p.addInitScript(() => sessionStorage.setItem('ais.role', 'b'))
  await p.goto(chat)
  await submit(p, fact)
  await expect(latest(p).locator('.ag-cite')).toHaveCount(1)
  await p.evaluate(() =>
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async () => {
          sessionStorage.setItem('copied', 'yes')
        },
      },
    }),
  )
  await changeAccess(p, 'revoke')
  await btn(p, '复制回答').click()
  await expect(latest(p)).toContainText('来源版本暂不可访问')
  expect(await p.evaluate(() => sessionStorage.getItem('copied'))).toBeNull()
  await p.reload()
  await expect(latest(p)).toContainText('来源版本暂不可访问')
  await submit(p, follow)
  await expect(latest(p)).toContainText('补充你已经提交的材料')
  await expect(p.locator('.ag-messages')).not.toContainText('费用凭证')
  await expect(p.locator('.ag-cite')).toHaveCount(0)
})

test('R1 双标签领取只记一次，旧修订不能完成，处理后重开', async ({ page: p }) => {
  await p.goto(chat)
  await submit(p, fact)
  await btn(p, '点踩').click()
  await p.getByLabel('不准确', { exact: true }).check()
  await btn(p, '提交反馈').click()
  await expect(latest(p)).toContainText('待处理')
  const other = await p.context().newPage()
  const pages = [p, other]
  for (const page of pages) {
    await page.goto(edit)
    await btn(page, '反馈历史').click()
    await btn(page, '详情').click()
    await expect(btn(page, '领取')).toBeVisible()
  }
  await Promise.all(
    pages.map((page) => btn(page, '领取').evaluate((el) => (el as HTMLElement).click())),
  )
  for (const page of pages) {
    await expect(page.getByPlaceholder('原因及处理说明')).toBeVisible()
    await expect(page.getByRole('dialog').locator('p').filter({ hasText: '处理中' })).toHaveCount(1)
  }
  await expect
    .poll(async () =>
      Promise.all(
        pages.map((page) =>
          page
            .getByRole('dialog')
            .getByText(/无处理权限或反馈已更新/)
            .count(),
        ),
      ).then((counts) => counts.reduce((x, y) => x + y, 0)),
    )
    .toBe(1)
  const loser = (await p
    .getByRole('dialog')
    .getByText(/无处理权限或反馈已更新/)
    .count())
    ? p
    : other
  const winner = loser === p ? other : p
  await loser.getByPlaceholder('原因及处理说明').fill('过期提交')
  await loser.getByLabel('原因类别').selectOption('资料范围')
  await btn(loser, '完成处理').click()
  await loser.getByRole('button', { name: '确认提交', exact: true }).click()
  await expect(loser.getByRole('dialog')).toContainText('反馈已更新')
  await winner.getByPlaceholder('原因及处理说明').fill('已复核')
  await winner.getByLabel('原因类别').selectOption('资料范围')
  await btn(winner, '完成处理').click()
  await winner.getByRole('button', { name: '确认提交', exact: true }).click()
  await expect(btn(winner, '重开')).toBeVisible()
  await winner.getByPlaceholder('重开理由').fill('补查')
  await btn(winner, '重开').click()
  await winner.getByRole('button', { name: '确认提交', exact: true }).click()
  await expect(btn(winner, '领取')).toBeVisible()
  await expect(winner.getByRole('dialog')).not.toContainText('过期提交')
  await expect(winner.getByRole('dialog')).toContainText('已复核')
})
test('R1 等待中跨标签复位，回到初始应用后无旧轮次或引用', async ({ page: p }) => {
  const other = await p.context().newPage()
  await other.goto('/demo/workspace')
  await p.goto(chat)
  await submit(p, fact)
  await expect(btn(p, '停止生成')).toBeVisible()
  other.once('dialog', (d) => d.accept())
  await btn(other, '复位').click()
  await expect(other).toHaveURL(/\/home$/)
  await expect(p).toHaveURL(/\/home$/)
  await p.goto(chat)
  await expect(p.locator('.ag-welcome')).toBeVisible()
  await submit(p, follow)
  await expect(latest(p)).toContainText('补充你已经提交的材料')
  await expect(p.locator('.ag-turn')).toHaveCount(1)
  await expect(p.locator('.ag-cite')).toHaveCount(0)
  await p.goto(edit)
  await btn(p, '聊天历史').click()
  await expect(p.locator('tbody tr')).toHaveCount(1)
  await expect(p.locator('tbody tr')).toContainText(follow)
})
