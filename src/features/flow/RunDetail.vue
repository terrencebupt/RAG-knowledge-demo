<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Copy } from 'lucide-vue-next'
import { differences, titles, type Job, type Receipt } from '../../domain/pipeline'
import { allows } from '../../domain/flowAccess'
import {
  duration,
  releaseOf,
  runLabel,
  running,
  unitLabel,
  stamp,
  type StepLog,
} from '../../domain/execution'
import { useStudio, person } from './studio'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
import ConfirmBox from '../../ui/ConfirmBox.vue'
const props = defineProps<{ job: Job }>(),
  emit = defineEmits<{ view: [string]; close: [] }>()
const { studio, s, act, scope } = useStudio(),
  router = useRouter()
const x = computed(() => props.job.exec),
  flow = computed(() => studio.value.flows.find((f) => f.id === props.job.flow)!)
const graph = computed(() => releaseOf(studio.value, props.job)?.graph)
// 广播和焦点刷新可能晚于重试事务。只有主动确认的详情跟随后续运行。
const followRetry = ref(false)
watch(
  () => followRetry.value && x.value?.retryId,
  (id) => {
    if (id) {
      followRetry.value = false
      emit('view', id)
    }
  },
)
const canRun = computed(() => allows(flow.value, s.role, 'run'))
const note = ref(''),
  fault = ref('正常'),
  ask = ref<'' | 'cancel' | 'retry' | 'restart' | 'edit'>('')
