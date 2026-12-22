<script setup lang="ts">
import { ref, computed } from 'vue'
import { Blocks, Cpu, Layers3 } from 'lucide-vue-next'
import { kinds, type Model } from '../../domain/system'
import { useSettings, listing, uid, clone } from './shared'
import Edit from './Edit.vue'
import Pagination from '../admin/Pagination.vue'
const { data, can, save, begin, end, ask } = useSettings()
type Row = (typeof data.value.models)[number]
const filters = [
  ['类别', ...kinds],
  ['来源', '内置', '自定义'],
  ['状态', '上架', '下架'],
  ['部署方式', '云端', '本地'],
]
const selected = ref<string[]>([])
function labels(x: Model) {
  return [x.kind, x.builtin ? '内置' : '自定义', x.enabled ? '上架' : '下架', x.location]
}
const { term, size, page, list, visible, search } = listing(
  () =>
    data.value.models.filter((x) =>
      labels(x).every((v, i) => !selected.value[i] || selected.value[i] === v),
    ),
  (x) => x.name + ' ' + x.code,
  true,
)
const form = ref<Model>(),
  existing = computed(() => data.value.models.find((x) => x.id === form.value?.id))
const test = ref<Model>(),
  result = ref(''),
  mode = ref('成功')
function edit(x?: Model, copy = false) {
  form.value = x
    ? clone(x)
    : {
        id: uid(),
        code: '',
        name: '',
        kind: '大语言',
        location: '本地',
        instance: '本地模拟',
        builtin: false,
        enabled: true,
        params: '{}',
        dimension: 0,
        note: '',
      }
  if (copy)
    Object.assign(form.value, {
      id: uid(),
      code: '',
      builtin: false,
      instance: '',
      params: '{}',
      name: x!.name + ' 副本',
      enabled: true,
    })
  if (!form.value.builtin) begin()
}
function impact(x: Row) {
  const r = x.refs
  return (
    '关联 ' +
    r.libs +
    ' 个库、' +
    r.flows +
    ' 个流程、' +
    r.apps +
    ' 个应用、' +
    r.global +
    ' 处全局配置。历史版本保留，现有配置请重新选择。'
  )
}
async function commit() {
  if (form.value && (await save({ op: 'model', value: form.value }))) form.value = undefined
}
</script>
<template>
  <div class="split">
    <aside class="tile stack">
      <div v-for="([title, ...items], i) in filters" :key="title" class="side">
        <h2>{{ title }}</h2>
        <button
          v-for="v in ['', ...items]"
          :key="v"
          :class="{ on: (selected[i] || '') === v }"
          @click="
            () => {
              selected[i] = v
              page = 1
            }
          "
        >
          {{ v || '全部' }}
        </button>
      </div>
    </aside>
    <section class="stack">
      <div class="fields">
        <input
          class="field"
          placeholder="模型名称或编码"
          v-model="term"
          @keydown.enter="search()"
        /><button class="action" @click="search()">查询</button
        ><button
          class="text-action"
          @click="
            () => {
              selected = []
              search(true)
            }
          "
        >
          重置</button
        ><button class="action solid push" v-if="can('新增')" @click="edit()">添加模型</button>
      </div>
      <div class="tiles">
        <article class="tile stack" v-for="x in visible" :key="x.id">
          <div class="fields">
            <span class="badge"
              ><component
                :is="x.kind === '大语言' ? Cpu : x.kind === 'Embedding' ? Blocks : Layers3" /></span
            ><span class="muted">{{ x.kind }}</span
            ><span class="status push" :class="{ off: !x.enabled }">{{
              x.enabled ? '上架' : '下架'
            }}</span>
          </div>
          <h3 :title="x.name">{{ x.name }}</h3>
          <p class="muted">
            {{ x.builtin ? '内置' : '自定义' }} · {{ x.location }} · {{ x.code }}
            {{ x.kind === 'Embedding' ? x.dimension + ' 维' : '' }}
          </p>
          <div class="bar">
            <button
              class="text-action"
              @click="
                () => {
                  test = x
                  result = ''
                  mode = '成功'
                }
              "
            >
              测试
            </button>
            <button class="text-action" v-if="x.builtin || can('修改')" @click="edit(x)">
              编辑
            </button>
            <button class="text-action" v-if="can('新增')" @click="edit(x, true)">复制</button>
            <button
              class="text-action"
              v-if="!x.builtin && can('修改')"
              @click="
                () => {
                  ask(x.enabled ? '下架模型' : '上架模型', impact(x), {
                    op: 'model',
                    value: { ...x, enabled: !x.enabled },
                  })
                }
              "
            >
              {{ x.enabled ? '下架' : '上架' }}
            </button>
            <button
              class="text-action danger"
              v-if="!x.builtin && can('删除')"
              @click="ask('删除模型', impact(x), { op: 'delete', list: 'models', ids: [x.id] })"
            >
              删除
            </button>
          </div>
        </article>
      </div>
      <div class="ad-empty" v-if="!list.length">暂无匹配模型</div>
      <Pagination cards v-model:size="size" v-model="page" :count="list.length" />
    </section>
  </div>
  <Edit
    v-if="form"
    :readonly="form.builtin"
    :width="1152"
    :height="627"
    :title="form.builtin ? '查看模型' : existing ? '编辑模型' : '添加模型'"
    @close="
      () => {
        form = undefined
        end()
      }
    "
    @save="commit"
  >
    <fieldset :disabled="form.builtin" class="columns" style="border: 0">
      <div class="stack">
        <h2>基本信息</h2>
        <label class="stack"
          >模型类型<select class="field" :disabled="!!existing" v-model="form.kind">
            <option v-for="k in kinds" :key="k">{{ k }}</option>
          </select></label
        >
        <label class="stack"
          >模型名称 *（最多 100 字）<input v-model="form.name" class="field"
        /></label>
        <label class="stack"
          >模型编码 *（最多 100 字）<input v-model="form.code" :disabled="!!existing" class="field"
        /></label>
        <label class="stack"
          >简介（最多 100 字）<textarea v-model="form.note" class="field" rows="3" />
        </label>
      </div>
      <div class="stack">
        <h2>模型配置</h2>
        <label class="stack"
          >部署方式<select v-model="form.location" class="field">
            <option>本地</option>
            <option>云端</option>
          </select></label
        >
        <label class="stack" v-if="form.kind === 'Embedding'"
          >向量维度 *<input type="number" class="field" v-model.number="form.dimension"
        /></label>
        <label class="stack"
          >模拟实例<input
            disabled
            v-model="form.instance"
            class="field"
            placeholder="保存时分配本地模拟实例"
        /></label>
        <label class="stack"
          >额外参数传递<textarea class="field" v-model="form.params" rows="4" />
        </label>
        <p class="hint">仅使用本地 JSON 样例，请勿填写密钥或真实连接信息。</p>
      </div>
    </fieldset></Edit
  >
  <Edit
    v-if="test"
    title="模型测试"
    accept="运行测试"
    @close="test = undefined"
    @save="result = test.enabled ? mode : '不可用'"
  >
    <h2>{{ test.name }}</h2>
    <label class="stack"
      >模拟结果<select v-model="mode" class="field" @change="result = ''">
        <option>成功</option>
        <option>不可用</option>
        <option>超时</option>
      </select></label
    >
    <p class="hint">本地模拟，不发送请求。{{ result ? '测试结果 · ' + result : '' }}</p></Edit
  >
</template>
