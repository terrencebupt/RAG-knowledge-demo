<script setup lang="ts">
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
import { useSettings } from './shared'
const { error, conflict, data, rev, s } = useSettings()
defineProps<{
  title: string
  width?: number
  height?: number
  drawer?: boolean
  readonly?: boolean
  accept?: string
  disabled?: boolean
}>()
defineEmits<{ close: []; save: [] }>()
</script>
<template>
  <SurfaceLayer
    :title
    :width="width ?? 560"
    :height
    :locked="!readonly"
    :mode="drawer ? 'drawer' : 'modal'"
    @close="$emit('close')"
  >
    <div class="sys ad stack">
      <slot />
      <p v-if="error" class="field-error" role="alert">{{ error }}</p>
      <p v-if="conflict" class="hint">
        草稿 v{{ rev }} · 最新 v{{ data.rev }}，请取消后重载最新内容。
      </p>
    </div>
    <template #actions
      ><slot name="before" /><button class="action" :disabled="s.busy" @click="$emit('close')">
        {{ readonly ? '关闭' : '取消' }}</button
      ><button
        class="action solid"
        v-if="!readonly"
        :disabled="s.busy || disabled"
        @click="$emit('save')"
      >
        {{ accept || '保存' }}
      </button></template
    >
  </SurfaceLayer>
</template>
