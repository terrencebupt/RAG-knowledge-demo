<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { useSession } from '../../application/session'
import WorkPage from './WorkPage.vue'
import Chat from './Chat.vue'
const route = useRoute(),
  s = useSession()
const app = computed(() => s.data?.agents.find((a) => a.id === route.params.appId))
const mode =
  route.params.channelId ?? (route.query.preview ? 'preview' : route.query.sdk ? 'sdk' : 'use')
const channel =
  mode === 'preview' ? '预览' : mode === 'sdk' ? 'SDK' : mode === 'debug' ? '调试' : '站内'
const permitted = computed(
  () =>
    app.value &&
    (mode === 'debug'
      ? app.value.edit && app.value.kind !== '对话'
      : app.value.display &&
        (mode === 'use' ||
          (app.value.sdk && (mode === 'sdk' || (mode === 'preview' && app.value.edit))))),
)
</script>
<template>
  <WorkPage v-if="app && permitted && app.kind !== '对话'" :app="app" :channel="channel" />
  <Chat v-else-if="app && permitted" :app="app" :channel="channel" />
  <div v-else class="ag-empty">
    应用或渠道不可用。<RouterLink to="/agent" class="text-action">返回智能体</RouterLink>
  </div>
</template>
