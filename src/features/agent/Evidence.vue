<script setup lang="ts">
import { BookOpen } from 'lucide-vue-next'
import type { Source } from '../../domain/agents'
defineProps<{ source: Source }>()
</script>
<template>
  <RouterLink class="ag-cite" :to="source.path"
    ><BookOpen :size="16" /> {{ source.scope }} / {{ source.title }} · v{{ source.v }} · 第
    {{ source.page }} 页 · 切片 {{ source.index + 1 }}<small>{{ source.quote }}</small></RouterLink
  >
</template>
