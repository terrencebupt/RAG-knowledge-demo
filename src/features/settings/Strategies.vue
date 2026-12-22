<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { coverage, formats, immutable, type Strategy, type Engine } from '../../domain/system'
import { useSettings, listing, uid, clone } from './shared'
import Edit from './Edit.vue'
import Pagination from '../admin/Pagination.vue'
const { data, can, save, begin, end, rev } = useSettings()
const route = useRoute(),
  router = useRouter(),
  engines = computed(() => route.query.tab === 'engines')
const { term, size, page, list, visible, search } = listing(
  () => data.value.strategies,
  (x) => x.name,
)
const q = ref(''),
  filter = ref(''),
  detail = ref<(typeof data.value.strategies)[number]>(),
  form = ref<Strategy>(),
  engine = ref<Engine>(),
  message = ref(''),
  target = ref('')
const instances = (f: string) => data.value.engines.filter((e) => e.format === f && e.enabled)
const covered = (x: Strategy) => coverage(x, data.value.engines)
const missing = (x: Strategy) => formats.filter((f) => !covered(x).includes(f))
const rows = computed(() =>
  formats.filter(
    (f) => !filter.value || covered(form.value!).includes(f) === (filter.value === '已配置'),
  ),
)
function edit(x?: Strategy) {
  begin()
  filter.value = message.value = ''
  form.value = x
    ? clone(x)
    : {
        id: uid(),
        name: '',
        note: '',
        at: '',
        version: 0,
        mapping: Object.fromEntries(immutable.map((f) => [f, 'local-' + f])),
        params: {},
      }
}
function test(x: Strategy) {
  message.value =
    '本地解析测试 · ' +
    covered(x).length +
    ' 种成功，未配置类型跳过 ' +
    (missing(x).join('、') || '无')
}
let base = 0
async function go(f: string) {
  target.value = f
  q.value = f
  base = rev.value
  message.value = ''
  end()
  await router.push({ query: { tab: 'engines' } })
  begin()
  rev.value = base
}
watch(engines, () => {
  message.value = ''
  if (form.value) {
    begin()
    rev.value = base
  }
})
async function back() {
  end()
  await router.replace({ query: {} })
}
function add(f: string) {
  if (!form.value) begin()
  engine.value = { id: uid(), name: f + ' 模拟引擎', format: f, enabled: true }
}
async function submit() {
  const x = engine.value!
  if (await save({ op: 'engine', value: x })) {
    engine.value = undefined
    if (form.value) {
      base = data.value.rev
      begin()
      if (target.value === x.format) {
        form.value.mapping[x.format] = x.id
        filter.value = ''
        await back()
      }
    }
  }
}
async function publish() {
  if (form.value && (await save({ op: 'strategy', value: form.value }))) {
    form.value = detail.value = undefined
    message.value = '新版本已保存，请在知识库中手动选择。'
  }
}
</script>
<template>
  <div class="tabs">
    <button :class="{ on: !engines }" @click="back">解析策略</button
    ><button :class="{ on: engines }" @click="router.push({ query: { tab: 'engines' } })">
      解析引擎
    </button>
  </div>
  <template v-if="engines">
    <div class="fields">
      <input class="field" v-model="q" placeholder="类型或引擎名" /><button
        class="text-action"
        @click="q = ''"
      >
        重置</button
      ><button class="action push" v-if="form" @click="back">返回策略草稿</button>
    </div>
    <p v-if="message" class="hint">{{ message }}</p>
    <div class="tiles">
      <article
        class="tile stack"
        v-for="f in formats.filter((v) =>
          [v, ...instances(v).map((i) => i.name)]
            .join(' ')
            .toLowerCase()
            .includes(q.trim().toLowerCase()),
        )"
        :key="f"
      >
        <div class="fields">
          <h2>{{ f }}</h2>
          <span class="status push" :class="{ off: !instances(f).length }"
            >{{ instances(f).length }} 个可用实例</span
          >
        </div>
        <div v-for="i in instances(f)" :key="i.id" class="fields">
          {{ i.name
          }}<button class="text-action push" @click="message = i.name + ' · 模拟解析成功'">
            调试
          </button>
        </div>
        <p v-if="!instances(f).length" class="muted">暂无实例，解析时将跳过该类型</p>
        <div class="bar">
          <span v-if="immutable.includes(f)">内置限制项</span
          ><button v-else-if="can('新增')" class="text-action" @click="add(f)">配置实例</button>
        </div>
      </article>
    </div>
    <Edit
      v-if="engine"
      title="配置模拟实例"
      @close="
        () => {
          engine = undefined
          if (!form) end()
        }
      "
      @save="submit"
      ><label class="stack"
        >实例名称 · {{ engine.format }}<input class="field" v-model="engine.name"
      /></label>
      <p class="hint">使用本地解析样例，保存后可供新策略选用。</p></Edit
    >
  </template>
  <template v-else>
    <div class="fields">
      <input class="field" v-model="term" placeholder="策略名称" @keydown.enter="search()" /><button
        class="action"
        @click="search()"
      >
        查询</button
      ><button class="text-action" @click="search(true)">重置</button
      ><button class="action solid push" v-if="can('新增')" @click="edit()">新增策略</button>
    </div>
    <p class="hint" v-if="message && !detail && !form">{{ message }}</p>
    <div class="ad-grid pane">
      <table>
        <thead>
          <tr>
            <th>策略名称</th>
            <th>覆盖度</th>
            <th>绑定库</th>
            <th>更新时间</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="x in visible" :key="x.id + x.version">
            <td>{{ x.name }} · v{{ x.version }}</td>
            <td>
              <progress :value="covered(x).length" :max="formats.length" />
              {{ covered(x).length }}/{{ formats.length }}
            </td>
            <td>{{ x.bound }}</td>
            <td>{{ x.at }}</td>
            <td>
              <div class="fields">
                <button
                  class="text-action"
                  @click="
                    () => {
                      detail = x
                      message = ''
                    }
                  "
                >
                  详情</button
                ><button class="text-action" v-if="can('修改')" @click="edit(x)">编辑</button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
      <div v-if="!list.length" class="ad-empty">暂无匹配策略</div>
    </div>
    <Pagination v-model:size="size" v-model="page" :count="list.length" />
    <Edit
      v-if="detail && !form"
      title="策略详情"
      drawer
      readonly
      @close="
        () => {
          detail = undefined
          message = ''
        }
      "
    >
      <h2>{{ detail.name }} · v{{ detail.version }}</h2>
      <p>{{ detail.note }}</p>
      <h3>策略画像 · {{ covered(detail).length }}/{{ formats.length }}</h3>
      <p>已配置 · {{ covered(detail).join('、') }}</p>
      <p>缺少 · {{ missing(detail).join('、') || '无' }}</p>
      <p>内置限制项 · {{ immutable.join('、') }}</p>
      <div class="hint">绑定 {{ detail.bound }} 个库。新版本须手动切换，历史资料不会自动重跑。</div>
      <p v-if="message">{{ message }}</p>
      <template #before
        ><button class="action" @click="test(detail)">测试</button
        ><button v-if="can('修改')" class="action solid" @click="edit(detail)">
          编辑
        </button></template
      >
    </Edit>
    <Edit
      v-if="form"
      :title="form.version ? '编辑解析策略' : '新增解析策略'"
      :width="860"
      :height="583"
      @close="
        () => {
          form = undefined
          end()
          message = ''
        }
      "
      @save="publish"
    >
      <div class="columns">
        <label class="stack"
          >策略名称 *（最多 50 字）<input class="field" v-model="form.name" /></label
        ><label class="stack">描述（最多 150 字）<input class="field" v-model="form.note" /></label>
      </div>
      <div class="hint">
        当前覆盖 {{ covered(form).length }}/{{ formats.length }} · 保存为新版本。已有
        {{
          data.strategies.find((x) => x.id === form?.id && x.version === form.version)?.bound || 0
        }}
        个绑定库保留原版本。
      </div>
      <div class="fields">
        <button
          v-for="v in ['', '已配置', '未配置']"
          :key="v"
          class="action"
          :class="{ solid: filter === v }"
          @click="filter = v"
        >
          {{ v || '全部' }}</button><button class="text-action" @click="filter = ''">重置</button>
      </div>
      <p v-if="message">{{ message }}</p>
      <div class="fields" v-for="f in rows" :key="f">
        <b style="width: 90px">{{ f }}</b>
        <select
          class="field"
          :aria-label="f + ' 引擎'"
          v-model="form.mapping[f]"
          :disabled="immutable.includes(f)"
        >
          <option :value="undefined">不处理</option>
          <option v-for="e in instances(f)" :key="e.id" :value="e.id">{{ e.name }}</option>
        </select>
        <span v-if="immutable.includes(f)">内置限制项</span>
        <template v-else
          ><input
            class="field"
            v-if="form.mapping[f]"
            :aria-label="f + ' 参数'"
            v-model="form.params[f]"
            placeholder="解析参数（可选）"
          /><span v-if="!instances(f).length" class="muted">暂无可用实例</span
          ><button class="text-action push" @click="go(f)">配置{{ f }}引擎</button></template
        >
      </div>
      <template #before><button class="action" @click="test(form)">测试</button></template>
    </Edit>
  </template>
</template>
