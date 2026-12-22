<script setup lang="ts">
import { ref, computed } from 'vue'
import { BookOpen } from 'lucide-vue-next'
import { lookup, type Terms } from '../../domain/system'
import { useSettings, listing, clone, uid } from './shared'
import Edit from './Edit.vue'
import Pagination from '../admin/Pagination.vue'
const { data, can, save, ask, begin, end } = useSettings()
const type = ref(''),
  form = ref<Terms>(),
  bound = ref(''),
  raw = ref(''),
  result = ref('')
const { term, size, page, list, visible, search } = listing(
  () => data.value.terms.filter((x) => !type.value || x.type === type.value),
  (x) => x.name,
  true,
)
const enabled = computed(() => data.value.terms.filter((x) => x.enabled))
function run() {
  const t = enabled.value.find((x) => x.id === bound.value),
    word = t && lookup(t, raw.value)
  result.value =
    '原词「' +
    raw.value +
    '」 · ' +
    (t ? t.name + ' v' + t.version : '未绑定') +
    ' · ' +
    (word ? '命中标准词「' + word + '」' : '无匹配，沿用原词')
}
function edit(x?: Terms) {
  begin()
  form.value = x
    ? clone(x)
    : {
        id: uid(),
        type: type.value || '行业',
        version: 0,
        enabled: true,
        name: '',
        rows: [{ word: '', detail: '' }],
      }
}
async function commit() {
  if (form.value && (await save({ op: 'terms', value: form.value }))) form.value = undefined
}
</script>
<template>
  <div class="split">
    <aside class="tile side" aria-label="术语库分类">
      <h2>术语库类型</h2>
      <button
        v-for="v in ['', '行业', '同义词库']"
        :key="v"
        :class="{ on: type === v }"
        :aria-pressed="type === v"
        @click="
          () => {
            type = v
            page = 1
          }
        "
      >
        {{ v || '全部' }}
      </button>
    </aside>
    <section class="stack">
      <div class="fields">
        <input
          class="field"
          placeholder="术语库名称"
          v-model="term"
          @keydown.enter="search()"
        /><button class="action" @click="search()">查询</button
        ><button
          class="text-action"
          @click="
            () => {
              type = ''
              search(true)
            }
          "
        >
          重置</button
        ><button class="action solid push" v-if="can('新增')" @click="edit()">新建术语库</button>
      </div>
      <div class="hint stack">
        <div class="fields">
          本地检索样例<select class="field" v-model="bound" aria-label="绑定术语库">
            <option value="">不绑定</option>
            <option v-for="x in enabled" :key="x.id" :value="x.id">
              {{ x.name }} v{{ x.version }}
            </option></select
          ><input class="field" placeholder="输入原词" v-model="raw" @keydown.enter="run" /><button
            class="action"
            :disabled="!raw.trim()"
            @click="run"
          >
            检索
          </button>
        </div>
        <p v-if="result">上次检索 · {{ result }}</p>
      </div>
      <div class="tiles">
        <article class="tile stack" v-for="x in visible" :key="x.id">
          <div class="fields">
            <span class="badge"><BookOpen /></span><b>{{ x.type }}</b
            ><span class="status push" :class="{ off: !x.enabled }">{{
              x.enabled ? '已启用' : '已停用'
            }}</span>
          </div>
          <h3>{{ x.name }} · v{{ x.version }}</h3>
          <details>
            <summary>{{ x.rows.length }} 条术语</summary>
            <p v-for="r in x.rows" :key="r.word">{{ r.word }} · {{ r.detail }}</p>
          </details>
          <div class="bar">
            <template v-if="can('修改')"
              ><button class="text-action" @click="edit(x)">编辑</button
              ><button
                class="text-action"
                @click="save({ op: 'terms', value: { ...x, enabled: !x.enabled } })"
              >
                {{ x.enabled ? '停用' : '启用' }}
              </button></template
            ><button
              class="text-action danger push"
              v-if="can('删除')"
              @click="ask('删除术语库', x.name, { op: 'delete', list: 'terms', ids: [x.id] })"
            >
              删除
            </button>
          </div>
        </article>
      </div>
      <p v-if="!list.length" class="ad-empty">暂无匹配术语库</p>
      <Pagination cards v-model:size="size" v-model="page" :count="list.length" />
    </section>
  </div>
  <Edit
    v-if="form"
    :title="form.version ? '编辑术语库' : '新建术语库'"
    :width="660"
    @close="
      () => {
        form = undefined
        end()
      }
    "
    @save="commit"
  >
    <div class="columns">
      <label class="stack">术语库名称 *<input class="field" v-model="form.name" /></label
      ><label class="stack"
        >类型<select
          class="field"
          v-model="form.type"
          :disabled="!!form.version"
          @change="form.rows = [{ word: '', detail: '' }]"
        >
          <option>行业</option>
          <option>同义词库</option>
        </select></label
      >
    </div>
    <div class="fields" v-for="(r, i) in form.rows" :key="i">
      {{ i + 1 }}<input class="field" placeholder="标准词" v-model="r.word" /><input
        class="field"
        :placeholder="form.type === '行业' ? '术语解释' : '别名，用顿号隔开'"
        v-model="r.detail"
      /><button class="text-action" @click="form.rows.splice(i, 1)">移除</button>
    </div>
    <button class="action" @click="form.rows.push({ word: '', detail: '' })">添加术语</button></Edit
  >
</template>
