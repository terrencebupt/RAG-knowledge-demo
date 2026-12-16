import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { createRouter, createWebHistory } from 'vue-router'
import App from './App.vue'
import './style.css'
const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', redirect: '/home' },
    { path: '/home', name: '数据与任务', component: () => import('./features/WorkspacePage.vue') },
    {
      path: '/knowledge/A/X/preview',
      name: '文档预览',
      component: () => import('./features/PdfPage.vue'),
    },
    { path: '/flow/add/P', name: '流程画布', component: () => import('./features/FlowPage.vue') },
    {
      path: '/demo/tools',
      name: '权限与会话',
      component: () => import('./features/SessionPage.vue'),
    },
    {
      path: '/knowledge/:library/:item/preview',
      name: '资料阅读',
      component: () => import('./features/ReaderPage.vue'),
    },
    { path: '/:pathMatch(.*)*', name: '页面未找到', component: { render: () => null } },
  ],
})
createApp(App).use(createPinia()).use(router).mount('#app')
