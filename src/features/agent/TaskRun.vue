<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useSession } from '../../application/session'
import {
  missing,
  taskError,
  type Task,
  type TaskConfig,
  type TaskInput,
  type WorkChannel,
} from '../../domain/agentTasks'
import { beijing } from '../../domain/documents'
import { copy } from '../../domain/agents'
import ConfirmBox from '../../ui/ConfirmBox.vue'
import Evidence from './Evidence.vue'
const p = defineProps<{
  appId: string
  channel: WorkChannel
  version: number
  config: TaskConfig
  task?: Task
  options: { key: string; label: string }[]
}>()
const emit = defineEmits<{ select: [string]; dirty: [boolean] }>()
const s = useSession()
const config = computed(() => p.task?.config ?? p.config)
const initial = (): TaskInput =>
  copy(
    p.task?.inputs.at(-1) ?? {
      goal: config.value.target,
      list: '',
      request: '',
      sourceKey: '',
      format: config.value.format,
    },
  )
const saved = ref(initial())
const input = ref(copy(saved.value)),
  fault = ref(false),
  confirmingRevision = ref<number>(),
  error = ref(''),
  editing = ref(false)
const selected = ref(0)
const id = p.task?.id ?? crypto.randomUUID()
const base = ref(p.task?.revision ?? 0)
const version = p.task?.version ?? p.version
const changed = computed(() => JSON.stringify(input.value) !== JSON.stringify(saved.value))
const conflict = computed(() => !!p.task && base.value !== p.task.revision && changed.value)
const pending = computed(
  () => !p.task || p.task.state === '待补充' || editing.value || changed.value,
)
const sourceChanged = computed(
  () => !!p.task?.source && p.task.inputs.at(-1)!.sourceKey !== input.value.sourceKey,
)
const canSubmit = computed(() => !p.task || ['待补充', '失败', '已完成'].includes(p.task.state))
watch(changed, (v) => emit('dirty', v))
function resetForm() {
  saved.value = initial()
  input.value = copy(saved.value)
  base.value = p.task?.revision ?? 0
  fault.value = false
  editing.value = false
  error.value = ''
}
watch([() => p.task?.revision, changed], () => {
  if (!p.task || base.value === p.task.revision) return
  confirmingRevision.value = undefined
  if (!changed.value) resetForm()
})
const needs = computed(() => missing(config.value, input.value))
const output = computed(() => p.task?.results.at(selected.value - 1))
function review() {
  if (!canSubmit.value || sourceChanged.value) return
  error.value = !input.value.goal.trim() ? '请输入任务目标' : taskError(config.value)
  if (!error.value) confirmingRevision.value = p.task?.revision ?? 0
}
async function act(op: 'submitTask' | 'retryTask' | 'cancelTask' | 'formatTask') {
  const revision = op === 'submitTask' ? confirmingRevision.value : p.task?.revision
  if (revision === undefined || s.busy || (op !== 'submitTask' && changed.value)) return
  confirmingRevision.value = undefined
  const target = {
    id: p.appId,
    object: id,
    channel: p.channel,
    version,
    revision,
  }
  const ok = await s.act({
    kind: 'agentWork',
    command:
      op === 'submitTask'
        ? { ...target, op, input: input.value, fault: fault.value }
        : op === 'formatTask'
          ? { ...target, op, format: output.value?.format === '检查表' ? '分项清单' : '检查表' }
          : { ...target, op },
  })
  if (!ok) {
    error.value = s.notice
    return
  }
  selected.value = 0
  emit('dirty', false)
  if (!p.task) emit('select', id)
  else resetForm()
}
</script>
<template>
  <div class="stack aw-content">
    <div class="fields">
      <h2>{{ task?.inputs.at(-1)?.goal || '新建任务' }}</h2>
      <span class="ag-tag">{{ task?.state ?? '填写材料' }}</span>
      <small v-if="task"
        >a{{ task.version }} · 输入 r{{ task.inputs.length }} · 第 {{ task.attempt }} 次尝试 ·
        {{ task.id.slice(0, 8) }}</small
      >
      <button
        v-if="task && task.state !== '已取消' && task.state !== '已完成'"
        class="action ag-push"
        :disabled="s.busy || changed"
        @click="act('cancelTask')"
      >
        取消任务
      </button>
    </div>
    <p v-if="error" class="ag-warning" role="alert">{{ error }}</p>
    <div v-if="pending" class="aw-card stack" :inert="s.busy">
      <div v-if="conflict && task" class="ag-warning stack" role="alert">
        <b>另一标签已更新任务，本页修改尚未提交。</b>
        <p class="aw-text">
          已保存的输入 r{{ task.inputs.length }} · {{ task.inputs.at(-1)!.goal }} ·
          {{ task.inputs.at(-1)!.list || '未提供清单' }} · {{ task.inputs.at(-1)!.format }}
          {{ task.inputs.at(-1)!.request }}
        </p>
        <p v-if="task.state === '已取消'">任务已取消，可复制本页内容后新建任务。</p>
        <p v-else-if="!canSubmit">任务执行中，完成后可核对并重新提交。</p>
        <button
          v-if="sourceChanged"
          class="text-action"
          @click="input.sourceKey = task.inputs.at(-1)!.sourceKey"
        >
          沿用已确认的制度
        </button>
      </div>
      <p v-else-if="task && needs.length" class="ag-warning">
        待补充 · 缺少{{ needs.join('、') }}，补齐后沿用此任务。
      </p>
      <div class="ag-pairs">
        <label>任务目标<input class="field" v-model="input.goal" /></label>
        <label
          >制度资料 X<select
            aria-label="制度资料 X"
            class="field"
            v-model="input.sourceKey"
            :disabled="!!task?.source"
          >
            <option value="">请选择可阅读的制度</option>
            <option v-for="v in options" :key="v.key" :value="v.key">{{ v.label }}</option>
          </select></label
        >
      </div>
      <div class="fields">
        <b>提交材料清单 M</b
        ><small>{{ config.requireList ? '必需' : '选填' }} · 可粘贴清单，每行一项</small>
        <button class="text-action ag-push" @click="input.list = '行程单'">使用附件样例 M</button>
      </div>
      <textarea
        aria-label="提交材料清单 M"
        class="field"
        placeholder="仅填写已确认提交的材料"
        v-model="input.list"
      />
      <div class="ag-pairs">
        <label
          >输出要求<input class="field" v-model="input.request" placeholder="选填，随结果保留"
        /></label>
        <label
          >结果格式<select class="field" v-model="input.format">
            <option>检查表</option>
            <option>分项清单</option>
          </select></label
        >
      </div>
      <small>{{ config.steps.map((x) => x.action).join(' → ') }}</small>
      <div class="fields">
        <label v-if="config.steps.length > 1"
          ><input type="checkbox" v-model="fault" />模拟第二步失败</label
        >
        <button class="action ag-push" v-if="editing || changed" @click="resetForm">
          放弃修改
        </button>
        <button
          class="action solid"
          :class="{ 'ag-push': !editing && !changed }"
          :disabled="s.busy || !canSubmit || sourceChanged"
          @click="review"
        >
          {{ conflict ? '核对后重新提交' : task ? '确认修改' : '提交任务' }}
        </button>
      </div>
    </div>
    <div v-if="task" class="aw-card stack">
      <div class="fields">
        <h3>执行进度</h3>
        <small
          >已完成 {{ task.steps.filter((x) => x.state === '已完成').length }} /
          {{ task.steps.length }}</small
        >
        <button
          v-if="!pending && ['失败', '已完成'].includes(task.state)"
          class="action ag-push"
          @click="editing = true"
        >
          修改材料
        </button>
        <button
          v-if="task.state === '失败' && !pending"
          class="action solid"
          :disabled="s.busy"
          @click="act('retryTask')"
        >
          原样重试
        </button>
      </div>
      <div class="aw-progress">
        <div v-for="(step, i) in task.steps" :key="step.id" :data-state="step.state">
          <b>{{ i + 1 }} · {{ step.action }}</b
          ><small>{{ step.state }} · {{ step.elapsed }} ms</small>
          <small>{{ step.input }} → {{ step.output }}</small>
          <p>{{ step.detail }}</p>
        </div>
      </div>
      <p v-if="task.state !== '已完成' && !task.due" class="ag-warning">
        结果不完整 · {{ task.state }}
      </p>
      <details>
        <summary>确认过的输入 · {{ task.inputs.length }} 版</summary>
        <p v-for="(x, i) in task.inputs" :key="i" class="aw-text">
          r{{ i + 1 }} · {{ x.goal }} · {{ x.list || '未提供清单' }} · {{ x.format }}
          {{ x.request }}
        </p>
      </details>
    </div>
    <div v-if="task && output" class="aw-card stack">
      <div class="fields">
        <h3>
          {{ task.state === '已完成' && !selected ? '核对结果' : '历史结果' }} · {{ output.format }}
        </h3>
        <select class="field" aria-label="结果修订" v-model="selected">
          <option :value="0">最新修订</option>
          <option v-for="(r, i) in task.results" :key="i" :value="i + 1">
            结果 v{{ i + 1 }} · 输入 r{{ r.input }}
          </option>
        </select>
        <button
          class="text-action ag-push"
          v-if="!selected && task.state === '已完成'"
          :disabled="pending || s.busy"
          @click="act('formatTask')"
        >
          转为{{ output.format === '检查表' ? '分项清单' : '检查表' }}
        </button>
      </div>
      <small
        >{{ beijing(output.at) }} · 输入 r{{ output.input }} ·
        {{ output.request || '依照制度逐项核对' }}</small
      >
      <table v-if="output.format === '检查表'" class="ag-table">
        <thead>
          <tr>
            <th>检查项</th>
            <th>M 中的依据</th>
            <th>状态</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="x in output.checks" :key="x.name">
            <td>{{ x.name }}</td>
            <td>{{ x.proof }}</td>
            <td :class="x.status === '已提供' ? 'aw-good' : 'aw-check'">{{ x.status }}</td>
          </tr>
        </tbody>
      </table>
      <ol v-else>
        <li v-for="x in output.checks" :key="x.name">
          {{ x.name }} · {{ x.proof }} · {{ x.status }}
        </li>
      </ol>
      <p v-if="config.rule">另需人工复核 · {{ config.rule }}</p>
      <Evidence :source="output.source" />
    </div>
    <ConfirmBox
      v-if="confirmingRevision !== undefined"
      title="确认任务输入"
      accept="确认提交"
      @close="confirmingRevision = undefined"
      @confirm="act('submitTask')"
      ><div class="stack">
        <p v-if="conflict && task">将在输入 r{{ task.inputs.length }} 后新增一版，保留此前记录。</p>
        <b>{{ input.goal }}</b>
        <p>
          {{ options.find((x) => x.key === input.sourceKey)?.label || '未选制度' }} ·
          {{ input.list || '未提供清单' }}
        </p>
        <p>{{ config.steps.map((x) => x.action).join(' → ') }}</p>
        <p>{{ input.format }} · {{ input.request }}</p>
        <p v-if="needs.length">缺少{{ needs.join('、') }}，将先保存为待补充。</p>
      </div></ConfirmBox
    >
  </div>
</template>
