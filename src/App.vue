<script setup lang="ts">
import { useSession } from './application/session'
import { roles, type Role } from './domain/model'
import { useRouter } from 'vue-router'
import {
  Database,
  BookOpen,
  Workflow,
  ShieldCheck,
  RotateCcw,
  LogOut,
  ChevronDown,
  CircleCheck,
  TriangleAlert,
} from 'lucide-vue-next'
const session = useSession(),
  router = useRouter()
const pages = [
  ['数据与任务', Database, '/home'],
  ['文档预览', BookOpen, '/knowledge/A/X/preview'],
  ['流程画布', Workflow, '/flow/add/P'],
  ['权限与会话', ShieldCheck, '/demo/tools'],
] as const
void session.refresh()
async function choose(event: Event) {
  const v = (event.target as HTMLSelectElement).value as Role
  await session.choose(v)
  await router.replace(v === 'a' ? '/home' : '/demo/tools')
}
function reset() {
  if (session.data && confirm('恢复所有演示身份与初始样本？当前本地修改将被清除。'))
    void session.act({ kind: 'reset', fail: false, seq: session.data.seq })
}
</script>
<template>
  <header>
    <div class="brand">
      <img src="/mark.svg" alt="" width="35" /><b>知识管理平台</b><span>DEV02</span>
    </div>
    <nav>
      <RouterLink v-for="[name, icon, path] in pages" :key="path" :to="path"
        ><component :is="icon" />{{ name }}</RouterLink
      >
    </nav>
    <div class="tools">
      <button
        v-if="session.data?.active && session.role === 'a'"
        class="icon"
        aria-label="复位"
        title="复位"
        @click="reset"
      >
        <RotateCcw />
      </button>
      <label class="identity"
        ><span>{{ roles[session.role][0] }}</span
        ><select aria-label="演示身份" :value="session.role" @change="choose">
          <option v-for="(name, key) in roles" :key="key" :value="key">{{ name }}</option></select
        ><ChevronDown
      /></label>
      <button
        v-if="session.data?.active"
        class="icon"
        aria-label="退出"
        title="退出会话"
        @click="session.act({ kind: 'logout' })"
      >
        <LogOut />
      </button>
    </div>
  </header>
  <main :class="{ masked: session.blocked }">
    <section v-if="!session.data" class="empty">正在打开本地数据…</section>
    <section v-else-if="!session.data.active" class="empty">
      <h2>当前会话已退出</h2>
      <p>从右上角切换身份，或重新进入当前演示会话。</p>
      <button class="primary" @click="session.act({ kind: 'login' })">重新进入</button>
    </section>
    <section v-else-if="$route.name === '页面未找到'" class="empty">
      <h2>页面未找到</h2>
      <RouterLink to="/home">返回验证台</RouterLink>
    </section>
    <RouterView v-else :key="session.data.context.epoch + session.role + $route.path" />
  </main>
  <div v-if="session.notice" role="status" class="toast" :class="{ warn: session.error }">
    <TriangleAlert v-if="session.error" /><CircleCheck v-else />{{ session.notice }}
  </div>
</template>
