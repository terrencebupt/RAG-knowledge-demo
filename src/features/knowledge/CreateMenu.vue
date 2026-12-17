<script setup lang="ts">
import MoreMenu from './MoreMenu.vue'
import { Plus, ChevronDown } from 'lucide-vue-next'
defineEmits<{ choose: [label: string] }>()
const options = [
  '创建文件夹',
  '创建空白文档',
  '模板创建文档',
  '创建在线 Excel',
  '新建 QA 对',
  '网页',
  '上传文件',
  '上传文件夹',
  '导入为在线文档',
  '批量导入 QA 对',
]
</script>
<template>
  <MoreMenu label="新建" text
    ><template #trigger><Plus />新建<ChevronDown /></template>
    <button v-for="label in options" :key="label" type="button" @click="$emit('choose', label)">
      {{ label }}
    </button></MoreMenu
  >
</template>
