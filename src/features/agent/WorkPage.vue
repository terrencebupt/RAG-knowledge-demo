<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ArrowLeft, Plus, Settings2 } from 'lucide-vue-next'
import { useSession } from '../../application/session'
import type { AgentView } from '../../application/agentAnswers'
import type { WorkChannel } from '../../domain/agentTasks'
import { beijing } from '../../domain/documents'
import { useDirtyGuard } from '../../ui/useDirtyGuard'
import ConfirmBox from '../../ui/ConfirmBox.vue'
import { editPath } from './shared'
import WriteArticle from './WriteArticle.vue'
import TaskRun from './TaskRun.vue'
import './work.css'
const p = defineProps<{ app: AgentView; channel: WorkChannel }>()
const s = useSession()
const debug = p.channel === '调试'
const config = computed(() => (debug ? p.app.edit!.draft : p.app.display!))
const options = computed(() => (debug ? p.app.debugOptions : p.app.options))
const version = computed(() => (debug ? p.app.revision : p.app.version))
const key = 'work.' + JSON.stringify([s.data!.context, p.app.id, p.channel])
const saved = JSON.parse(sessionStorage.getItem(key) ?? '{}')
const selected = ref<string>(saved.id ?? ''),
  term = ref<string>(''),
  dirty = ref(false)
const history = computed(() =>
  p.app.tasks
    .map((t) => ({
      id: t.id,
      at: t.updated,
      title: t.inputs.at(-1)!.goal,
      state: String(t.state),
      channel: t.channel,
    }))
    .concat(
      p.app.articles.map((w) => ({
        id: w.id,
        at: w.updated,
        title: w.outline.title,
        state: w.editions.at(-1)!.final ? '已定稿' : '草稿',
        channel: w.channel,
      })),
    )
    .filter((x) => x.channel === p.channel)
    .sort((a, b) => b.at - a.at),
)
const visible = computed(() => history.value.filter((x) => x.title.includes(term.value.trim())))
let target = ''
const generation = ref(0)
function select(id: string) {
  if (selected.value === id) generation.value++
  dirty.value = false
  selected.value = id
  sessionStorage.setItem(key, JSON.stringify({ id }))
}
const { confirming, requestClose, decide } = useDirtyGuard(dirty, () => select(target))
function change(id: string) {
  target = id
  requestClose()
}
const task = computed(() =>
  p.app.tasks.find((x) => x.id === selected.value && x.channel === p.channel),
)
const lost = computed(() => !!selected.value && !history.value.some((x) => x.id === selected.value))
watch(lost, (v) => {
  if (v) dirty.value = false
})
</script>
<template>
  <div class="ag aw">
    <aside class="ag-side">
      <RouterLink to="/agent" class="fields"><ArrowLeft :size="16" />智能体</RouterLink>
      <button class="ag-new" @click="change('')">
        <Plus :size="16" />新建{{ app.kind === '任务' ? '任务' : '稿件' }}
      </button>
      <h4>{{ app.kind === '任务' ? '任务历史' : '我的稿件' }}</h4>
      <input type="search" class="field" placeholder="搜索记录" v-model="term" />
      <button
        v-for="x in visible"
        :key="x.id"
        class="aw-history"
        :class="{ selected: x.id === selected }"
        @click="change(x.id)"
      >
        <span>{{ x.title }}</span><small
          >{{ x.state }} · {{ beijing(x.at).slice(5, 16).replace('T', ' ') }}</small
        >
      </button>
      <small v-if="!visible.length">暂无匹配记录</small>
    </aside>
    <section>
      <header class="fields">
        <b>{{ config.name }}</b><span class="ag-tag"
          >{{ channel }} · {{ debug ? '保存稿 r' : 'a' }}{{ version }}</span
        ><small>本地模拟</small
        ><RouterLink v-if="app.edit" :to="editPath(app.id, app.kind)" class="text-action ag-push"
          ><Settings2 :size="16" />编辑应用</RouterLink
        >
      </header>
      <main :key="selected + generation">
        <div v-if="lost" class="ag-empty">记录或来源暂不可访问，请核对授权或新建。</div>
        <WriteArticle
          v-else-if="config.writing"
          :app-id="app.id"
          :channel="channel"
          :version="version"
          :config="config.writing"
          :article="app.articles.find((w) => w.id === selected && w.channel === channel)"
          :options="options"
          @select="select"
          @dirty="dirty = $event"
        />
        <TaskRun
          v-else-if="config.task"
          :app-id="app.id"
          :channel="channel"
          :version="version"
          :config="config.task"
          :task="task"
          :options="task?.options ?? options"
          @select="select"
          @dirty="dirty = $event"
        />
      </main>
    </section>
    <ConfirmBox
      v-if="confirming"
      title="放弃未保存的更改？"
      accept="放弃更改"
      cancel="继续编辑"
      @close="decide(false)"
      @confirm="decide(true)"
      >离开后将保留最近一次保存的内容。</ConfirmBox
    >
  </div>
</template>
