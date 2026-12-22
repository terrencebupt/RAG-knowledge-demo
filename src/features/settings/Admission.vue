<script setup lang="ts">
import { ref, computed } from 'vue'
import { useRoute } from 'vue-router'
import { roles } from '../../domain/model'
import { charCount } from '../../domain/knowledge'
import {
  ruleFields,
  operators,
  ruleType,
  condition,
  ruleError,
  ruleIssue,
  matches,
  type AdmissionPlan,
  type Rule,
} from '../../domain/admissionRules'
import { useSettings, listing, uid, clone } from './shared'
import Edit from './Edit.vue'
import Pagination from '../admin/Pagination.vue'
const { data, options, can, save, begin, end, ask, error } = useSettings()
const route = useRoute(),
  policies = route.path.endsWith('/policies')
const state = ref(''),
  type = ref('')
function status(x: Rule | AdmissionPlan) {
  return 'draft' in x && x.draft ? '草稿' : x.enabled ? '启用' : '停用'
}
const { term, size, page, list, visible, search } = listing<Rule | AdmissionPlan>(
  () =>
    (policies ? data.value.plans : data.value.rules).filter(
      (x) =>
        (!state.value || status(x) === state.value) &&
        (!type.value || ('field' in x && ruleType(x) === type.value)),
    ),
  (x) => x.name,
  false,
  policies ? 'plans' : 'rules',
)
const rule = ref<Rule>(),
  step = ref(1),
  preview = ref(false),
  plan = ref<AdmissionPlan>()
