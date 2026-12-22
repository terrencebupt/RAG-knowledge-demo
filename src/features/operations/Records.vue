<script setup lang="ts">
import { computed, ref, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { Download, Columns3 } from 'lucide-vue-next'
import { useSession } from '../../application/session'
import { readOperations } from '../../application/service'
import type { Row, OperationView } from '../../application/operations'
import { displayTime, vote, matching, type Query } from '../../domain/operations'
import { roles } from '../../domain/model'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
import Pager from '../governance/Pager.vue'
import Detail from './Detail.vue'
const p = defineProps<{
  feedback: boolean
  page: string
  sample: string
  q: Query
  rows: Row[]
  data: OperationView
}>()
const router = useRouter(),
  s = useSession(),
  ctx = s.data!.context
const key = ['ais.ops.columns', ctx.epoch, s.role, p.page].join('.')
const title = p.feedback ? '反馈明细' : '问答明细'
const columns: Record<string, (r: Row) => string> = p.feedback
  ? {
      '会话 ID': (r) => r.thread,
      反馈详情: (r) => r.question,
      反馈标识: (r) => r.feedback!.id,
      反馈来源: (r) => r.channel,
      提问人: (r) => r.name,
      提问时间: (r) => displayTime(r.time),
      首次评价时间: (r) => displayTime(r.feedback!.at),
      最近变更: (r) => displayTime(r.feedback!.updated),
      类型: vote,
      处理状态: (r) => r.feedback!.status,
      处理人: (r) => (r.feedback?.handler ? roles[r.feedback.handler] : '—'),
      应用: (r) => r.appName,
    }
  : {
      '会话 ID': (r) => r.thread,
      问题: (r) => r.question,
      提问时间: (r) => displayTime(r.time),
      渠道来源: (r) => r.channel,
      问答来源: (r) => (r.formal ? '正式' : '调试'),
      用户名: (r) => r.name,
      用户工号: (r) => r.code,
      用户编号: (r) => r.number,
      机构: (r) => r.org,
      应用: (r) => r.appName,
      轮次: (r) => String(r.round),
      评价: vote,
      回答标识: (r) => r.answerId,
    }
const fixed = ['反馈详情', '反馈标识', '问题', '回答标识']
const settings = ref(false),
  hidden = ref((localStorage.getItem(key) || '').split(',').filter(Boolean))
const fields = computed(() =>
  Object.keys(columns).filter((k) => fixed.includes(k) || !hidden.value.includes(k)),
)
function toggle(k: string) {
  hidden.value = hidden.value.includes(k)
    ? hidden.value.filter((x) => x !== k)
    : [...hidden.value, k]
  localStorage.setItem(key, hidden.value.join(','))
}
const current = computed(() =>
  Math.max(1, Math.min(parseInt(p.q.page) || 1, Math.ceil(p.rows.length / 10))),
)
const visible = computed(() => p.rows.slice((current.value - 1) * 10, current.value * 10))
const selected = computed(() => p.rows.find((r) => r.answerId === p.q.detail))
function change(page: number, detail?: string) {
  router.replace({ query: { ...p.q, page: String(page), detail } })
}
const exporting = ref(false),
  busy = ref(false),
  error = ref(''),
  fail = ref(false),
  prepared = ref(false)
const signature = (data: OperationView) =>
  JSON.stringify([data.access, data.apps, fields.value, matching(data.rows, p.page, p.q)])
let expected = '',
  disposed = false
onUnmounted(() => (disposed = true))
function start() {
  previous = ''
  expected = signature(p.data)
  error.value = ''
  prepared.value = false
  exporting.value = true
}
let ticket = '',
  previous = ''
async function download() {
  if (busy.value) return
  const snapshot = s.data!
  busy.value = true
  try {
    const fresh = await readOperations(ctx, p.sample)
    if (disposed || s.blocked || ctx.role !== s.role) return
    if (signature(fresh) !== expected || !p.rows.length)
      throw Error('范围或数据已变化，请关闭后重新确认')
    if (!prepared.value) {
      const result = await s.archive(
        snapshot,
        previous
          ? { previous }
          : {
              sheet: {
                title,
                rows: [
                  fields.value,
                  ...matching(fresh.rows, p.page, p.q).map((r) =>
                    fields.value.map((k) => columns[k](r)),
                  ),
                ],
                criteria: JSON.stringify({
                  sample: p.sample,
                  query: p.q,
                  order: p.feedback ? '首次评价倒序' : '提问时间倒序',
                }),
              },
              source: { kind: 'report', apps: [...new Set(p.rows.map((row) => row.app))] },
              module: '运营明细',
              range: title + ' · ' + p.rows.length + ' 条',
              fail: fail.value,
            },
      )
      if (disposed) return
      fail.value = false
      if (result.error) {
        previous = result.id
        throw Error(result.error)
      }
      ticket = result.id
      prepared.value = true
      error.value = ''
      return
    }
    await s.download(ticket)
    exporting.value = false
  } catch (e) {
    prepared.value = false
    error.value = (e as Error).message
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <section class="box stack">
    <div class="fields">
      <h2>{{ feedback ? '用户反馈' : '问答记录' }}</h2>
      <span class="caption"
        >{{ rows.length }} 条 · {{ feedback ? '首次评价' : '提问' }}时间倒序</span
      >
      <button class="action push" @click="settings = !settings" :aria-expanded="settings">
        <Columns3 :size="15" />表头设置
      </button>
      <button class="action" :disabled="!rows.length" @click="start">
        <Download :size="15" />导出 Excel
      </button>
    </div>
    <div v-if="settings" class="fields op-checks sep">
      <label v-for="k in Object.keys(columns).filter((k) => !fixed.includes(k))" :key="k"
        ><input type="checkbox" :checked="!hidden.includes(k)" @change="toggle(k)" /> {{ k }}</label
      >
    </div>
    <div class="grid-scroll" tabindex="0" :aria-label="title">
      <table class="op-grid">
        <thead>
          <tr>
            <th v-for="k in fields" :key="k">{{ k }}</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in visible" :key="row.answerId">
            <td v-for="k in fields" :key="k" :title="columns[k](row)">
              <template v-if="['类型', '评价', '处理状态'].includes(k)">
                <span
                  class="pill"
                  :class="{
                    bad: ['点踩', '待处理'].includes(columns[k](row)),
                    good: ['点赞', '已处理'].includes(columns[k](row)),
                  }"
                  >{{ columns[k](row) }}</span
                >
              </template>
              <template v-else
                >{{ columns[k](row)
                }}<span v-if="k === '反馈详情'" class="sub">{{
                  row.feedback?.categories.join('、') || '用户点赞'
                }}</span></template
              >
            </td>
            <td>
              <button class="text-action" @click="change(current, row.answerId)">详情</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p class="empty" v-if="!rows.length">
      {{
        q.locate
          ? feedback
            ? '反馈暂不可访问'
            : '原问答暂不可访问'
          : '暂无匹配记录，请调整查询条件'
      }}
    </p>
    <Pager :total="rows.length" :size="10" :page="current" @change="change" />
  </section>
  <Detail v-if="selected" :row="selected" :sample :feedback @close="change(current)" />
  <SurfaceLayer v-if="exporting" :title="'导出' + title" @close="exporting = false">
    <div class="gov stack">
      <p>
        {{ sample || '本地记录' }} ·
        {{ q.locate ? '按标识定位' : (q.from || '不限') + ' 至 ' + (q.to || '不限') }} · 全部匹配
        {{ rows.length }} 条
      </p>
      <p>{{ [q.app, q.term, q.user, q.channel, q.type, q.status].filter(Boolean).join(' · ') }}</p>
      <p class="caption">{{ fields.join('、') }}</p>
      <label v-if="!prepared && !previous"
        ><input type="checkbox" v-model="fail" /> 模拟本次生成失败</label
      >
      <p v-if="error" class="problem" role="alert">{{ error }}</p>
    </div>
    <template #actions
      ><button class="action" @click="exporting = false">取消</button
      ><button class="action solid" :disabled="busy" @click="download">
        {{ prepared ? '领取文件' : '确认生成' }}
      </button></template
    >
  </SurfaceLayer>
</template>
