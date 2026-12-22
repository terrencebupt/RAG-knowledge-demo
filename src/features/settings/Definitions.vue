<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { listing, pageSelection, useSettings, clone, uid } from './shared'
import { builtins, type Definition } from '../../domain/managedFields'
import type { Label } from '../../domain/management'
import { roles } from '../../domain/model'
import Edit from './Edit.vue'
import ConfirmBox from '../../ui/ConfirmBox.vue'
import Pagination from '../admin/Pagination.vue'
const { section, office, begin, end, manage, request, can } = useSettings()
const tags = section === 'tag',
  kind = ref(''),
  field = ref<Definition>(),
  tag = ref<Label>(),
  values = ref(''),
  pending = ref<Definition['kind']>(),
  confirm = ref(false)
type Row = (typeof office.value.fields)[number] | (typeof office.value.tags)[number]
const rows = computed<Row[]>(() => (tags ? office.value.tags : office.value.fields))
const { term, list, visible, search, query, page, size } = listing(
  () => rows.value.filter((v) => !kind.value || kind.value === v.kind),
  (v) => v.name + ('key' in v ? v.key : ''),
)
const chosen = pageSelection(visible, page, size, query)
watch(kind, () => {
  chosen.value = []
  page.value = 1
})
const old = computed(() => office.value.tags.find((v) => v.id === tag.value?.id))
function edit(x?: Row) {
  begin()
  if (x) {
    if ('key' in x) {
      field.value = clone(x)
      values.value = x.values.join('，')
    } else tag.value = clone(x)
  } else if (tags)
    tag.value = {
      id: uid(),
      name: '',
      group: '默认组',
      kind: '业务',
      enabled: true,
      scopes: ['知识库', '文档', '应用'],
    }
  else {
    field.value = {
      id: uid(),
      name: '',
      key: '',
      kind: '文本',
      enabled: true,
      scope: '全部',
      values: [],
    }
    values.value = ''
  }
}
function close() {
  tag.value = field.value = undefined
  end()
}
function typeChange(event: Event) {
  const el = event.target as HTMLSelectElement
  const next = el.value as Definition['kind']
  if (values.value) {
    pending.value = next
    el.value = field.value!.kind
  } else field.value!.kind = next
}
async function submit(force = false) {
  if (
    tag.value &&
    old.value?.refs &&
    !force &&
    old.value.scopes.some((v) => !tag.value!.scopes.includes(v))
  ) {
    confirm.value = true
    return
  }
  confirm.value = false
  if (field.value) {
    if (
      await manage({
        page: 'metadata',
        value: { ...field.value, values: values.value.split(/[,，\n]/) },
      })
    )
      close()
  } else if (tag.value && (await manage({ page: 'tag', value: tag.value }))) close()
}
function batch(action: '停用' | '启用') {
  request('批量' + action, `只处理选中的 ${chosen.value.length} 项，不删除业务对象。`, {
    page: 'tag',
    ids: [...chosen.value],
    action,
  })
}
</script>
<template>
  <div class="fields">
    <input
      class="field"
      v-model="term"
      :placeholder="tags ? '标签名称' : '字段名或 Key'"
      @keydown.enter="search()"
    /><select class="field" v-model="kind" aria-label="类型筛选">
      <option value="">全部类型</option>
      <option v-for="v in new Set(rows.map((x) => x.kind))" :key="v">{{ v }}</option></select
    ><button class="action" @click="search()">查询</button
    ><button
      class="text-action"
      @click="
        () => {
          kind = ''
          search(true)
        }
      "
    >
      重置</button
    ><template v-if="tags && can('修改')"
      ><button
        class="action"
        v-for="v in ['启用', '停用'] as const"
        :key="v"
        :disabled="!chosen.length"
        @click="batch(v)"
      >
        批量{{ v }}
      </button></template
    ><button class="action solid push" v-if="can('新增')" @click="edit()">
      {{ tags ? '新增标签' : '新建字段' }}
    </button>
  </div>
  <div class="ad-grid pane">
    <table>
      <thead>
        <tr>
          <th
            v-for="h in [
              ...(tags
                ? ['选择', '标签名', '类型', '组', '范围', '创建人 / 时间', '修改人 / 时间']
                : ['字段名', 'Key', '录入方式', '值类型', '业务范围', '枚举值']),
              '引用',
              '状态',
              '操作',
            ]"
            :key="h"
          >
            {{ h }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="x in visible" :key="x.id">
          <template v-if="'key' in x"
            ><td>{{ x.name }}</td>
            <td>{{ x.key }}</td>
            <td>{{ x.kind === '枚举' ? '选择' : '输入' }}</td>
            <td>{{ x.kind }}</td>
            <td>{{ x.scope }}</td>
            <td>{{ x.values.join('、') || '—' }}</td></template
          ><template v-else
            ><td>
              <input
                type="checkbox"
                v-model="chosen"
                :value="x.id"
                :aria-label="'选择 ' + x.name"
              />
            </td>
            <td>{{ x.name }}</td>
            <td>{{ x.kind }}</td>
            <td>{{ x.group }}</td>
            <td>{{ x.scopes.join('、') }}</td>
            <td>{{ roles[x.creator] }}<br />{{ x.created }}</td>
            <td>{{ roles[x.by] }}<br />{{ x.updated }}</td></template
          >
          <td>{{ x.refs }}</td>
          <td>{{ x.enabled ? '启用' : '停用' }}</td>
          <td>
            <span v-if="!tags && builtins.some((v) => v.id === x.id)">内置</span>
            <div class="fields" v-else-if="can('修改')">
              <button class="text-action" @click="edit(x)">编辑</button
              ><button
                class="text-action"
                @click="
                  request(
                    '变更可用状态',
                    `关联 ${x.refs} 处，停用不清空历史。`,
                    'key' in x
                      ? { page: 'metadata', value: { ...x, enabled: !x.enabled } }
                      : { page: 'tag', action: x.enabled ? '停用' : '启用', ids: [x.id] },
                  )
                "
              >
                {{ x.enabled ? '停用' : '启用' }}
              </button>
            </div>
          </td>
        </tr>
      </tbody>
    </table>
    <div class="ad-empty" v-if="!list.length">暂无匹配记录</div>
  </div>
  <Pagination v-model="page" v-model:size="size" :count="list.length" />
  <Edit v-if="field" title="字段定义" @close="close" @save="submit()"
    ><label class="stack">字段名<input class="field" v-model="field.name" /></label
    ><label class="stack">Key<input class="field" v-model="field.key" /></label
    ><label class="stack"
      >值类型<select class="field" :value="field.kind" @change="typeChange">
        <option v-for="v in ['文本', '数字', '日期', '枚举']" :key="v">{{ v }}</option>
      </select></label
    ><label class="stack" v-if="field.kind === '枚举'"
      >枚举值<input placeholder="用逗号分隔" class="field" v-model="values" /></label
    ><label class="stack"
      >业务范围<select class="field" v-model="field.scope">
        <option>全部</option>
        <option>通用知识库</option>
        <option>结构化知识库</option>
      </select></label
    ></Edit
  >
  <Edit v-if="tag" title="标签设置" @close="close" @save="submit()"
    ><label class="stack">标签名<input class="field" v-model="tag.name" /></label
    ><label class="stack">类型<input class="field" v-model="tag.kind" /></label
    ><label class="stack">组<input class="field" v-model="tag.group" /></label>
    <div class="fields">
      <label v-for="v in ['知识库', '文档', '应用']" :key="v"
        ><input type="checkbox" v-model="tag.scopes" :value="v" /> {{ v }}</label
      >
    </div>
    <p class="caption">已绑定 {{ old?.refs ?? 0 }} 个对象</p></Edit
  >
  <ConfirmBox
    v-if="pending && field"
    title="清除枚举值？"
    accept="确认切换"
    @close="pending = undefined"
    @confirm="
      () => {
        field!.kind = pending!
        pending = undefined
        values = ''
      }
    "
    >新类型不使用这些候选值。</ConfirmBox
  >
  <ConfirmBox
    v-if="confirm"
    title="缩小适用范围"
    accept="确认变更"
    @close="confirm = false"
    @confirm="submit(true)"
    >已关联 {{ old?.refs }} 个对象，原引用保留，失效标签需重选。</ConfirmBox
  >
</template>
