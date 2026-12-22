<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RefreshCw } from 'lucide-vue-next'
import { available, itemPath, type LibraryView, type ItemView } from '../../domain/knowledge'
import { running, runLabel } from '../../domain/execution'
import type { Version } from '../../domain/documents'
import { runPath } from '../flow/studio'
import TaskControl from '../knowledge/TaskControl.vue'
import { usePersonal } from './usePersonal'
const { s, t, act, account, en } = usePersonal()
const emit = defineEmits<{ close: []; downloads: [] }>()
const tabs = ['进行中', '成功', '失败']
type Row = { l: LibraryView; i: ItemView; v: Version; current: boolean }
type Job = {
  id: string
  name: string
  tab: number
  summary: string
  rows?: Row[]
  path?: string
  file?: boolean
  terminal?: boolean
  details?: string
}
const demoAllowed = computed(
  () => s.role === 'a' && s.data?.knowledge.libraries.some((l) => l.id === 'A' && l.level >= 4),
)
const jobs = computed(() => {
  const d = s.data!,
    groups = new Map<string, Row[]>(),
    result: Job[] = []
  for (const l of d.knowledge.libraries)
    for (const i of l.items) {
      if (i.access < 4 || !available(l, i)) continue
      for (const v of [...(i.versions ?? [])].reverse()) {
        if (v.attempts[0]?.actor !== s.role) continue
        const id = l.id + '/' + (v.batch ?? i.id + '@' + v.n)
        if (!groups.has(id)) groups.set(id, [])
        groups.get(id)!.push({ i, l, v, current: v === i.versions?.at(-1) })
      }
    }
  for (const [id, rows] of groups) {
    const count = (state: string) =>
        rows.filter(({ v }) => (v.admission === '已驳回' ? '处理失败' : v.stage) === state).length,
      ok = count('处理完成'),
      fail = count('处理失败'),
      cancel = count('已取消'),
      pending = rows.length - ok - fail - cancel
    result.push({
      id,
      rows,
      name:
        rows.length === 1 ? rows[0].v.title : rows[0].l.name + t(' · 批量导入', ' · Batch import'),
      tab: pending ? 0 : fail || cancel ? 2 : 1,
      terminal: !!cancel && !fail && !pending,
      summary: en.value
        ? `${rows.length} items · ${ok} successful · ${fail} failed · ${pending} pending · ${cancel} canceled`
        : `本批 ${rows.length} 项 · 成功 ${ok} · 失败 ${fail} · 进行中 ${pending} · 取消 ${cancel} · 跳过 0 · 未执行 0`,
    })
  }
  for (const j of d.studio.jobs)
    if (j.exec?.actor === s.role && d.rights.includes('flow.查看'))
      result.push({
        id: j.id,
        name: j.id + ' · p' + j.n,
        summary: runLabel(j),
        tab: running(j) ? 0 : j.state === '运行成功' ? 1 : 2,
        path: runPath + '?job=' + j.id,
        details: j.reason,
        terminal: j.state === '已取消',
      })
  const run = d.production?.run
  if (run && demoAllowed.value)
    result.push({
      id: run.id,
      name: d.production!.title,
      summary: run.state,
      tab: run.state === '成功' ? 1 : run.state === '失败' ? 2 : 0,
      path: '/demo/workspace',
    })
  for (const f of account.value.files)
    result.push({
      id: f.id,
      name: f.name,
      file: true,
      tab: f.state === '生成失败' ? 2 : ['排队', '生成中'].includes(f.state) ? 0 : 1,
      summary: t('文件生成 · ', 'File generation · ') + t(f.state),
      details: f.module + ' · ' + f.range,
    })
  if (account.value.demoBatch && demoAllowed.value) {
    result.push(
      {
        id: 'T',
        name: '批次 T',
        tab: 2,
        summary: '本批 4 项 · 成功 2 · 失败 1 · 跳过 1',
        details: 'A、B 已完成；X v1 解析失败；目录跳过。',
      },
      {
        id: 'C',
        name: '终止批次',
        tab: 2,
        terminal: true,
        summary: '本批 3 项 · 成功 2 · 取消 1 · 失败 0',
        details: 'A、B 已完成，C 由发起人取消。',
      },
    )
    if (account.value.demoBatch === 'retried')
      result.push({
        id: 'T-2',
        name: '批次 T · 重试',
        tab: 1,
        summary: '成功 1 · X v1',
        details: '仅重试失败项，保留原工作版本。',
      })
  }
  return result
})
const tab = ref(jobs.value[0]?.tab ?? 0),
  selected = ref(''),
  info = ref('')
const shown = computed(() => jobs.value.filter((j) => j.tab === tab.value)),
  current = computed(() => shown.value.find((j) => j.id === selected.value))
