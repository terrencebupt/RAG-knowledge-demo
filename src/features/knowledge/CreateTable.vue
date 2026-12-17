<script setup lang="ts">
import { computed, ref } from 'vue'
import type { LibraryView } from '../../domain/knowledge'
import { checkFields, type Field } from '../../domain/advanced'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
import { saveAdvanced, useLibrary } from './library'
const props = defineProps<{ library: LibraryView }>()
const emit = defineEmits<{ close: []; done: [] }>()
const { s } = useLibrary(),
  revision = props.library.revision
const name = ref(''),
  fields = ref<Field[]>([])
function add() {
  fields.value.push({ name: '', type: '文本', required: true })
}
add()
const issue = computed(() => checkFields(fields.value))
async function save() {
  if (
    await saveAdvanced(
      props.library,
      { op: 'table', name: name.value, fields: fields.value },
      revision,
    )
  )
    emit('done')
}
</script>
<template>
  <SurfaceLayer title="创建结构表" :width="660" @close="emit('close')">
    <form class="kb stack" @submit.prevent="save">
      <label class="label">表名<input data-first class="field" v-model.trim="name" /></label>
      <div class="line">
        <strong>字段定义</strong
        ><button type="button" class="text-action" @click="add">添加字段</button>
      </div>
      <div class="line" v-for="(f, i) in fields" :key="i">
        <input
          class="field"
          placeholder="字段名称"
          :aria-label="'字段名称 ' + (i + 1)"
          v-model.trim="f.name"
        />
        <select
          class="field"
          style="width: 110px"
          v-model="f.type"
          :aria-label="'字段类型 ' + (i + 1)"
        >
          <option>文本</option>
          <option>数字</option>
          <option>日期</option>
        </select>
        <label style="flex: none"><input type="checkbox" v-model="f.required" /> 必填</label
        ><button
          type="button"
          class="danger"
          style="flex: none"
          :disabled="fields.length === 1"
          @click="fields.splice(i, 1)"
        >
          移除
        </button>
      </div>
      <p v-if="issue || s.error" class="field-error">{{ issue || s.notice }}</p>
      <button class="action primary push" :disabled="!name || !!issue || s.busy">确认创建</button>
    </form></SurfaceLayer
  >
</template>
