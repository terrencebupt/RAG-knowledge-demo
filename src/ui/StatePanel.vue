<script setup lang="ts">
import { Inbox, LoaderCircle, LockKeyhole, AlertCircle } from 'lucide-vue-next'
defineProps<{
  text: string
  image?: string
  state?: 'empty' | 'loading' | 'denied' | 'error' | 'no-results'
}>()
</script>
<template>
  <div class="state-panel" :role="state === 'error' ? 'alert' : 'status'">
    <img
      v-if="image"
      :src="image"
      alt=""
      @error="($event.target as HTMLImageElement).style.visibility = 'hidden'"
    />
    <component
      v-else
      :is="
        state === 'loading'
          ? LoaderCircle
          : state === 'denied'
            ? LockKeyhole
            : state === 'error'
              ? AlertCircle
              : Inbox
      "
      :size="30"
      :stroke-width="1.4"
    />
    <h2 v-if="state === 'denied'">{{ text }}</h2>
    <span v-else>{{ text }}</span><slot />
  </div>
</template>
<style scoped>
.state-panel {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 32px 0;
  font: var(--normal);
  color: var(--muted);
}
h2 {
  font-size: 16px;
}
img {
  display: block;
  width: 144px;
  height: 76.8px;
}
</style>
