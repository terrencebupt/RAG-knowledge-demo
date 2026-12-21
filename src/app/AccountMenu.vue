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
import { useDirtyGuard } from '../ui/useDirtyGuard'
import { profile, canEnter, admin } from './navigation'
import { runLabel } from '../domain/execution'
import { useSession } from '../application/session'
import SurfaceLayer from '../ui/SurfaceLayer.vue'
import ConfirmBox from '../ui/ConfirmBox.vue'
import StatePanel from '../ui/StatePanel.vue'
import { collect } from '../application/service'
import TaskControl from '../features/knowledge/TaskControl.vue'
import { available, itemPath } from '../domain/knowledge'
const tasks = computed(
  () =>
    s.data?.knowledge.libraries.flatMap((l) =>
      l.items
        .filter((i) => i.access >= 4 && i.versions?.at(-1)?.attempts.length && available(l, i))
        .map((i) => ({ l, i })),
    ) ?? [],
)
const flowJobs = computed(() => s.data?.studio.jobs.filter((j) => j.exec) ?? [])
const batches = computed(() => {
  const groups = new Map<string, typeof tasks.value>()
  for (const entry of tasks.value) {
    const key = entry.i.versions!.at(-1)!.batch ?? entry.i.id
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(entry)
  }
  return Array.from(groups, ([id, rows]) => {
    const count = (stage: string) => rows.filter(({ i }) => i.process === stage).length
    const success = count('处理完成'),
      fail = count('处理失败'),
      cancel = count('已取消')
    return { id, rows, success, fail, cancel, pending: rows.length - success - fail - cancel }
  })
})
const emit = defineEmits<{ close: [] }>()
const s = useSession(),
  router = useRouter()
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
const action = ref(''),
  menu = ref<HTMLElement>()
const question = ref(''),
  answer = ref(''),
  password = ref(''),
  repeat = ref(''),
  fault = ref('')
