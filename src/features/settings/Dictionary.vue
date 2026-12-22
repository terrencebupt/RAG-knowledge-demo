<script setup lang="ts">
import { ref, computed } from 'vue'
import type { Dict } from '../../domain/system'
import { useSettings, listing, clone, uid } from './shared'
import Edit from './Edit.vue'
import Pagination from '../admin/Pagination.vue'
const { data, can, save, ask, begin, end } = useSettings()
const { term, size, page, list, visible, search } = listing(
  () => data.value.dictionary,
  (x) => [x.key, x.name, x.value].join(' '),
)
const form = ref<Dict>(),
  locked = computed(() => !!data.value.dictionary.find((x) => x.id === form.value?.id)?.refs)
function edit(x?: Dict) {
  begin()
  form.value = x
    ? clone(x)
    : { id: uid(), key: '', type: '业务标签', name: '', value: '', enabled: true, note: '', at: '' }
}
async function commit() {
  if (form.value && (await save({ op: 'dict', value: form.value }))) form.value = undefined
}
</script>
<template>
  <div class="fields">
    <input
      class="field"
      v-model="term"
      placeholder="字典键、显示名或值"
      @keydown.enter="search()"
    /><button class="action" @click="search()">查询</button
    ><button class="text-action" @click="search(true)">重置</button
    ><button class="action solid push" v-if="can('新增')" @click="edit()">新建字典项</button>
  </div>
  <div class="ad-grid pane">
    <table>
      <thead>
        <tr>
          <th>类型</th>
          <th>字典键</th>
          <th>显示名</th>
          <th>值</th>
          <th>状态</th>
          <th>修改时间</th>
          <th>操作</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="x in visible" :key="x.id">
          <td>{{ x.type }}</td>
          <td>{{ x.key }}</td>
          <td :title="x.note">{{ x.name }}</td>
          <td>{{ x.value }}</td>
          <td>{{ x.enabled ? '启用' : '停用' }}</td>
          <td>{{ x.at }}</td>
          <td>
            <div class="fields">
              <template v-if="can('修改')"
                ><button class="text-action" @click="edit(x)">编辑</button
                ><button
                  class="text-action"
                  @click="save({ op: 'dict', value: { ...x, enabled: !x.enabled } })"
                >
                  {{ x.enabled ? '停用' : '启用' }}
                </button></template
              ><button
                class="text-action danger"
                v-if="can('删除')"
                @click="
                  () => {
                    ask(
                      '删除字典项',
                      x.name + ' · 关联 ' + x.refs + ' 处。存在依赖时请先解除引用。',
                      { op: 'delete', list: 'dictionary', ids: [x.id] },
                    )
                  }
                "
              >
                删除
              </button>
            </div>
          </td>
        </tr>
      </tbody>
    </table>
    <div v-if="!list.length" class="ad-empty">暂无匹配条目</div>
  </div>
  <Pagination v-model:size="size" v-model="page" :count="list.length" />
  <Edit
    v-if="form"
    :title="form.at ? '编辑字典项' : '新建字典项'"
    @close="
      () => {
        form = undefined
        end()
      }
    "
    @save="commit"
  >
    <div class="columns">
      <label class="stack" v-for="k in ['type', 'key', 'name', 'value'] as const" :key="k"
        >{{ { type: '类型', key: '字典键', name: '显示名', value: '值' }[k] }} *<input
          class="field"
          :disabled="locked && k !== 'name'"
          v-model="form[k]"
      /></label>
    </div>
    <label class="stack">描述<textarea class="field" v-model="form.note" /></label
    ><label><input type="checkbox" v-model="form.enabled" /> 启用</label>
    <div class="hint">
      业务记录按稳定值匹配。{{
        locked ? '已有引用，类型、键和值已锁定。' : '停用后不再作为新选项。'
      }}
    </div></Edit
  >
</template>
