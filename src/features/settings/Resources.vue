<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { variables, expand } from '../../domain/agents'
import type { Copy, Resource } from '../../domain/management'
import { listing, pageSelection, useSettings, uid } from './shared'
import Pagination from '../admin/Pagination.vue'
import Edit from './Edit.vue'
const { section, office, begin, end, manage, request, can } = useSettings()
const key = section === 'prompt' ? 'prompt' : 'template',
  name = key === 'prompt' ? '提示词' : '文档模板'
const all = computed(() => office.value[key]),
  category = ref(''),
  form = ref<Copy & { id: string }>(),
  preview = ref<Copy>(),
  history = ref<Copy[]>([])
const groups = computed(() => [...new Set(all.value.map((v) => v.category))])
const { visible, term, size, page, list, query, search } = listing(
  () => all.value.filter((v) => !category.value || v.category === category.value),
  (v) => v.title,
)
const selected = pageSelection(visible, page, size, query)
watch(category, () => {
  selected.value = []
  page.value = 1
})
function edit(v?: Resource) {
  begin()
  form.value = {
    id: v?.id ?? uid(),
    title: v?.title ?? '',
    category: v?.category ?? '通用',
    text: v?.text ?? '',
  }
}
function show(v: Resource) {
  preview.value = v
  history.value = v.history
}
async function save() {
  if (form.value && (await manage({ page: key, value: form.value }))) {
    form.value = undefined
    category.value = ''
    search(true)
  }
}
function toggle(action: '停用' | '启用', ids: string[]) {
  request(action + name, `确认${action} ${ids.length} 项？已复制的内容不变。`, {
    page: key,
    action,
    ids: [...ids],
  })
}
</script>
<template>
  <div class="split">
    <aside class="tile side">
      <h2>{{ name }}</h2>
      <button :class="{ on: !category }" @click="category = ''">全部（{{ all.length }}）</button
      ><button v-for="g in groups" :key="g" :class="{ on: category === g }" @click="category = g">
        {{ g }}
      </button>
    </aside>
    <section class="stack" style="min-width: 0">
      <div class="fields">
        <input
          class="field"
          v-model="term"
          placeholder="标题检索"
          @keydown.enter="search()"
        /><button class="action" @click="search()">查询</button
        ><button
          class="text-action"
          @click="
            () => {
              category = ''
              search(true)
            }
          "
        >
          重置
        </button>
        <button
          class="action push"
          v-if="can('修改')"
          :disabled="!selected.length"
          @click="toggle('停用', selected)"
        >
          批量停用 {{ selected.length }}</button
        ><button class="action solid" v-if="can('新增')" @click="edit()">
          {{ key === 'prompt' ? '添加提示词' : '创建模板' }}
        </button>
      </div>
      <div class="ad-grid pane">
        <table>
          <thead>
            <tr>
              <th v-for="h in ['选择', '标题', '分类', '版本', '状态', '操作']" :key="h">
                {{ h }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="v in visible" :key="v.id">
              <td>
                <input
                  type="checkbox"
                  v-model="selected"
                  :value="v.id"
                  :aria-label="'选择 ' + v.title"
                />
              </td>
              <td>{{ v.title }}</td>
              <td>{{ v.category }}</td>
              <td>v{{ v.version }}</td>
              <td>{{ v.enabled ? '启用' : '停用' }}</td>
              <td>
                <div class="fields">
                  <button class="text-action" @click="show(v)">预览</button
                  ><template v-if="can('修改')"
                    ><button class="text-action" @click="edit(v)">编辑</button
                    ><button
                      class="text-action"
                      @click="toggle(v.enabled ? '停用' : '启用', [v.id])"
                    >
                      {{ v.enabled ? '停用' : '启用' }}
                    </button></template
                  ><button
                    class="text-action danger"
                    v-if="key === 'prompt' && can('删除') && 'refs' in v"
                    @click="
                      request('删除提示词', `关联 ${v.refs} 处配置，仍有引用时不可删除。`, {
                        page: key,
                        ids: [v.id],
                        action: '删除',
                      })
                    "
                  >
                    删除
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
        <p v-if="!list.length" class="ad-empty">暂无{{ name }}</p>
      </div>
      <Pagination v-model="page" v-model:size="size" :count="list.length" />
    </section>
  </div>
  <Edit
    v-if="form"
    :title="'编辑' + name"
    @close="
      () => {
        form = undefined
        end()
      }
    "
    @save="save"
    ><label class="stack">标题<input class="field" v-model="form.title" /></label
    ><label class="stack">分类<input class="field" v-model="form.category" /></label>
    <div v-if="key === 'prompt'" class="fields">
      插入变量<button
        class="text-action"
        v-for="v in variables"
        :key="v"
        @click="form.text += '{{' + v + '}}'"
      >
        {{ v }}
      </button>
    </div>
    <label class="stack">正文<textarea rows="7" class="field" v-model="form.text" /></label>
    <p class="hint" v-if="key === 'prompt'">
      预览 · {{ expand(form.text, '演示问题', '本地知识片段', Date.now()) }}
    </p></Edit
  >
  <Edit v-if="preview" readonly :title="preview.title" @close="preview = undefined"
    ><p style="white-space: pre-wrap">{{ preview.text }}</p>
    <details v-for="(v, i) in history" :key="i">
      <summary>历史版本 v{{ i + 1 }} · {{ v.title }}</summary>
      {{ v.text }}
    </details></Edit
  >
</template>
