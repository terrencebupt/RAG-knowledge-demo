<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { Database, Plus } from 'lucide-vue-next'
import type { LibraryView } from '../../domain/knowledge'
import { tables, sources } from '../../domain/advanced'
import { saveAdvanced, useLibrary } from './library'
const props = defineProps<{ library: LibraryView }>()
const { s, base } = useLibrary(),
  db = computed(() => props.library.connection)
const source = ref(db.value?.source ?? ''),
  tested = ref(''),
  table = ref(tables[0]),
  fields = ref<string[]>([]),
  name = ref('')
const models = computed(() => db.value?.models.filter((m) => m.source === db.value?.source) ?? [])
watch(source, () => (tested.value = ''))
watch(table, () => (fields.value = []))
async function connect(active: boolean) {
  if (
    await saveAdvanced(props.library, {
      op: 'connect',
      active,
      source: active ? source.value : db.value!.source,
    })
  ) {
    fields.value = []
    name.value = tested.value = ''
  }
}
async function add() {
  if (
    await saveAdvanced(props.library, {
      op: 'model',
      model: {
        name: name.value,
        columns: fields.value,
        source: source.value,
        table: table.value.name,
      },
    })
  ) {
    fields.value = []
    name.value = ''
  }
}
</script>
<template>
  <div class="inner stack">
    <div class="line">
      <h1>{{ library.name }}</h1>
      <span class="tag">数据库直连 · 模拟环境</span>
    </div>
    <p v-if="library.level < 5" class="caption">数据源和模型仅对管理人员开放。</p>
    <template v-else>
      <section class="section stack">
        <div class="fields">
          <Database :size="18" />
          <h2>当前源 · {{ db?.source || '暂未连接' }}</h2>
          <span v-if="db" class="tag">{{ db.active ? '可用' : '已停用' }}</span><button
            v-if="db?.active"
            class="danger push"
            @click="connect(false)"
          >
            停用数据源
          </button>
        </div>
        <p class="caption">请选择本地模拟源，无需输入连接地址或凭据。</p>
        <div class="fields">
          <select aria-label="模拟数据源" class="field" style="width: 240px" v-model="source">
            <option value="">选择数据源</option>
            <option v-for="v in sources" :key="v">{{ v }}</option></select
          ><button
            class="action"
            :disabled="!source"
            @click="tested = source === sources[2] ? '验证失败，请更换数据源' : '验证成功'"
          >
            测试连接</button
          ><button
            class="action primary"
            :disabled="tested !== '验证成功' || s.busy"
            @click="connect(true)"
          >
            保存连接</button
          ><span :class="tested === '验证成功' ? 'tag' : 'field-error'">{{ tested }}</span>
        </div>
      </section>
      <section class="stack">
        <div class="line">
          <h2>数据模型 · {{ models.length }}</h2>
          <RouterLink class="text-action" v-if="db?.active && models.length" :to="base + '/debug'"
            >知识调试 →</RouterLink
          >
        </div>
        <div class="subtle stack" v-if="db?.active && source === db.source">
          <div class="fields">
            <input
              class="field"
              style="width: 230px"
              aria-label="模型名称"
              v-model.trim="name"
              placeholder="模型名称"
            /><select class="field" style="width: 170px" aria-label="样例表" v-model="table">
              <option v-for="t in tables" :key="t.name" :value="t">{{ t.name }}</option>
            </select>
          </div>
          <div class="fields">
            开放字段<label v-for="c in table.columns" :key="c"
              ><input type="checkbox" :value="c" v-model="fields" /> {{ c }}</label
            ><button
              class="action primary push"
              :disabled="!name || !fields.length || s.busy"
              @click="add"
            >
              <Plus />创建模型
            </button>
          </div>
        </div>
        <p class="caption" v-else>请先验证并保存可用的模拟源。</p>
        <div class="matrix" v-if="models.length">
          <table>
            <thead>
              <tr>
                <th>模型名称</th>
                <th>表名</th>
                <th>类型</th>
                <th>开放字段</th>
                <th>所属源</th>
                <th>状态</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="m in models" :key="m.name">
                <td>{{ m.name }}</td>
                <td>{{ m.table }}</td>
                <td>直连</td>
                <td>{{ m.columns.join('、') }}</td>
                <td>{{ m.source }}</td>
                <td>{{ db?.active ? '可用' : '不可用' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section></template
    >
  </div>
</template>
