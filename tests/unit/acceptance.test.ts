import { expect, it } from 'vitest'
import { applyDocument } from '../../src/application/documents'
import { evaluateRules, ruleIssue } from '../../src/domain/admissionRules'
import { prepareDirectory } from '../../src/domain/directory'
import { seeded } from '../../src/domain/documents'
import { applySystem, system } from '../../src/domain/system'
import { setup } from './agentFixture'

it('T21 U25 区分未填、跳填与非法区间端点，首错目标和文案来自同一校验', () => {
  const rule = { ...system(setup().m).rules[0], op: '介于' }
  const check = (...values: string[]) => ruleIssue({ ...rule, values })?.target
  expect(check()).toBe('value1')
  expect(check('', '10')).toBe('value1')
  expect(check('0')).toBe('value2')
  expect(check('10', '9')).toBe('value2')
  expect(check('1.1', '2')).toBe('value1')
  expect(check('10', '10')).toBeUndefined()
})
it('K58 L44 兼容旧版来源说明，显式空值不能回退到原说明', () => {
  const { m, x } = setup(),
    v = seeded(x)
  const rule = {
    ...system(m).rules[0],
    field: '元数据',
    attribute: '来源说明',
    op: '包含',
    values: ['待核'],
  }
  const hit = () => evaluateRules(v, [{ rule, action: '自动驳回' }])[0].hit
  v.submission = { title: x.name, metadata: '待核', labels: [], start: '', end: '', attributes: {} }
  expect(hit()).toBe(true)
  v.submission.attributes = { 来源说明: '' }
  expect(hit()).toBe(false)
})
it('K33 U59 提交时冻结标签显示名，规则匹配稳定标识，后改名不影响审核', async () => {
  const { m, l, x } = setup()
  prepareDirectory(m)
  const s = system(m)
  const tag = (name: string) =>
    applySystem(m, 'a', {
      attempt: crypto.randomUUID(),
      revision: s.rev,
      change: {
        op: 'management',
        value: {
          page: 'tag',
          value: {
            id: 'stable-id',
            name,
            scopes: ['知识库', '文档'],
            group: '归档',
            kind: '业务',
            enabled: true,
          },
        },
      },
    })
  tag('原标签')
  x.labels = ['stable-id']
  const file = new File(['归档'], '样例.txt')
  const table = (() => ({ add: async () => {} })) as unknown as Parameters<typeof applyDocument>[1]
  await applyDocument(m, table, 'a', {
    library: l.id,
    revision: l.revision,
    intent: {
      op: 'upload',
      parent: '0',
      target: x.id,
      files: [
        {
          name: x.name,
          file,
          path: [],
          text: '归档',
          parts: [{ text: '归档', page: 1 }],
          start: '',
          end: '',
          note: '',
        },
      ],
    },
  })
  const v = x.versions!.at(-1)!
  tag('新标签')
  expect(v.submission?.labels).toEqual(['原标签'])
  expect(v.submission?.facts?.业务标签).toContain('stable-id')
  expect(x.labels).toEqual(['stable-id'])
})
