<script setup lang="ts">
import { ref, computed } from 'vue'
import { faults, type Fault } from '../../domain/execution'
import { current, titles, type Flow } from '../../domain/pipeline'
import { eventError, nextTime } from '../../domain/flowPreview'
import { useStudio, runPath } from './studio'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
const props = defineProps<{ flow: Flow }>(),
  emit = defineEmits<{ close: [] }>()
const { s, act } = useStudio(),
  live = current(props.flow)!,
  first = live.graph.nodes[0],
  token = crypto.randomUUID(),
  revision = props.flow.revision
const manual = ref(false),
  fault = ref<Fault>('正常')
const event = ref('{"id":"sample-001","file":"X"}'),
  sample = ref(''),
  time = ref(nextTime(first)),
  message = ref('')
const issue = computed(() => {
  if (first.kind === 'upload')
    return sample.value === 'X'
      ? ''
      : sample.value === 'empty'
        ? '空文件不能接收'
        : sample.value === 'other'
          ? '不支持此格式'
          : '请选择样例文件'
  if (first.kind === 'timer') return time.value ? '' : '计划时间无效'
  try {
    return eventError(JSON.parse(event.value))
  } catch {
    return '请输入有效的 JSON'
  }
})
async function send() {
  if (issue.value) return
  await act({
    op: 'receive',
    id: props.flow.id,
    revision,
    manual: manual.value,
    fault: fault.value,
    token,
    event: first.kind === 'event' ? JSON.parse(event.value) : undefined,
    time: time.value,
  })
  message.value = s.notice
}
</script>
<template>
  <SurfaceLayer title="触发样例" :width="560" @close="emit('close')"
    ><div class="pipeline stack">
      <strong>{{ live.graph.name }} · p{{ live.n }} · {{ titles[first.kind] }}</strong>
      <div class="tabs">
        <button :aria-pressed="!manual" @click="manual = false">自动执行</button
        ><button :aria-pressed="manual" @click="manual = true">手动确认</button>
      </div>
      <p class="caption">
        {{
          manual
            ? '接收后等待在日志中确认交付。'
            : '确认后进入执行队列，自动按发布版处理。写入动作会向本地知识库提交样例。'
        }}
      </p>
      <label class="label" v-if="!manual"
        >运行场景<select class="field" aria-label="运行场景" v-model="fault">
          <option v-for="v in faults" :key="v">{{ v }}</option>
        </select></label
      >
      <small v-if="!manual && fault === '批量部分失败'" class="caption"
        >三份独立样例分别成功、首次失败和跳过，重试时仅处理失败文件。</small
      >
      <template v-if="first.kind === 'upload'"
        ><div class="fields">
          <button
            v-for="[v, label] in [
              ['empty', '空文件'],
              ['other', '不支持的格式'],
              ['X', '选择样例 X'],
            ]"
            :key="v"
            class="action"
            @click="sample = v"
          >
            {{ label }}
          </button>
        </div>
        <div class="soft line" v-if="sample === 'X'">
          出差样例甲.pdf　2 MB · PDF · 12 页<button class="text-action push" @click="sample = ''">
            移除
          </button>
        </div></template
      >
      <label v-if="first.kind === 'event'" class="label"
        >模拟事件<textarea class="field" v-model="event" />
      </label>
      <label v-if="first.kind === 'timer'" class="label"
        >模拟到达计划时刻（北京时间）<input class="field" type="datetime-local" v-model="time"
      /></label>
      <p v-if="issue" class="danger">{{ issue }}</p>
      <p v-if="message">{{ message }}</p>
      <div class="actions">
        <RouterLink :to="runPath + '?flow=' + flow.id" class="text-action">运行日志</RouterLink
        ><button class="action" @click="emit('close')">取消</button
        ><button class="action primary" :disabled="!!issue || s.busy" @click="send">
          确认接收
        </button>
      </div>
    </div></SurfaceLayer
  >
</template>
