<script setup lang="ts">
import { computed, ref, onUnmounted } from 'vue'
import type { Row } from '../../application/operations'
import { useSession } from '../../application/session'
import { displayTime, locationKey, vote } from '../../domain/operations'
import { roles, type Role } from '../../domain/model'
import { reasons, type Resolution } from '../../domain/feedback'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
const p = defineProps<{ row: Row; sample: string; feedback: boolean }>()
const emit = defineEmits<{ close: [] }>()
const s = useSession(),
  f = computed(() => p.row.feedback)
const revision = ref(f.value?.revision),
  action = ref<Resolution['action']>(),
  note = ref(''),
  reason = ref(''),
  target = ref<Role>(),
  fail = ref(false),
  error = ref('')
const stale = computed(() => revision.value !== f.value?.revision)
function clear() {
  revision.value = f.value?.revision
  note.value = reason.value = error.value = ''
  action.value = target.value = undefined
  fail.value = false
}
let disposed = false
onUnmounted(() => (disposed = true))
async function commit() {
  const r = p.row,
    feedback = f.value
  if (!feedback || stale.value || !action.value || s.busy) return
  if (fail.value) {
    fail.value = false
    error.value = '保存失败，已保留输入，请重试'
    return
  }
  const ok = await s.act({
    kind: 'operation',
    command: {
      sample: p.sample,
      app: r.app,
      turn: r.turn,
      answer: r.answerId,
      feedback: feedback.id,
      revision: revision.value!,
      action: action.value,
      note: note.value,
      reason: reason.value,
      target: target.value,
    },
  })
  if (disposed) return
  if (ok) {
    clear()
    emit('close')
  } else error.value = s.notice
}
const linked = computed(() => {
  const locate = p.feedback ? locationKey(p.row) : f.value?.id
  return {
    path: p.feedback ? '/operation/history' : '/operation/feedback',
    query: { sample: p.sample, locate, detail: p.row.answerId },
  }
})
</script>
<template>
  <SurfaceLayer
    mode="drawer"
    :width="590"
    :title="feedback ? '反馈详情' : '问答详情'"
    @close="emit('close')"
  >
    <div class="gov stack op-detail">
      <div class="fields">
        <span class="pill">{{ row.appName }} · a{{ row.version }}</span
        >{{ row.channel }} · {{ row.formal ? '正式' : '调试记录'
        }}<span class="caption push">{{ displayTime(row.time) }}</span>
      </div>
      <p class="caption">会话 {{ row.thread }} · 第 {{ row.round }} 轮 · {{ row.name }}</p>
      <h2>{{ row.question }}</h2>
      <p class="hint quote">{{ row.answer }}</p>
      <p class="caption">回答 {{ row.answerId }} · {{ row.topic || '未归类' }}</p>
      <div class="stack sep">
        <div class="fields">
          <b>回答依据</b><span class="muted">{{ row.retrieval }}</span>
          <RouterLink
            v-if="row.debug"
            class="text-action push"
            :to="{
              path: '/legacy-agent/edit',
              query: { mjAppid: row.app, appType: '对话', section: '对话调试' },
            }"
            >检查应用配置</RouterLink
          >
        </div>
        <template v-for="x in row.sources" :key="x.path + x.index">
          <RouterLink v-if="x.path" class="text-action" :to="x.path"
            >{{ x.scope }} / {{ x.title }} v{{ x.v }} · 第 {{ x.page }} 页 · 切片
            {{ x.index + 1 }}</RouterLink
          >
          <details v-else>
            <summary>{{ x.scope }} / {{ x.title }} v{{ x.v }} · 切片 {{ x.index + 1 }}</summary>
            <p class="hint">只读样例 · {{ x.quote }}</p>
          </details>
        </template>
      </div>
      <div class="fields sep">
        <b>{{ vote(row) }}</b><span v-if="f" class="pill">{{ f.status }}</span>
        <RouterLink v-if="f" class="text-action push" :to="linked">{{
          feedback ? '查看原问答' : '查看反馈'
        }}</RouterLink>
      </div>
      <template v-if="f">
        <p>反馈 {{ f.id }} · {{ f.categories.join('、') || '点赞' }} {{ f.note }}</p>
        <p class="caption">
          首次评价 {{ displayTime(f.at) }} · 最近变更 {{ displayTime(f.updated) }}
        </p>
        <div v-if="feedback" class="stack">
          <b>处理轨迹 · {{ f.handler ? roles[f.handler] : '暂无处理人' }}</b>
          <p v-for="(line, i) in f.log" :key="i" class="caption">{{ line }}</p>
          <p v-if="!f.log.length" class="caption">暂无处理记录</p>
          <p class="hint" v-if="stale">
            反馈已更新，旧操作已失效。<button class="text-action" @click="clear">重载详情</button>
          </p>
          <div v-else-if="!f.positive" class="stack sep">
            <div v-if="!action" class="fields">
              <template v-if="f.status === '待处理'">
                <button class="action solid" @click="action = '领取'">领取</button>
                <button class="action" @click="action = '直接处理'">直接处理</button>
              </template>
              <button
                class="action solid"
                v-if="f.status === '处理中' && s.role === f.handler"
                @click="action = '完成处理'"
              >
                完成处理
              </button>
              <button
                class="action"
                v-if="row.manage && f.status !== '已处理'"
                :disabled="!row.targets.length"
                @click="action = '改派'"
              >
                改派
              </button>
              <button
                class="action"
                v-if="row.manage && f.status === '已处理'"
                @click="action = '重开'"
              >
                重开
              </button>
            </div>
            <template v-else>
              <b>{{ action }} · {{ f.id }}</b>
              <select class="field" v-if="action === '改派'" aria-label="新处理人" v-model="target">
                <option :value="undefined">请选择新处理人</option>
                <option v-for="v in row.targets" :value="v" :key="v">{{ roles[v] }}</option>
              </select>
              <template v-if="!['领取', '改派'].includes(action)">
                <select
                  class="field"
                  v-if="action !== '重开'"
                  v-model="reason"
                  aria-label="原因类别"
                >
                  <option value="">请选择原因类别</option>
                  <option v-for="v in reasons" :key="v">{{ v }}</option>
                </select>
                <textarea
                  rows="3"
                  class="field"
                  v-model="note"
                  :placeholder="
                    action === '重开' ? '重开理由' : '处理说明，可记录修订版本与复核结果'
                  "
                />
              </template>
              <label><input type="checkbox" v-model="fail" /> 模拟本次保存失败</label>
              <p class="problem" role="alert" v-if="error">{{ error }}</p>
              <div class="actions">
                <button class="action" :disabled="s.busy" @click="clear">取消</button>
                <button class="action solid" :disabled="s.busy" @click="commit">
                  确认{{ action }}
                </button>
              </div>
            </template>
          </div>
        </div>
      </template>
      <template v-if="!feedback">
        <details v-if="row.message" class="sep">
          <summary>消息 {{ row.message }} · 查看 3 次调用样例</summary>
          <p class="hint">
            C1 · Embedding · 80 tokens<br />C2 · Rerank · 20 tokens<br />C3 · LLM · 300 tokens
          </p>
          <RouterLink
            class="text-action"
            :to="{ path: '/operation/model-monitor', query: { message: row.message } }"
            >核对模型调用明细</RouterLink
          >
        </details>
        <p v-else class="caption">未记录可查看的模型调用</p>
      </template>
    </div>
  </SurfaceLayer>
</template>
