<script setup lang="ts">
import SurfaceLayer from './SurfaceLayer.vue'
defineProps<{ title: string; accept: string; cancel?: string }>()
defineEmits<{ close: []; confirm: [] }>()
</script>
<template>
  <SurfaceLayer :title="title" locked :width="400" @close="$emit('close')">
    <slot />
    <template #actions
      ><button class="action" data-first @click="$emit('close')">{{ cancel ?? '取消' }}</button>
      <button class="action solid" @click="$emit('confirm')">{{ accept }}</button></template
    >
  </SurfaceLayer>
</template>
