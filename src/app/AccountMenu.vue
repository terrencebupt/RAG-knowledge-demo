<script setup lang="ts">
import { ref, nextTick, computed } from 'vue'
import { useRouter } from 'vue-router'
import {
  Settings,
  Download,
  ListChecks,
  Bot,
  CircleHelp,
  Monitor,
  Bell,
  Languages,
  LockKeyhole,
  LogOut,
  ChevronRight,
} from 'lucide-vue-next'
import FormField from '../ui/FormField.vue'
import { hasUnsaved, useDirtyGuard } from '../ui/useDirtyGuard'
import { profile, canEnter, admin } from './navigation'
import SurfaceLayer from '../ui/SurfaceLayer.vue'
import ConfirmBox from '../ui/ConfirmBox.vue'
import Downloads from '../features/personal/Downloads.vue'
import Queue from '../features/personal/Queue.vue'
import Assistant from '../features/personal/Assistant.vue'
import Devices from '../features/personal/Devices.vue'
import Support from '../features/personal/Support.vue'
import { usePersonal } from '../features/personal/usePersonal'
import type { Locale } from '../domain/personal'
const { s, t, act, account } = usePersonal()
const emit = defineEmits<{ close: [] }>()
const router = useRouter()
const user = {
  ...profile[s.role],
  name: (s.data?.displayName ?? profile[s.role].name).trim() || '访客',
}
const sections = [
  [
    ['管理中心', Settings],
    ['下载中心', Download],
    ['任务队列', ListChecks],
  ],
  [
    ['AI 助手', Bot],
    ['帮助与支持', CircleHelp],
    ['我的设备', Monitor],
    ['通知', Bell],
  ],
  [['语言', Languages]],
  [
    ['修改密码', LockKeyhole],
    ['退出登录', LogOut],
  ],
] as const
const landing = admin.find((i) => canEnter(s.role, i.path, s.data?.rights))?.path
const items = sections
  .flatMap((g, n) => g.map(([label, icon]) => ({ label, icon, n })))
  .filter((i) => i.label !== '管理中心' || !!landing)
const action = ref('')
const secondary = ref(''),
  fail = ref(false),
  fault = ref(''),
  invalid = ref(''),
  password = ref(''),
  repeat = ref(''),
  old = ref('')
