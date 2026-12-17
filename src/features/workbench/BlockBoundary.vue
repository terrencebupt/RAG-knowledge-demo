<script setup lang="ts">
import { ref, onErrorCaptured } from 'vue'
import StatePanel from '../../ui/StatePanel.vue'
defineProps<{ title: string; unavailable?: boolean }>()
const emit = defineEmits<{ retry: [] }>()
function retry() {
  failed.value = false
  emit('retry')
}
const failed = ref(false)
onErrorCaptured(() => {
  failed.value = true
  return false
})
</script>
<template>
  <div v-if="failed || unavailable" class="pane">
    <strong>{{ title }}</strong><StatePanel state="error" text="加载失败，请重试"
      ><button class="action" @click="retry">重试</button></StatePanel
    >
  </div>
  <slot v-else />
</template>
<style scoped>
.pane {
  padding: 18px;
}
</style>
