<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { useSession } from '../application/session'
const s = useSession(),
  route = useRoute()
const doc = computed(() =>
  s.data?.docs.find(
    (d) =>
      d.id === route.params.item &&
      (d.scope === '财务指南' ? 'finance' : 'office') === route.params.library,
  ),
)
</script>
<template>
  <section class="reader">
    <RouterLink to="/demo/tools">← 返回资料列表</RouterLink>
    <h1>{{ doc?.title || '资料暂不可访问' }}</h1>
    <p v-if="doc">{{ doc.text }}</p>
  </section>
</template>