const labels = { cancel: '取消运行', retry: '重试', restart: '重新发起', edit: '返回编辑' }
const units = computed(() => {
  if (x.value) return x.value.units
  if (props.job.key || !graph.value) return []
  const failed = props.job.state === '运行失败',
    ok = props.job.state === '运行成功'
  const steps: StepLog[] = graph.value.nodes.map((n, i) => ({
    id: n.id,
    label: n.name,
    state: ok || (failed && !i) ? '成功' : failed && i === 1 ? '失败' : '未执行',
    elapsed: ok || (failed && i <= 1) ? 320 + i * 40 : 0,
    input: i ? '上游输出' : '样例 X',
    output: '',
    reason: failed && i === 1 ? '样例文件解析失败' : undefined,
  }))
  return [{ slot: 0, state: props.job.state, steps }]
})
const failed = computed(() =>
  units.value.flatMap((u) => u.steps).find((step) => step.state === '失败'),
)
const target = computed(() => graph.value?.nodes.find((n) => n.id === failed.value?.id))
const located = computed(() =>
  flow.value.draft.nodes.find((n) => n.id === target.value?.id && n.kind === target.value.kind),
)
const diff = computed(() => differences(graph.value, flow.value.draft))
const elapsed = computed(() => {
  const v = x.value
  return v?.started && v.ended ? v.ended - v.started : undefined
})
const queue = computed(() => {
  const v = x.value
  return v && (v.started || v.ended) ? (v.started ?? v.ended!) - v.created : undefined
})
async function send() {
  note.value = ''
  if (!(await act({ op: 'deliver', job: props.job.id, fault: fault.value }))) note.value = s.notice
}
async function confirm(op: typeof ask.value | 'verify') {
  ask.value = ''
  if (!op || s.busy) return
  if (op === 'edit') {
    await router.push({
      path: '/flow/add/' + props.job.flow,
      query: { node: located.value?.id, kind: located.value?.kind },
    })
    return
  }
  const ok = await s.act({ kind: 'execution', command: { op, job: props.job.id } })
  note.value = s.notice
  if (ok && (op === 'retry' || op === 'restart')) followRetry.value = true
}
async function copyId() {
  try {
    await navigator.clipboard.writeText(props.job.id)
    note.value = '已复制运行编号'
  } catch {
    note.value = '请选中运行编号手动复制'
  }
}
function link(r: Receipt) {
  const lib = scope.value.libraries.find((l) => l.id === r.library && l.state === '使用中')
  const item = lib?.items.find((i) => i.id === r.item && i.state === '使用中')
  return item && lib
    ? {
        status: item.versions?.find((v) => v.n === r.version)?.admission,
        process: item.process,
        title: lib.name + ' / ' + item.name,
        path: '/knowledge/' + r.library + '/' + r.item + '/preview?v=' + r.version,
      }
    : undefined
}
</script>
<template>
  <SurfaceLayer mode="drawer" :width="570" title="运行详情" @close="emit('close')">
    <div class="pipeline stack">
      <div class="line">
        <h2>{{ graph?.name }} · p{{ job.n }}</h2>
        <span
          class="badge push"
          :class="{
            on: job.state === '运行成功',
            bad: job.state === '运行失败',
            pending: !!x && running(job),
          }"
          >{{ runLabel(job) }}</span
        >
      </div>
      <div class="soft stack">
        <div class="line">
          <strong>{{ job.id }}</strong><button
            class="icon-btn"
            aria-label="复制运行编号"
            @click="copyId"
          >
            <Copy :size="15" /></button
          ><span class="push"
            >{{ x?.source ? '知识库导入' : graph ? titles[graph.nodes[0].kind] : '' }}
            {{ job.actor ? ' · ' + person(job.actor) : '' }}</span
          >
        </div>
        <div class="two">
          <span>创建　{{ job.at.replace('T', ' ') }}</span
          ><span>排队　{{ duration(queue) }}</span
          ><span>启动　{{ x?.started ? stamp(x.started).replace('T', ' ') : '—' }}</span
          ><span>耗时　{{ duration(elapsed) }}</span>
        </div>
        <button class="text-action" v-if="x?.retryOf" @click="emit('view', x.retryOf)">
          原运行 {{ x.retryOf }}
        </button>
        <button class="text-action" v-if="x?.retryId" @click="emit('view', x.retryId)">
          后续运行 {{ x.retryId }}
        </button>
      </div>
      <p v-if="!job.key" class="caption">预置日志样例，节点数据仅供演示。</p>
      <p v-if="x?.warning" class="soft">{{ x.warning }}</p>
      <p v-if="x?.pending">接收方尚未返回明确结果。核对前不可取消或重写。</p>
      <p v-if="job.reason" class="danger">{{ job.reason }}</p>
      <template v-if="job.receipts?.length">
        <h3>交付回执</h3>
        <div class="soft stack" v-for="r in job.receipts" :key="r.item">
          <template v-if="link(r)"
            ><strong>{{ link(r)?.title }}</strong
            ><small>当前文档状态　{{ link(r)?.process }} · {{ link(r)?.status }}</small>
            <div class="line">
              <span>v{{ r.version }} · {{ r.count }} 片 · {{ r.at.replace('T', ' ') }}</span
              ><RouterLink class="text-action push" :to="link(r)!.path">查看文档</RouterLink>
            </div></template
          >
          <p v-else>目标已不可访问</p>
        </div>
        <small class="caption">知识库已接收。审批、发布与搜索生效进度请查看文档。</small>
      </template>
      <p v-else-if="job.key && job.state === '运行成功'">
        {{ job.hiddenReceipt ? '交付目标已不可访问' : '本次没有知识库写入。' }}
      </p>
      <template v-if="canRun && !x && job.key && job.state === '等待中'">
        <p>手动确认后按原发布版本执行样例 X，并向流程指定的知识库交付。</p>
        <select class="field" v-model="fault" aria-label="交付场景">
          <option>正常</option>
          <option>空间不足</option>
          <option>写入中断</option>
        </select>
        <button class="action primary" :disabled="s.busy" @click="send">确认交付</button>
      </template>
      <div class="line" v-if="x || failed">
        <button
          class="text-action"
          v-if="failed && allows(flow, s.role, 'edit')"
          @click="ask = 'edit'"
        >
          返回编辑
        </button>
        <template v-if="x && canRun && !x.retryId">
          <button
            v-if="x.pending"
            class="action primary push"
            :disabled="s.busy"
            @click="confirm('verify')"
          >
            核对回执
          </button>
          <button
            v-else-if="running(job)"
            class="action push"
            :disabled="s.busy || x.cancel"
            @click="ask = 'cancel'"
          >
            取消运行
          </button>
          <button
            v-else-if="job.state === '已取消'"
            class="action push"
            :disabled="s.busy || !flow.enabled"
            @click="ask = 'restart'"
          >
            重新发起
          </button>
          <button
            v-else-if="job.state === '运行失败' && !x.needsRevision"
            class="action primary push"
            :disabled="s.busy || !flow.enabled"
            @click="ask = 'retry'"
          >
            重试
          </button>
        </template>
      </div>
      <p v-if="note" role="status">{{ note }}</p>
      <section v-for="u in units" :key="u.slot">
        <div class="line">
          <h3>{{ unitLabel(u.slot) }}</h3>
          <span class="caption">{{ u.state }}</span>
        </div>
        <details v-for="(step, i) in u.steps" :key="step.id" :open="failed === step">
          <summary>
            <span>{{ i + 1 }}. {{ step.label }}</span
            ><small class="caption push">{{ duration(step.elapsed || undefined) }}</small
            ><span
              class="badge"
              :class="{
                on: step.state === '成功',
                bad: step.state === '失败',
                pending: step.state === '运行中',
              }"
              >{{ step.state }}</span
            >
          </summary>
          <div class="soft">
            输入　{{ step.input || '—' }}<br />输出　{{ step.output || '—' }}
            <p v-if="step.reason" class="danger">{{ step.label }} · {{ step.reason }}</p>
          </div>
        </details>
      </section>
      <ConfirmBox
        v-if="ask"
        :title="labels[ask]"
        :accept="ask === 'edit' ? '打开当前草稿' : '确认' + labels[ask]"
        @close="ask = ''"
        @confirm="confirm(ask)"
      >
        <template v-if="ask === 'edit'"
          ><p>
            p{{ job.n }} 与当前草稿相比，{{
              diff.length
                ? '有 ' + diff.length + ' 处差异。' + diff.slice(0, 3).join('、')
                : '内容相同。'
            }}
          </p>
          <p>
            {{
              located ? '将定位到 ' + located.name : '原节点已删除或替换，无法定位。历史记录保留。'
            }}
          </p></template
        >
        <template v-else-if="ask === 'cancel'">运行到安全点后停止，已经交付的文档将保留。</template>
        <template v-else
          >沿用 p{{ job.n }}，仅处理
          {{
            units
              .filter((u) =>
                ask === 'retry' ? u.state === '失败' : ['已取消', '未执行'].includes(u.state),
              )
              .map((u) => unitLabel(u.slot))
              .join('、')
          }}。已确认的交付会保留，原记录不变。</template
        >
      </ConfirmBox>
    </div>
  </SurfaceLayer>
</template>
<style scoped>
.two {
  font-size: 13px;
}
details {
  border-bottom: 1px solid var(--border);
  padding: 10px 0;
}
summary {
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 12px;
}
summary:before {
  content: '›';
  color: var(--muted);
  font-size: 18px;
}
details[open] summary:before {
  transform: rotate(90deg);
}
details .soft {
  margin-top: 8px;
  line-height: 1.9;
}
</style>
