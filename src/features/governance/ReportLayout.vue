<script setup lang="ts">
import { ArrowLeft } from 'lucide-vue-next'
import type { LibraryView } from '../../domain/knowledge'
defineProps<{ library: LibraryView; title: string; analytics?: boolean }>()
</script>
<template>
  <div class="report">
    <aside>
      <h2 class="cut" :title="library.name">{{ library.name }}</h2>
      <RouterLink class="plain" :to="'/knowledge/' + library.id + '/home'"
        ><ArrowLeft :size="16" />返回知识库</RouterLink
      >
      <div class="caption">{{ title }}</div>
      <nav class="tabs" :aria-label="title"><slot name="tabs" /></nav>
    </aside>
    <div class="gov inner stack" :class="{ analytics }"><slot /></div>
  </div>
</template>
<style scoped>
.report {
  display: grid;
  grid-template-columns: 250px minmax(0, 1fr);
  min-height: 100dvh;
}
aside {
  padding: 24px 12px;
  border-right: 1px solid var(--line);
  position: sticky;
  top: 0;
  height: 100dvh;
  overflow: auto;
}
aside h2,
.caption,
aside .plain {
  margin: 0 12px 16px;
}
.caption {
  margin-top: 16px;
  margin-bottom: 8px;
}
.tabs {
  display: grid;
  gap: 4px;
}
.tabs :slotted(a) {
  display: block;
  padding: 10px 12px;
  border-radius: 8px;
  color: var(--secondary);
}
.tabs :slotted(a:hover) {
  background: var(--aside);
}
.tabs :slotted(a.router-link-exact-active) {
  font-weight: 500;
  color: var(--kb-accent);
  background: var(--tint);
}
@media (max-width: 1350px) {
  .report {
    grid-template-columns: 210px minmax(0, 1fr);
  }
}
</style>
