<script setup lang="ts">
defineProps<{ total: number; size: number; page: number }>()
defineEmits<{ change: [n: number] }>()
</script>
<template>
  <div class="actions muted">
    共 {{ total }} 条 · 每页 {{ size }} 条<button
      class="action"
      :disabled="page <= 1"
      @click="$emit('change', page - 1)"
    >
      上一页</button
    >{{ page }} / {{ Math.max(1, Math.ceil(total / size))
    }}<button class="action" :disabled="page * size >= total" @click="$emit('change', page + 1)">
      下一页
    </button>
  </div>
</template>