const dirty = computed(() => !!(password.value || repeat.value || old.value))
const { confirming, requestClose, decide } = useDirtyGuard(dirty, close)
function close() {
  emit('close')
}
const submenu = computed(() => ['帮助与支持', '语言'].includes(action.value))
function open(label: string) {
  if (label === '管理中心' || label === '通知') {
    close()
    router.push(label === '通知' ? '/inbox' : landing!)
    return
  }
  action.value = label === '退出登录' && hasUnsaved() ? '放弃更改' : label
}
function move(e: KeyboardEvent) {
  const buttons = Array.from((e.currentTarget as HTMLElement).querySelectorAll('button'))
  const pos = buttons.indexOf(document.activeElement as HTMLButtonElement)
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault()
    buttons[(pos + (e.key === 'ArrowUp' ? -1 : 1) + buttons.length) % buttons.length]?.focus()
  }
  if (
    e.key === 'ArrowRight' &&
    pos >= 0 &&
    !action.value &&
    ['帮助与支持', '语言'].includes(items[pos].label)
  )
    open(items[pos].label)
  if (e.key === 'ArrowLeft' && submenu.value) back()
}
function back() {
  action.value = ''
  fault.value = ''
  fail.value = false
}
async function language(locale: Locale) {
  if (fail.value) {
    fail.value = false
    fault.value = t(
      '语言资源加载失败，请重新选择以重试',
      'Failed to load language. Select again to retry.',
    )
    return
  }
  if (await act({ op: 'language', locale })) close()
  else fault.value = s.notice
}
function issue(id: string, msg: string) {
  invalid.value = id
  fault.value = msg
  nextTick(() => document.getElementById(id)?.focus())
}
async function change() {
  if (!['DemoNew1', 'DemoOld1'].includes(password.value))
    return issue('new-pass', t('请使用预置演示值 DemoNew1', 'Use the preset DemoNew1'))
  if (old.value !== 'DemoOld1')
    return issue('old-pass', t('原演示密码不正确', 'Incorrect demo selection'))
  if (password.value === old.value)
    return issue('new-pass', t('新旧不能相同', 'Choose a different value'))
  if (password.value !== repeat.value)
    return issue('repeat-pass', t('两次输入不一致', 'Values do not match'))
  if (fail.value) {
    fail.value = false
    return issue('repeat-pass', t('模拟保存失败，请重试', 'Simulated failure. Try again.'))
  }
  if (hasUnsaved(dirty)) {
    secondary.value = 'discard'
    return
  }
  await save()
}
async function save() {
  secondary.value = ''
  if (await act({ op: 'password' })) close()
  else fault.value = s.notice
}
</script>
<template>
  <SurfaceLayer
    v-if="!action || submenu"
    mode="menu"
    :width="224"
    :title="t('用户菜单')"
    @close="close"
  >
    <div role="menu" @keydown="move">
      <div class="who">
        {{ user.name }} <small>{{ user.code }}</small>
      </div>
      <button
        v-for="(item, i) in items"
        :key="item.label"
        role="menuitem"
        :data-first="i === 0 ? true : null"
        :class="{ divide: i === 0 || item.n !== items[i - 1].n }"
        @click="open(item.label)"
      >
        <component :is="item.icon" :size="16" />{{ t(item.label)
        }}<ChevronRight
          v-if="['语言', '帮助与支持'].includes(item.label)"
          class="more"
          :size="14"
        /><span
          aria-hidden="true"
          class="more caption"
          v-else-if="item.label === '通知' && s.data?.unread.length"
          >{{ s.data.unread.length }}</span
        >
      </button>
    </div></SurfaceLayer
  >
  <SurfaceLayer v-if="submenu" mode="menu" :width="224" submenu :title="t(action)" @close="back">
    <div role="menu" @keydown="move">
      <template v-if="action === '语言'">
        <button
          v-for="(label, key) in { zh: '简体中文', en: 'English' }"
          :key="key"
          role="menuitemradio"
          :data-first="key === 'zh' ? true : null"
          :aria-checked="account.locale === key"
          @click="language(key)"
        >
          {{ label }}<span class="more" v-if="account.locale === key">✓</span>
        </button>
        <label class="caption"
          ><input type="checkbox" v-model="fail" />{{
            t('模拟加载失败', 'Simulate failure')
          }}</label
        >
        <p v-if="fault" role="alert" class="field-error">{{ fault }}</p></template
      >
      <template v-else
        ><button
          role="menuitem"
          v-for="(label, i) in ['使用反馈', '授权信息', '版本记录']"
          :key="label"
          :data-first="i === 0 ? true : null"
          @click="secondary = label"
        >
          {{ t(label) }}
        </button></template
      >
    </div></SurfaceLayer
  >
  <Support v-if="secondary === '使用反馈'" @close="secondary = ''" />
  <SurfaceLayer v-else-if="submenu && secondary" :title="t(secondary)" @close="secondary = ''">
    <p v-if="secondary === '授权信息'">
      {{
        t(
          '本地演示授权 · 仅虚构身份和样例数据，不连接生产服务。',
          'Local demo only. No production service is connected.',
        )
      }}
    </p>
    <div v-else class="stack">
      <p>DEV17 · {{ t('个人中心与文件领取', 'Personal center and downloads') }}</p>
      <p>DEV16 · {{ t('组织权限与资产交接', 'Access policies and asset transfers') }}</p>
    </div></SurfaceLayer
  >
  <ConfirmBox
    v-if="action === '放弃更改' || secondary === 'discard'"
    title="更改尚未保存"
    accept="放弃更改"
    cancel="继续编辑"
    @close="secondary ? (secondary = '') : close()"
    @confirm="secondary ? save() : (action = '退出登录')"
    >当前页面还有未保存的更改，退出后将丢失。</ConfirmBox
  >
  <ConfirmBox
    v-if="action === '退出登录'"
    :title="t(action)"
    :accept="t('退出')"
    :cancel="t('取消')"
    @close="close"
    @confirm="s.act({ kind: 'logout' })"
    >{{
      t(
        '确认退出当前演示会话？共享此会话的标签将一起退出，已保存的数据仍会保留。',
        'Sign out of all tabs sharing this session? Saved data will be retained.',
      )
    }}</ConfirmBox
  >
  <SurfaceLayer
    v-if="action && !submenu && !['放弃更改', '退出登录'].includes(action)"
    :key="action"
    :title="t(action)"
    :width="
      action === '下载中心' ? 1150 : action === '任务队列' ? 920 : action === '我的设备' ? 650 : 480
    "
    :locked="action === '修改密码'"
    :mode="action === 'AI 助手' ? 'drawer' : 'modal'"
    @close="requestClose"
  >
    <Downloads v-if="action === '下载中心'" /><Queue
      v-else-if="action === '任务队列'"
      @close="close"
      @downloads="open('下载中心')"
    /><Devices v-else-if="action === '我的设备'" /><Assistant v-else-if="action === 'AI 助手'" />
    <form
      v-else-if="action === '修改密码'"
      class="stack"
      autocomplete="off"
      novalidate
      @input="fault = ''"
      @submit.prevent="change"
    >
      <p class="field-error">
        {{
          t(
            '仅演示，请勿输入真实密码。使用预置示例 DemoNew1。',
            'Demo only. Use DemoNew1, not a real password.',
          )
        }}
      </p>
      <FormField
        v-slot="{ attrs }"
        id="old-pass"
        :label="t('原演示密码', 'Old demo value')"
        required
        :error="invalid === 'old-pass' ? fault : ''"
        ><select v-bind="attrs" v-model="old" class="field">
          <option value="">{{ t('请选择', 'Choose') }}</option>
          <option>DemoOld1</option>
          <option>DemoWrong</option>
        </select></FormField
      >
      <FormField
        v-slot="{ attrs }"
        id="new-pass"
        :label="t('新演示密码', 'New demo value')"
        required
        :error="invalid === 'new-pass' ? fault : ''"
        ><input
          v-bind="attrs"
          v-model="password"
          type="password"
          maxlength="8"
          class="field"
          data-first
          autocomplete="new-password"
      /></FormField>
      <FormField
        v-slot="{ attrs }"
        id="repeat-pass"
        :label="t('确认演示密码', 'Repeat demo value')"
        required
        :error="invalid === 'repeat-pass' ? fault : ''"
        ><input
          v-bind="attrs"
          v-model="repeat"
          type="password"
          maxlength="8"
          class="field"
          autocomplete="new-password"
      /></FormField>
      <div class="fields">
        <button
          type="button"
          class="text-action"
          @click="
            () => {
              old = 'DemoOld1'
              password = repeat = 'DemoNew1'
              fault = ''
            }
          "
        >
          {{ t('填入有效样例', 'Fill valid example') }}</button><label
          ><input type="checkbox" v-model="fail" />{{
            t('模拟保存失败', 'Simulate failure')
          }}</label
        >
      </div>
      <button class="action solid">{{ t('确认') }}</button>
      <ConfirmBox
        v-if="confirming"
        title="更改尚未保存"
        accept="放弃更改"
        cancel="继续编辑"
        @close="decide(false)"
        @confirm="decide(true)"
        >关闭后将清除当前输入。</ConfirmBox
      >
    </form>
  </SurfaceLayer>
</template>
<style scoped>
[role='menu'] {
  padding: 4px 5px 6px;
}
.who {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  padding: 7px 9px;
  font-weight: 500;
}
.who small {
  color: var(--muted);
  margin-left: 10px;
}
:is([role='menuitem'], [role='menuitemradio']) {
  position: relative;
  display: flex;
  width: 100%;
  height: 29px;
  align-items: center;
  gap: 10px;
  padding: 0 9px;
  border-radius: 6px;
  text-align: left;
  font-size: 13px;
}
.divide {
  margin-top: 8px;
}
.divide:before {
  content: '';
  position: absolute;
  top: -5px;
  left: 0;
  right: 0;
  border-top: 1px solid var(--line);
}
:is([role='menuitem'], [role='menuitemradio']):hover,
:is([role='menuitem'], [role='menuitemradio']):focus-visible {
  background: var(--subtle);
  outline: none;
}
.more {
  margin-left: auto;
}
</style>
