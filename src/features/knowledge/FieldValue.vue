<script setup lang="ts">
import { computed } from 'vue'
import { useSession } from '../../application/session'
defineOptions({ inheritAttrs: false })
const value = defineModel<string>(),
  props = defineProps<{ name: string; disabled?: boolean }>()
const s = useSession(),
  field = computed(() => s.data?.catalog.fields.find((v) => v.name === props.name))
</script>
<template>
  <select
    v-if="field?.kind === '枚举'"
    v-bind="$attrs"
    class="field"
    :disabled="disabled || !field.enabled"
    v-model="value"
  >
    <option value="">请选择</option>
    <option v-for="x in field.values" :key="x">{{ x }}</option>
  </select>
  <input
    v-else
    v-bind="$attrs"
    class="field"
    v-model="value"
    :disabled="disabled || !field?.enabled"
    :type="field?.kind === '日期' ? 'date' : 'text'"
    maxlength="200"
  />
</template>
