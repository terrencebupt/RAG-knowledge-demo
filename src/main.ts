import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { createRouter, createWebHistory } from 'vue-router'
import App from './App.vue'
import { routes } from './app/routes'
import './ui/system.css'
import './style.css'

const router = createRouter({ history: createWebHistory(), routes })
router.afterEach((to, _, failure) => {
  if (failure) return
  if (!history.state.aisEntry)
    history.replaceState({ ...history.state, aisEntry: crypto.randomUUID() }, '')
  document.title = String(to.meta.title ?? to.name ?? '首页') + ' · 知识管理平台'
})
const app = createApp(App).use(createPinia()).use(router)
void router.isReady().then(() => app.mount('#app'))
