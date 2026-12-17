<script setup lang="ts">
import { ref } from 'vue'
import type { LibraryView, ItemView } from '../../domain/knowledge'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
import AccessEditor from './AccessEditor.vue'
defineProps<{ library: LibraryView; target: ItemView }>()
defineEmits<{ close: [] }>()
const form = ref<InstanceType<typeof AccessEditor>>()
</script>
<template>
  <SurfaceLayer title="权限" :width="640" :height="600" locked @close="form?.requestClose()"
    ><AccessEditor ref="form" :library="library" :target="target" @close="$emit('close')"
  /></SurfaceLayer>
</template>