const dirty = computed(() => !!password.value || !!repeat.value)
const { confirming, requestClose, decide } = useDirtyGuard(dirty, close)
const invalid = ref('')
function close() {
  emit('close')
}
function open(label: string) {
  if (label === '通知' || label === '管理中心') {
    close()
    router.push(label === '通知' ? '/inbox' : landing!)
    return
  }
  action.value = label
}
function move(e: KeyboardEvent) {
  const buttons = Array.from(menu.value!.querySelectorAll('button'))
  const pos = buttons.indexOf(document.activeElement as HTMLButtonElement)
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault()
    buttons[(pos + (e.key === 'ArrowUp' ? -1 : 1) + buttons.length) % buttons.length].focus()
  }
  if (e.key === 'ArrowRight' && pos >= 0 && ['帮助与支持', '语言'].includes(items[pos].label))
    open(items[pos].label)
}
async function exit() {
  if (await s.act({ kind: 'logout' })) close()
}
function change() {
  if (Array.from(new Intl.Segmenter('zh').segment(password.value)).length < 8) {
    invalid.value = 'new-pass'
    fault.value = '演示密码至少 8 个字符'
    nextTick(() => document.getElementById('new-pass')?.focus())
    return
  }
  if (password.value !== repeat.value) {
    invalid.value = 'repeat-pass'
    fault.value = '两次输入不一致'
    nextTick(() => document.getElementById('repeat-pass')?.focus())
    return
  }
  close()
  s.notify('模拟校验通过，未更改真实密码')
}
async function download(i: number) {
  try {
    const blob = await collect(s.data!.context, i === 0)
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = i ? '办公支持.txt' : '财务指南.txt'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  } catch {
    fault.value = '文件已失效'
  }
}
function ask() {
  if (!question.value.trim()) return
  answer.value =
    question.value.includes('下载') || question.value.includes('导出')
      ? '从左下角用户菜单打开下载中心，领取已完成的文件。'
      : '试试询问“导出后在哪里领取”。本地助手只提供预设帮助。'
}
</script>
<template>
  <SurfaceLayer v-if="!action" mode="menu" :width="224" title="用户菜单" @close="close">
    <div ref="menu" role="menu" @keydown="move">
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
        <component :is="item.icon" :size="16" />{{ item.label
        }}<ChevronRight
          v-if="['语言', '帮助与支持'].includes(item.label)"
          class="more"
          :size="14"
        />
      </button>
    </div>
  </SurfaceLayer>
  <ConfirmBox
    v-else-if="action === '退出登录'"
    title="退出登录"
    accept="退出"
    @close="close"
    @confirm="exit"
    >确认退出当前演示会话？共享此会话的标签将一起退出，已保存的数据仍会保留。</ConfirmBox
  >
  <SurfaceLayer
    v-else
    :title="action"
    :locked="action === '修改密码'"
    :mode="action === 'AI 助手' ? 'drawer' : 'modal'"
    @close="requestClose"
  >
    <div class="stack">
      <template v-if="action === '下载中心'">
        <template v-if="s.role === 'b'"
          ><div v-for="(ok, i) in s.data?.downloads" :key="i" class="fields">
            {{ i ? '办公支持' : s.data?.finance ? '财务指南' : '受限资料'
            }}<button class="action" :disabled="!ok" @click="download(i)">
              {{ ok ? '领取' : '已作废' }}
            </button>
          </div></template
        >
        <StatePanel v-else text="暂无下载任务"
      /></template>
      <template v-else-if="action === '任务队列'">
        <template v-if="s.data?.production?.run"
          ><strong>{{ s.data.production.title }}</strong>
          <p>{{ s.data.production.run.id }} · {{ s.data.production.run.state }}</p>
          <RouterLink to="/demo/workspace" class="text-action">查看入库任务</RouterLink></template
        >
        <template v-if="flowJobs.length"
          ><strong>知识加工</strong>
          <div v-for="j in flowJobs.slice(0, 6)" :key="j.id" class="stack">
            <RouterLink
              class="text-action"
              :to="'/knowledge-production/processing/runs?job=' + j.id"
              @click="emit('close')"
              >{{ j.id }} · p{{ j.n }} · {{ runLabel(j) }}</RouterLink
            >
          </div></template
        >
        <section class="stack" v-for="batch in batches" :key="batch.id">
          <small class="caption" v-if="batch.rows.length > 1"
            >本批 {{ batch.rows.length }} 项 · 成功 {{ batch.success }} · 失败 {{ batch.fail }} ·
            进行中 {{ batch.pending }} · 取消 {{ batch.cancel }} · 跳过 0</small
          >
          <div class="kb stack" v-for="{ l, i } in batch.rows" :key="i.id">
            <RouterLink class="text-action" :to="itemPath(l.id, i)" @click="emit('close')">{{
              i.name
            }}</RouterLink><small class="caption"
              >{{ l.name }} · {{ i.versions?.at(-1)?.at.replace('T', ' ') }} ·
              {{ i.versions?.at(-1)?.attempts.at(-1)?.id.slice(0, 8) }}</small
            ><TaskControl detail :item="i" :library="l" />
          </div>
        </section>
        <StatePanel
          v-if="!tasks.length && !flowJobs.length && !s.data?.production?.run"
          text="暂无任务"
      /></template>
      <form v-else-if="action === 'AI 助手'" class="stack" @submit.prevent="ask">
        <p>本地帮助 · 预设问答</p>
        <input
          v-model="question"
          class="field"
          placeholder="导出后在哪里领取？"
          data-first
          aria-label="输入问题"
        /><button class="action solid" :disabled="!question.trim()">发送</button>
        <p role="status">{{ answer }}</p>
      </form>
      <template v-else-if="action === '帮助与支持'"
        ><p>按 ⌘K 或 Ctrl+K 搜索可阅读的知识库文章。按 Esc 关闭当前浮层。</p>
        <RouterLink to="/demo/workspace" class="text-action">打开本地验证台</RouterLink
        ><RouterLink to="/demo/tools" class="text-action">切换演示身份</RouterLink></template
      >
      <template v-else-if="action === '我的设备'"
        ><p>当前设备 · 本地演示</p>
        <p class="muted">暂无其他在线设备</p></template
      >
      <template v-else-if="action === '语言'"><span>✓ 简体中文</span></template>
      <form
        v-else-if="action === '修改密码'"
        class="stack"
        autocomplete="off"
        novalidate
        @input="fault = ''"
        @submit.prevent="change"
      >
        <p class="muted">仅验证虚构输入，不保存。请勿使用真实密码。</p>
        <FormField
          v-slot="{ attrs }"
          id="new-pass"
          label="新演示密码"
          required
          :error="invalid === 'new-pass' ? fault : ''"
          ><input
            v-bind="attrs"
            v-model="password"
            type="password"
            class="field"
            data-first
            autocomplete="new-password"
        /></FormField>
        <FormField
          v-slot="{ attrs }"
          id="repeat-pass"
          label="确认演示密码"
          required
          :error="invalid === 'repeat-pass' ? fault : ''"
          ><input
            v-bind="attrs"
            v-model="repeat"
            type="password"
            class="field"
            autocomplete="new-password"
        /></FormField>
        <button class="action solid">确认</button>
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
      <p v-if="fault && action !== '修改密码'" class="field-error" role="alert">{{ fault }}</p>
    </div>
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
[role='menuitem'] {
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
[role='menuitem']:hover,
[role='menuitem']:focus-visible {
  background: var(--subtle);
  outline: none;
}
.more {
  margin-left: auto;
}
</style>
