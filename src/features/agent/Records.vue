<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { reasons } from '../../domain/feedback'
import { roles } from '../../domain/model'
import { official, type Turn } from '../../domain/agents'
import { beijing } from '../../domain/documents'
import type { AgentView } from '../../application/agentAnswers'
import { useSession } from '../../application/session'
import { readAgentTurns } from '../../application/service'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
import ConfirmBox from '../../ui/ConfirmBox.vue'
import Pager from '../knowledge/Pager.vue'
import { send } from './shared'
const p = defineProps<{ app: AgentView; feedback: boolean }>()
const s = useSession()
const reason = ref(''),
  confirming = ref(false)
const initial = () => ({ term: '', user: '', from: '', to: '', type: '', status: '' })
const form = ref(initial()),
  filter = ref(initial()),
  page = ref(1),
  selected = ref(''),
  exporting = ref(false),
  revision = ref(0),
  note = ref('')
function query() {
  filter.value = { ...form.value }
  page.value = 1
}
const stamp = (n: number) => beijing(n).replace('T', ' ')
const time = (x: Turn) => (p.feedback ? x.feedback!.at : x.time)
const rating = (t: Turn) => (!t.feedback ? '' : t.feedback.positive ? '点赞' : '点踩')
const turns = computed(() => p.app.turns.filter((t) => official(t) && t.state === '已完成'))
const list = computed(() => matching(turns.value))
function matching(rows: Turn[]) {
  return rows
    .filter((t) => {
      const f = filter.value
      if (
        p.feedback &&
        (!t.feedback ||
          (f.type && rating(t) !== f.type) ||
          (f.status && f.status !== t.feedback.status))
      )
        return false
      const day = stamp(time(t)).slice(0, 10)
      return (
        (!f.from || day >= f.from) &&
        (!f.to || day <= f.to) &&
        roles[t.user].includes(f.user.trim()) &&
        t.question.includes(f.term.trim())
      )
    })
    .sort((a, b) => time(b) - time(a))
}
const detail = computed(() => turns.value.find((t) => t.id === selected.value))
function open(t: Turn) {
  selected.value = t.id
  revision.value = t.feedback?.revision ?? 0
  note.value = ''
  reason.value = ''
}
async function process() {
  confirming.value = false
  const status = detail.value?.feedback?.status
  const target = selected.value
  if (
    await send({
      op: 'process',
      action: status === '待处理' ? '领取' : status === '处理中' ? '完成处理' : '重开',
      reason: reason.value,
      id: p.app.id,
      turn: selected.value,
      revision: revision.value,
      note: note.value.trim(),
    })
  ) {
    if (detail.value && target === selected.value) open(detail.value)
  }
}
let disposed = false
onBeforeUnmount(() => {
  disposed = true
})
async function download() {
  const snapshot = s.data!
  exporting.value = false
  const ctx = s.data?.context
  if (!ctx || s.blocked) return
  const count = list.value.length
  const criteria = filter.value
  let rows: Turn[]
  try {
    rows = matching(await readAgentTurns(ctx, p.app.id, 'export'))
  } catch {
    await s.refresh(true)
    s.notify('无法导出，请检查当前权限并重试', true)
    return
  }
  if (
    disposed ||
    s.blocked ||
    ctx.role !== s.role ||
    ctx.session !== s.data?.context.session ||
    ctx.epoch !== s.data?.context.epoch
  )
    return
  if (!rows.length || rows.length !== count || filter.value !== criteria) {
    await s.refresh(true)
    s.notify('匹配记录已变化，请重新确认导出', true)
    return
  }
  const sheet = {
    title: p.feedback ? '反馈历史' : '聊天历史',
    criteria: JSON.stringify({ filter: criteria, order: '时间倒序' }),
    rows: [
      [
        '会话 ID',
        '轮次',
        '问题',
        '回复内容',
        '提问人',
        '来源',
        '时间',
        '类型',
        '分类',
        '说明',
        '状态',
      ],
      ...rows.map((t) => [
        t.thread,
        t.id,
        t.question,
        t.answer,
        roles[t.user],
        t.channel,
        stamp(time(t)),
        rating(t),
        t.feedback?.categories.join('、') ?? '',
        t.feedback?.note ?? '',
        t.feedback?.status ?? '',
      ]),
    ],
  }
  try {
    const result = await s.archive(snapshot, {
      sheet,
      source: { kind: 'report', app: p.app.id, turns: rows.map((row) => [row.id, row.answer]) },
      module: '智能体',
      range: (p.app.display?.name ?? p.app.id) + ' · ' + rows.length + ' 条',
    })
    if (result.error) throw Error(result.error)
    if (!disposed) await s.download(result.id)
  } catch (e) {
    s.notify((e as Error).message, true)
  }
}
</script>
<template>
  <form class="fields ag-tools" @submit.prevent="query">
    <input class="field" placeholder="问题" v-model="form.term" />
    <template v-if="feedback">
      <select class="field" v-model="form.type">
        <option value="">全部类型</option>
        <option>点赞</option>
        <option>点踩</option>
      </select>
      <select class="field" v-model="form.status">
        <option value="">全部状态</option>
        <option v-for="v in ['无需处理', '待处理', '处理中', '已处理']" :key="v">{{ v }}</option>
      </select></template
    >
    <input v-else class="field" placeholder="用户名" v-model="form.user" />
    <input type="date" class="field" v-model="form.from" aria-label="开始日期" />至<input
      type="date"
      class="field"
      v-model="form.to"
      aria-label="结束日期"
    />
    <button class="action solid">查询</button
    ><button
      type="button"
      class="action"
      @click="
        () => {
          form = initial()
          query()
        }
      "
    >
      重置</button
    ><button
      v-if="app.level === 4"
      type="button"
      class="action"
      :disabled="!list.length"
      @click="exporting = true"
    >
      导出
    </button>
  </form>
  <div style="overflow: auto">
    <table class="ag-table">
      <thead>
        <tr>
          <th>会话 ID</th>
          <th>问题</th>
          <th>{{ feedback ? '反馈详情' : '回复内容' }}</th>
          <th>提问人</th>
          <th>来源</th>
          <th>{{ feedback ? '反馈时间' : '提问时间' }}</th>
          <template v-if="feedback"
            ><th>类型</th>
            <th>状态</th></template
          >
          <th>操作</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="t in list.slice((page - 1) * 10, page * 10)" :key="t.id">
          <td :title="t.thread">{{ t.thread.slice(0, 8) }}</td>
          <td>{{ t.question }}</td>
          <td>{{ feedback ? t.feedback?.categories.join('、') || '赞' : t.answer }}</td>
          <td>{{ roles[t.user] }}</td>
          <td>{{ t.channel }}</td>
          <td>{{ stamp(time(t)) }}</td>
          <template v-if="feedback"
            ><td>{{ rating(t) }}</td>
            <td>{{ t.feedback?.status }}</td></template
          >
          <td><button class="text-action" @click="open(t)">详情</button></td>
        </tr>
      </tbody>
    </table>
  </div>
  <p v-if="!list.length" class="ag-empty">暂无匹配记录</p>
  <Pager :total="list.length" :size="10" v-model="page" />
  <SurfaceLayer v-if="detail" title="回答详情" mode="drawer" :width="560" @close="selected = ''">
    <div class="stack">
      <p>会话 {{ detail.thread }}</p>
      <button
        v-for="x in turns.filter(
          (x) =>
            x.thread === detail?.thread && x.user === detail?.user && x.channel === detail?.channel,
        )"
        :key="x.id"
        class="ag-cite"
        :class="{ selected: detail.id === x.id }"
        @click="open(x)"
      >
        {{ x.question }} · a{{ x.version }}
      </button>
      <p>{{ detail.answer }}</p>
      <small>回答 {{ detail.answerId }}</small>
      <RouterLink class="text-action" v-for="x in detail.sources" :key="x.path" :to="x.path"
        >{{ x.title }} v{{ x.v }} 第 {{ x.page }} 页</RouterLink
      >
      <template v-if="detail.feedback"
        ><b>{{ rating(detail) }} · {{ detail.feedback.status }}</b>
        <p>{{ detail.feedback.categories.join('、') }} {{ detail.feedback.note }}</p>
        <p v-for="(line, i) in detail.feedback.log" :key="i">{{ line }}</p>
        <template v-if="feedback && app.level >= 3 && !detail.feedback.positive">
          <select
            class="field"
            aria-label="原因类别"
            v-if="detail.feedback.status === '处理中'"
            v-model="reason"
          >
            <option value="">选择原因类别</option>
            <option v-for="r in reasons" :key="r">{{ r }}</option>
          </select>
          <textarea
            v-if="detail.feedback.status !== '待处理'"
            v-model="note"
            class="field"
            :placeholder="detail.feedback.status === '已处理' ? '重开理由' : '原因及处理说明'"
          />
          <button
            class="action solid"
            @click="detail.feedback.status === '待处理' ? process() : (confirming = true)"
            :disabled="s.busy"
          >
            {{
              detail.feedback.status === '待处理'
                ? '领取'
                : detail.feedback.status === '处理中'
                  ? '完成处理'
                  : '重开'
            }}
          </button>
          <p v-if="s.error">{{ s.notice }}</p>
        </template></template
      >
    </div>
  </SurfaceLayer>
  <ConfirmBox
    v-if="confirming"
    title="确认变更反馈状态？"
    accept="确认提交"
    @close="confirming = false"
    @confirm="process"
    >{{ reason }} {{ note }}</ConfirmBox
  >
  <ConfirmBox
    v-if="exporting"
    title="导出匹配记录？"
    accept="确认导出"
    @close="exporting = false"
    @confirm="download"
    >导出当前条件下全部 {{ list.length }} 条记录。</ConfirmBox
  >
</template>
