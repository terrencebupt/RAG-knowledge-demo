<script setup lang="ts">
import { ref, computed } from 'vue'
import { Monitor, Tablet, Smartphone } from 'lucide-vue-next'
import ConfirmBox from '../../ui/ConfirmBox.vue'
import { usePersonal } from './usePersonal'
const { account, t, act, time, s } = usePersonal()
const devices = computed(() =>
  [...account.value.devices].sort((a, b) =>
    a.id === 'current' ? -1 : b.id === 'current' ? 1 : b.last - a.last,
  ),
)
const others = computed(() =>
  devices.value.filter((d) => !d.offline && d.id !== 'current').map((d) => d.id),
)
const pending = ref<string[]>(),
  fail = ref(false),
  failed = ref<string[]>([])
async function disconnect() {
  const ids = pending.value!
  const skip = fail.value ? ids.at(-1) : undefined
  if (await act({ op: 'disconnect', ids, fail: skip })) {
    pending.value = undefined
    fail.value = false
    failed.value = ids.filter((id) => others.value.includes(id))
  }
}
</script>
<template>
  <div class="stack pc">
    <div class="fields">
      <strong>{{ t('在线') }} {{ others.length + 1 }} / 5</strong
      ><span class="caption">{{ t('本地模拟，不操作真实设备', 'Simulated devices only') }}</span>
      <button class="action push" :disabled="!others.length" @click="pending = [...others]">
        {{ t('登出所有其他设备') }}
      </button>
    </div>
    <div class="card" v-for="d in devices" :key="d.id">
      <div class="fields">
        <component
          :is="d.id === 'tablet' ? Tablet : d.id === 'mobile' ? Smartphone : Monitor"
          :size="18"
        /><b>{{ d.name }}</b
        ><span :class="d.offline ? 'tag-small' : 'chip'">{{ t(d.offline ? '离线' : '在线') }}</span>
        <span class="push caption" v-if="d.id === 'current'">{{ t('当前设备') }}</span><button
          v-else
          class="text-action push"
          :disabled="!!d.offline"
          @click="pending = [d.id]"
        >
          {{ t('登出') }}
        </button>
      </div>
      <small>上海 · 192.0.2.*** · {{ t('登录次数', 'Logins') }} {{ d.count }}</small
      ><small
        >{{ t('首次登录', 'First login') }} {{ time(d.first) }} · {{ t('最后活动', 'Last active') }}
        {{ time(d.last) }}</small
      ><small v-if="d.offline">{{ t('登出') }} {{ time(d.offline) }}</small>
    </div>
    <button
      class="action"
      v-if="failed.some((id) => others.includes(id))"
      @click="pending = failed.filter((id) => others.includes(id))"
    >
      {{ t('重试未登出的设备', 'Retry failed devices') }}
    </button>
    <details class="tools">
      <summary>{{ t('模拟设备变化', 'Device simulation') }}</summary>
      <div class="fields">
        <button class="action" @click="act({ op: 'devices' })" :disabled="devices.length >= 5">
          {{ t('增加两台样例设备', 'Add two devices') }}</button><label
          ><input type="checkbox" v-model="fail" />{{
            t('模拟最后一台登出失败', 'Fail the last sign-out')
          }}</label
        >
      </div>
    </details>
    <ConfirmBox
      v-if="pending"
      :title="t('登出')"
      :accept="t('确认')"
      :cancel="t('取消')"
      @close="pending = undefined"
      @confirm="disconnect"
      >{{
        t(
          `将模拟登出 ${pending.length} 台其他设备，当前设备保持在线。`,
          `Sign out ${pending.length} other devices? This device stays online.`,
        )
      }}
      <p v-if="s.error" class="field-error">{{ s.notice }}</p></ConfirmBox
    >
  </div>
</template>