function edit(x?: Rule) {
  begin()
  step.value = 1
  preview.value = false
  rule.value = x
    ? clone(x)
    : {
        id: uid(),
        name: '',
        note: '',
        enabled: true,
        version: 0,
        field: '',
        attribute: '',
        op: '',
        values: [],
      }
}
function configure(x?: AdmissionPlan) {
  begin()
  plan.value = x
    ? clone(x)
    : { id: uid(), name: '', enabled: true, draft: true, rules: [], version: 0 }
}
if (policies && route.query.create === '1' && can('新增')) configure()
function bind(r: Rule) {
  const p = plan.value!
  const i = p.rules.findIndex((b) => b.rule.id === r.id)
  if (i < 0) p.rules.push({ rule: r, action: '人工复核' })
  else p.rules.splice(i, 1)
}
async function publish(draft = false) {
  if (plan.value && (await save({ op: 'plan', value: { ...plan.value, draft, version: 0 } })))
    plan.value = undefined
}
const definitions = computed(() => options.value.fields.filter((f) => f.enabled))
const attributes = computed(() => definitions.value.map((f) => f.name))
const ready = computed(
  () => rule.value?.field && (rule.value.field !== '元数据' || rule.value.attribute),
)
function invalidate(field = false) {
  const r = rule.value!
  if (field) r.attribute = ''
  r.kind = definitions.value.find((f) => f.name === r.attribute)?.kind
  r.op = ''
  r.values = []
  preview.value = false
  error.value = ''
}
const choices = computed<Record<string, string>>(() => {
  switch (rule.value?.field) {
    case '元数据':
      return Object.fromEntries(
        (definitions.value.find((f) => f.name === rule.value?.attribute)?.values ?? []).map((x) => [
          x,
          x,
        ]),
      )
    case '创建人':
      return { ...roles }
    case '业务标签':
      return Object.fromEntries(
        options.value.tags.filter((d) => d.enabled).map((d) => [d.value, d.name]),
      )
    default: {
      const values =
        rule.value?.field === '来源类型'
          ? ['QA', '在线编辑', '文件上传']
          : rule.value?.field === '文档语言'
            ? ['中文', '英文']
            : ['PDF', 'TXT', 'MD', 'DOCX', 'XLSX', 'PPTX', 'CSV', 'HTML']
      return Object.fromEntries(values.map((v) => [v, v]))
    }
  }
})
const samples = computed(() => {
  const r = rule.value!
  const v = r.values[0],
    k = ruleType(r)
  if (k === '数值') {
    const a = +v,
      b = +(r.values[1] ?? v)
    return [...new Set([a - 1, a, b, b + 1])].filter((n) => n >= 0).map(String)
  }
  if (k === '日期')
    return [
      v,
      new Date(Date.parse(v) - 86400000).toISOString().slice(0, 10),
      new Date(Date.parse(r.values[1] ?? v) + 86400000).toISOString().slice(0, 10),
    ]
  return [v, '其他样例' + (r.op === '包含' ? '' : 'A'), '—']
})
const editor = ref<HTMLElement>()
async function next(check = false) {
  const r = rule.value!
  const issue = ruleIssue(r, attributes.value)
  error.value = ''
  if (step.value === 1 && issue?.target !== 'name' && issue?.target !== 'note') {
    step.value = 2
    return
  }
  if (issue) {
    error.value = issue.message
    editor.value?.querySelector<HTMLElement>(`[data-input="${issue.target}"]`)?.focus()
    return
  }
  if (ruleType(r) === '枚举' && r.values.some((v) => !Object.hasOwn(choices.value, v))) {
    error.value = '请移除已失效选项'
    return
  }
  if (check) {
    preview.value = true
    return
  }
  if (await save({ op: 'rule', value: r })) rule.value = undefined
}
</script>
<template>
  <div class="tabs">
    <RouterLink to="/setting/admission/rule-lab" :class="{ on: !policies }">规则实验室</RouterLink
    ><RouterLink to="/setting/admission/policies" :class="{ on: policies }">准入策略</RouterLink>
  </div>
  <div class="fields">
    <input
      class="field"
      :placeholder="policies ? '策略名称' : '规则名称'"
      v-model="term"
      @keydown.enter="search()"
    />
    <select class="field" v-model="state" aria-label="状态" @change="page = 1">
      <option value="">全部状态</option>
      <option>启用</option>
      <option>停用</option>
      <option v-if="policies">草稿</option>
    </select>
    <select class="field" v-if="!policies" v-model="type" aria-label="类型" @change="page = 1">
      <option value="">全部类型</option>
      <option v-for="v in ['数值', '文本', '日期', '枚举']" :key="v">{{ v }}</option>
    </select>
    <button class="action" @click="search()">查询</button
    ><button
      class="text-action"
      @click="
        () => {
          state = type = ''
          search(true)
        }
      "
    >
      重置
    </button>
    <button class="action solid push" v-if="can('新增')" @click="policies ? configure() : edit()">
      {{ policies ? '新建策略' : '新建规则' }}
    </button>
  </div>
  <div class="ad-grid pane">
    <table>
      <thead>
        <tr>
          <th>名称</th>
          <template v-if="!policies"
            ><th>条件</th>
            <th>说明</th>
            <th>类型</th></template
          >
          <th v-else>规则数</th>
          <th>状态</th>
          <th>操作</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="x in visible" :key="x.id + x.version">
          <td>{{ x.name }} · v{{ x.version }}</td>
          <template v-if="'field' in x"
            ><td>{{ condition(x) }}</td>
            <td>{{ x.note || '—' }}</td>
            <td>{{ ruleType(x) }}</td></template
          >
          <td v-else>
            <details>
              <summary>{{ x.rules.length }} 条</summary>
              <p v-for="b in x.rules" :key="b.rule.id">
                {{ b.rule.name }} v{{ b.rule.version }} · {{ condition(b.rule) }} · {{ b.action }}
              </p>
            </details>
          </td>
          <td>{{ status(x) }}</td>
          <td>
            <div class="fields" v-if="can('修改')">
              <template v-if="'field' in x">
                <button class="text-action" @click="edit(x)">编辑</button
                ><button
                  class="text-action"
                  @click="save({ op: 'rule', value: { ...x, enabled: !x.enabled } })"
                >
                  {{ x.enabled ? '停用' : '启用' }}
                </button>
                <button
                  class="text-action danger"
                  v-if="can('删除')"
                  @click="ask('删除规则', x.name, { op: 'delete', list: 'rules', ids: [x.id] })"
                >
                  删除
                </button></template
              >
              <template v-else
                ><button class="text-action" @click="configure(x)">
                  {{ x.draft ? '编辑' : '新建版本' }}
                </button>
                <button
                  v-if="!x.draft"
                  class="text-action"
                  @click="
                    () => {
                      ask('变更策略状态', '停用后已绑定库须替换，历史审核保留。', {
                        op: 'plan',
                        value: { ...x, enabled: !x.enabled },
                      })
                    }
                  "
                >
                  {{ x.enabled ? '停用' : '启用' }}
                </button></template
              >
            </div>
          </td>
        </tr>
      </tbody>
    </table>
    <div class="ad-empty" v-if="!list.length">暂无匹配记录</div>
  </div>
  <Pagination v-model:size="size" v-model="page" :count="list.length" />
  <Edit
    v-if="rule"
    :title="(rule.version ? '编辑规则' : '新建规则') + ' · ' + step + '/2'"
    :width="672"
    :height="step === 1 ? 341 : 305"
    :accept="step === 1 ? '下一步' : '确认'"
    @save="next()"
    @close="
      () => {
        rule = undefined
        end()
      }
    "
  >
    <div ref="editor" style="display: contents">
      <template v-if="step === 1">
        <label class="stack"
          >规则名称 *（{{ charCount(rule.name) }}/20）<input
            class="field"
            data-input="name"
            v-model="rule.name"
        /></label>
        <label class="stack"
          >规则说明（{{ charCount(rule.note) }}/100）<textarea
            class="field"
            data-input="note"
            v-model="rule.note"
            rows="2"
          /></label
      ></template>
      <template v-else
        ><div class="fields" @change="preview = false">
          <select
            aria-label="字段"
            class="field"
            data-input="field"
            v-model="rule.field"
            @change="invalidate(true)"
          >
            <option value="">选择字段</option>
            <option v-for="f in ruleFields" :key="f">{{ f }}</option>
          </select>
          <select
            aria-label="元数据字段"
            class="field"
            v-if="rule.field === '元数据'"
            data-input="attribute"
            v-model="rule.attribute"
            @change="invalidate()"
          >
            <option value="">选择元数据</option>
            <option v-for="a in attributes" :key="a">{{ a }}</option>
          </select>
          <select
            aria-label="运算符"
            class="field"
            data-input="op"
            v-model="rule.op"
            :disabled="!ready"
            @change="rule.values = []"
          >
            <option value="">选择运算符</option>
            <option v-for="op in operators(rule)" :key="op">{{ op }}</option>
          </select>
        </div>
        <div class="fields" @input="preview = false">
          <template v-if="ready && ruleType(rule) === '枚举'"
            ><label v-for="(name, v) in choices" :key="v"
              ><input
                type="checkbox"
                :disabled="!rule.op"
                data-input="value1"
                v-model="rule.values"
                :value="v"
              />
              {{ name }}</label
            ></template
          >
          <template v-else
            ><input
              class="field"
              v-for="i in rule.op === '介于' ? 2 : 1"
              :key="i"
              :aria-label="'条件值' + i"
              :disabled="!rule.op"
              :type="ruleType(rule) === '日期' ? 'date' : 'text'"
              :data-input="'value' + i"
              v-model="rule.values[i - 1]"
            />
            {{
              rule.field === '文件大小' ? '字节' : rule.field === '正文字数' ? '字符' : ''
            }}</template
          >
        </div>
        <template v-if="ruleType(rule) === '枚举'"
          ><button
            class="text-action"
            v-for="v in rule.values.filter((v) => !Object.hasOwn(choices, v))"
            :key="v"
            @click="rule.values = rule.values.filter((x) => x !== v)"
          >
            移除已失效选项 · {{ v }}
          </button></template
        >
        <div class="hint" v-if="preview && !ruleError(rule, attributes)">
          {{ condition(rule) }}
          <div class="fields">
            <span v-for="v in samples" :key="v"
              >{{ choices[v] || v }} · {{ matches(rule, v) ? '命中' : '未命中' }}</span
            >
          </div>
        </div></template
      >
    </div>
    <template #before
      ><template v-if="step === 2"
        ><button
          class="action"
          @click="
            () => {
              step = 1
              error = ''
            }
          "
        >
          上一步</button
        ><button class="action" @click="next(true)">预览</button></template
      ></template
    >
  </Edit>
  <Edit
    v-if="plan"
    title="配置准入策略"
    accept="发布策略"
    @close="
      () => {
        plan = undefined
        end()
      }
    "
    @save="publish()"
  >
    <label class="stack">策略名称 *<input class="field" v-model="plan.name" /></label>
    <p class="hint">
      发布时采用下列规则的当前版本。自动驳回优先，人工复核需要审批节点。各库须手动升级。
    </p>
    <div v-for="r in data.rules" :key="r.id" class="stack">
      <label
        ><input
          type="checkbox"
          :checked="plan.rules.some((b) => b.rule.id === r.id)"
          :disabled="!r.enabled && !plan.rules.some((b) => b.rule.id === r.id)"
          @change="bind(r)"
        />
        {{ r.name }} v{{ r.version }} · {{ condition(r) }}
        {{ r.enabled ? '' : '（已停用）' }}</label
      >
      <select
        class="field"
        v-for="b in plan.rules.filter((b) => b.rule.id === r.id)"
        :key="b.rule.id"
        v-model="b.action"
        :aria-label="r.name + '命中动作'"
      >
        <option>人工复核</option>
        <option>自动驳回</option>
      </select>
    </div>
    <template #before><button class="action" @click="publish(true)">保存草稿</button></template>
  </Edit>
</template>
