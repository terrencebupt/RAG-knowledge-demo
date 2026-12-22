<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed } from 'vue'
import { calendar, profile } from '../app/navigation'
import { useSession } from '../application/session'
import StatePanel from '../ui/StatePanel.vue'
import { usePersonal } from './personal/usePersonal'
const { t, en } = usePersonal()
const session = useSession(),
  now = ref(new Date())
const message = computed(() =>
  en.value
    ? {
        hello: 'Hello, ' + (session.data?.displayName ?? profile[session.role].name),
        date: now.value.toLocaleDateString('en-US', {
          dateStyle: 'full',
          timeZone: 'Asia/Shanghai',
        }),
      }
    : calendar(now.value, session.data?.displayName ?? profile[session.role].name),
)
let tick: number
function update() {
  now.value = new Date()
  window.clearTimeout(tick)
  tick = window.setTimeout(update, 60000 - (now.value.getTime() % 60000))
}
onMounted(() => {
  update()
  document.addEventListener('visibilitychange', update)
})
onUnmounted(() => {
  window.clearTimeout(tick)
  document.removeEventListener('visibilitychange', update)
})
</script>
<template>
  <div class="portal-home">
    <header>
      <h1 :title="message.hello">{{ message.hello }}</h1>
      <p>{{ t('今天也辛苦了', 'Welcome back') }} · {{ message.date }}</p>
    </header>
    <div class="home-banner">
      <StatePanel :text="t('暂无 Banner', 'No banners')" image="/banner.svg" />
    </div>
    <h2>{{ t('推荐知识库', 'Recommended knowledge bases') }}</h2>
    <StatePanel :text="t('暂无推荐知识', 'No recommendations')" image="/books.svg" />
    <footer class="caption" v-if="session.data?.settings.brand.copyright">
      {{ session.data.settings.brand.copyright }}
    </footer>
  </div>
</template>
<style scoped>
.portal-home {
  padding: 0 var(--gutter);
}
header {
  height: 80px;
  padding-top: 12px;
}
h1 {
  font-size: 15px;
  line-height: 22.5px;
  font-weight: 600;
  white-space: nowrap;
  text-overflow: ellipsis;
  overflow: hidden;
}
p {
  font: var(--caption);
  color: var(--muted);
  margin-top: 2px;
}
.home-banner {
  display: grid;
  place-items: center;
  background: var(--subtle);
  border-radius: var(--radius-lg);
  aspect-ratio: 5;
  max-height: 320px;
  width: 100%;
}
h2 {
  font-size: 16px;
  font-weight: 500;
  line-height: 24px;
  margin: 34px 0 18px;
}
</style>