let followInitial = true
function change(n: number) {
  followInitial = false
  tab.value = n
  selected.value = ''
  info.value = ''
}
watch(jobs, (list, previous) => {
  // 尚未主动选页时跟随原批次，手动选页或选中详情后只提示去向。
  if (current.value) return
  const moved =
    selected.value || (!shown.value.length && previous.find((j) => j.tab === tab.value)?.id)
  if (!moved) return
  const dest = list.find((j) => j.id === moved)
  if (followInitial && !selected.value && dest) {
    tab.value = dest.tab
    return
  }
  followInitial = false
  info.value = dest
    ? t(`任务已移至「${tabs[dest.tab]}」`, `Task moved to ${t(tabs[dest.tab])}`)
    : t('任务暂不可用', 'Task unavailable')
  selected.value = ''
})
async function samples() {
  if (await act({ op: 'batch' })) change(2)
}
</script>
<template>
  <div class="pc stack">
    <div class="fields">
      <button
        v-for="(label, n) in tabs"
        :key="label"
        class="action"
        :class="{ solid: n === tab }"
        :aria-pressed="n === tab"
        @click="change(n)"
      >
        {{ t(label) }} <small>{{ jobs.filter((j) => j.tab === n && !j.terminal).length }}</small>
      </button>
      <button class="action push" :disabled="!current" @click="s.refresh()">
        <RefreshCw />{{ t('刷新') }}
      </button>
    </div>
    <div class="split paper">
      <div class="railList">
        <template v-for="terminal in [false, true]" :key="String(terminal)"
          ><h4 v-if="terminal && shown.some((j) => j.terminal)">
            {{ t('已取消／未执行', 'Canceled / Not run') }}
          </h4>
          <div
            v-for="j in shown.filter((j) => !!j.terminal === terminal)"
            :key="j.id"
            class="entry"
            :class="{ chosen: selected === j.id }"
          >
            <button
              @click="
                () => {
                  selected = j.id
                  info = ''
                }
              "
            >
              {{ j.name }}<span v-if="j.rows?.length === 1"> · {{ j.rows[0].v.stage }}</span
              ><small>{{ j.summary }}</small>
            </button>
            <RouterLink v-if="j.path" class="text-action" :to="j.path" @click="emit('close')"
              >{{ j.id }} · {{ t('查看记录', 'View log') }} →</RouterLink
            >
            <template v-if="j.terminal && j.id !== selected"
              ><TaskControl
                v-for="{ l, i } in j.rows?.filter((row) => row.current)"
                :key="i.id"
                :library="l"
                :item="i"
            /></template></div
        ></template>
        <p v-if="!shown.length" class="muted">{{ t('暂无任务', 'No tasks') }}</p>
      </div>
      <div class="detail stack">
        <template v-if="current"
          ><h3>{{ current.name }}</h3>
          <p>{{ current.summary }}</p>
          <p class="muted" v-if="current.details">{{ current.details }}</p>
          <div
            class="kb stack card"
            v-for="{ l, i, v, current: latest } in current.rows"
            :key="i.id"
          >
            <RouterLink class="text-action" :to="itemPath(l.id, i)" @click="emit('close')">{{
              i.name
            }}</RouterLink><small>{{ l.name }} · {{ v.at.replace('T', ' ') }}</small
            ><TaskControl v-if="latest" detail :library="l" :item="i" />
            <small v-else>v{{ v.n }} · {{ v.stage }} · {{ v.reason }}</small>
            <small v-for="(run, n) in v.attempts.slice(0, -1)" :key="run.id"
              >#{{ n + 1 }} · {{ run.at.replace('T', ' ') }} · {{ run.result }}</small
            >
          </div>
          <button
            v-if="current.id === 'T' && account.demoBatch === 'failed'"
            class="action"
            @click="act({ op: 'retry' })"
          >
            仅重试失败项</button
          ><span v-else-if="current.id === 'T'">已关联重试 T-2 · X v1</span>
          <button v-if="current.file" class="action" @click="emit('downloads')">
            {{ t('下载中心') }}
          </button>
          <RouterLink
            v-if="current.path"
            class="text-action"
            :to="current.path"
            @click="emit('close')"
            >{{ t('查看运行详情', 'Run details') }} →</RouterLink
          >
        </template>
        <div v-else class="empty muted">{{ info || t('请先选择任务', 'Select a task first') }}</div>
      </div>
    </div>
    <div class="fields">
      <button v-if="demoAllowed && !account.demoBatch" class="text-action" @click="samples">
        {{ t('载入批次样例', 'Load sample batches') }}</button><button
        class="action solid push"
        @click="emit('close')"
      >
        {{ t('知道了') }}
      </button>
    </div>
  </div>
</template>
<style scoped>
.split {
  display: grid;
  grid-template-columns: 38% 1fr;
  height: min(48vh, 440px);
}
.railList,
.detail {
  overflow: auto;
  padding: 14px;
}
.railList {
  background: var(--aside);
  border-right: 1px solid var(--line);
}
.entry {
  border-radius: 9px;
  padding: 12px;
  overflow-wrap: anywhere;
}
.entry > button {
  width: 100%;
  text-align: left;
}
.entry:hover,
.chosen {
  background: var(--paper);
  box-shadow: 0 1px 6px #0001;
}
.chosen {
  outline: 1px solid var(--line);
}
.entry a {
  font-size: 12px;
  margin-top: 7px;
}
.empty {
  margin: auto;
}
.detail h3,
h4 {
  margin: 8px 0;
}
.solid small {
  color: inherit;
  margin: 0;
}
</style>
