<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { sizeText, MB } from '../../domain/documents'
import { useSettings, listing } from './shared'
import Edit from './Edit.vue'
import Pagination from '../admin/Pagination.vue'
const { data, can, save, begin, end } = useSettings()
const type = ref(''),
  selected = ref<string[]>([]),
  ids = ref<string[]>(),
  value = ref(0)
const { term, size, page, list, visible, search } = listing(
  () => data.value.libraries.filter((l) => !type.value || l.type === type.value),
  (x) => x.name,
)
const rows = computed(() => data.value.libraries.filter((l) => ids.value?.includes(l.id)))
const personal = computed(() => data.value.libraries.find((l) => l.id === 'personal'))
const blocked = computed(() => rows.value.filter((l) => l.used > value.value * 1024 * MB))
watch(visible, () => (selected.value = []))
function edit(keys: string[]) {
  ids.value = [...keys]
  value.value = rows.value.length === 1 ? rows.value[0].limit : data.value.limit
  begin()
}
async function submit() {
  const failed = blocked.value.map((l) => l.id)
  const valid = ids.value!.filter((id) => !failed.includes(id))
  if (ids.value!.length && !valid.length) return
  if (await save({ op: 'limit', value: value.value, ids: valid })) {
    ids.value = failed.length ? failed : undefined
    if (failed.length) begin()
  }
}
</script>
<template>
  <div class="fields">
    <input class="field" v-model="term" placeholder="知识库名称" @keydown.enter="search()" /><select
      class="field"
      aria-label="知识库类型"
      v-model="type"
      @change="page = 1"
    >
      <option value="">全部类型</option>
      <option v-for="v in new Set(data.libraries.map((l) => l.type))" :key="v">{{ v }}</option>
    </select>
    <button class="action" @click="search()">查询</button
    ><button
      class="text-action"
      @click="
        () => {
          type = ''
          search(true)
        }
      "
    >
      重置
    </button>
    <template v-if="can('修改')"
      ><button class="action push" :disabled="!selected.length" @click="edit(selected)">
        批量设置</button
      ><button class="action solid" @click="edit([])">默认配置</button></template
    >
  </div>
  <div class="fields hint">
    新库默认上限 {{ data.limit }} GB · 修改后仅对新建知识库生效。
    <button
      v-if="personal && can('修改')"
      class="text-action push"
      @click="save({ op: 'sample', mb: personal.sample ? 0 : 512 })"
    >
      {{ personal.sample ? '清除模拟占用' : '模拟个人库占用 512 MB' }}
    </button>
  </div>
  <div class="ad-grid pane">
    <table>
      <thead>
        <tr>
          <th>
            <input
              type="checkbox"
              aria-label="全选本页"
              :checked="!!visible.length && selected.length === visible.length"
              @change="
                () => {
                  selected = selected.length === visible.length ? [] : visible.map((l) => l.id)
                }
              "
            />
          </th>
          <th>名称</th>
          <th>创建人</th>
          <th>创建时间</th>
          <th>类型</th>
          <th>已用空间</th>
          <th>空间上限</th>
          <th>操作</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="l in visible" :key="l.id">
          <td><input type="checkbox" :aria-label="l.name" v-model="selected" :value="l.id" /></td>
          <td>{{ l.name }}</td>
          <td>{{ l.creator }}</td>
          <td>{{ l.created }}</td>
          <td>{{ l.type }}</td>
          <td>{{ sizeText(l.used) }}</td>
          <td>{{ l.limit }} GB</td>
          <td>
            <button v-if="can('修改')" class="text-action" @click="edit([l.id])">设置上限</button>
          </td>
        </tr>
      </tbody>
    </table>
    <div class="ad-empty" v-if="!list.length">暂无匹配知识库</div>
  </div>
  <Pagination v-model:size="size" v-model="page" :count="list.length" />
  <Edit
    v-if="ids"
    :title="ids.length ? '设置空间上限' : '默认配置'"
    :width="ids.length > 1 ? 560 : 384"
    :height="ids.length > 1 ? 450 : 325"
    :disabled="!!ids.length && blocked.length === ids.length"
    :accept="blocked.length && blocked.length < ids.length ? '仅保存有效行' : '保存'"
    @close="
      () => {
        ids = undefined
        end()
      }
    "
    @save="submit"
  >
    <label class="stack"
      >空间上限（GB）<input class="field" type="number" step="any" v-model.number="value"
    /></label>
    <p v-if="!ids.length" class="hint">当前默认 {{ data.limit }} GB，已有库的上限保持不变。</p>
    <div v-for="x in rows" :key="x.id">
      {{ x.name }} · {{ x.limit }} → {{ value }} GB
      <p v-if="blocked.includes(x)" class="field-error">
        上限不能低于已用空间 {{ sizeText(x.used) }}
      </p>
    </div></Edit
  >
</template>
