<script setup lang="ts">
import { defineAsyncComponent, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useSession } from './application/session'
import { roles, type Role } from './domain/model'
import AppShell from './app/AppShell.vue'
const DemoShell = defineAsyncComponent(() => import('./DemoShell.vue'))
const session = useSession(),
  router = useRouter()
const selected = ref<Role>(session.role)
watch(
  () => session.role,
  (role) => (selected.value = role),
)
async function enter() {
  await session.choose(selected.value)
  if (session.data && !session.data.active) await session.act({ kind: 'login' })
  if (session.data?.active) await router.replace('/home')
}
void session.refresh()
</script>
<template>
  <DemoShell v-if="$route.meta.lab" />
  <template v-else>
    <div v-if="!session.data" class="center-page">
      <p>{{ session.error ? '本地数据无法打开' : '正在打开本地数据…' }}</p>
      <button v-if="session.error" class="action" @click="session.refresh()">重试</button>
    </div>
    <div v-else-if="!session.data.active" class="center-page">
      <form class="login stack" @submit.prevent="enter">
        <img src="/mark.svg" width="40" alt="" />
        <h1>选择演示身份</h1>
        <p>{{ session.data.enabled ? '当前会话已退出' : '账号已禁用，请选择其他身份' }}</p>
        <select v-model="selected" aria-label="演示身份">
          <option v-for="(label, id) in roles" :key="id" :value="id">{{ label }}</option>
        </select>
        <button class="action solid">进入知识管理平台</button>
      </form>
    </div>
    <AppShell
      v-else
      :class="{ masked: session.blocked }"
      :key="
        session.data.context.epoch +
        session.role +
        session.data.context.session +
        '-' +
        ($route.meta.layout === 'admin'
          ? session.data?.rights.join(',')
          : session.data.authRevision)
      "
    />
    <div v-if="session.notice" class="feedback" :role="session.error ? 'alert' : 'status'">
      {{ session.notice
      }}<button class="icon-btn" aria-label="关闭提示" @click="session.notice = ''">×</button>
    </div>
  </template>
</template>
