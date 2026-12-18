<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { useSession } from '../../application/session'
import Chat from './Chat.vue'
const route = useRoute(),
  s = useSession()
const app = computed(() => s.data?.agents.find((a) => a.id === route.params.appId))
const channel = route.query.preview ? '预览' : route.query.sdk ? 'SDK' : '站内'
</script>
<template>
  <Chat
    v-if="app?.display && (channel === '站内' || (app.sdk && (channel !== '预览' || app.edit)))"
    :app="app"
    :channel="channel"
  />
  <div v-else class="ag-empty">
    应用或渠道不可用。<RouterLink to="/agent" class="text-action">返回智能体</RouterLink>
  </div>
</template>
