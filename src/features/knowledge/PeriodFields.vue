<script setup lang="ts">
import { ref, watch } from 'vue'
import type { Period } from '../../domain/documents'
const value = defineModel<Period>({ required: true })
const custom = ref(!!value.value.start)
if (value.value.start.length === 10) {
  const end = new Date(Date.parse(value.value.end) + 86400000).toISOString().slice(0, 10)
  value.value = { start: value.value.start + 'T00:00', end: end + 'T00:00' }
}
watch(custom, () => {
  value.value = { start: '', end: '' }
})
defineExpose({ invalid: () => custom.value && (!value.value.start || !value.value.end) })
</script>
<template>
  <div class="fields">
    <strong>有效期</strong
    ><label><input type="radio" v-model="custom" :value="false" /> 永久有效</label
    ><label><input type="radio" v-model="custom" :value="true" /> 指定时间</label>
    <template v-if="custom"
      ><input type="datetime-local" aria-label="生效时间" v-model="value.start" class="field" /> 至
      <input type="datetime-local" aria-label="失效时间" v-model="value.end" class="field" /><small
        class="caption"
        >北京时间，结束时刻失效</small
      ></template
    >
  </div>
</template>
<style scoped>
.field {
  width: 205px;
}
</style>
