<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useSession } from '../application/session'
import {
  ArrowUpRight,
  FileText,
  Database,
  CloudOff,
  FlaskConical,
  Check,
  RefreshCw,
} from 'lucide-vue-next'
const s = useSession()
const p = computed(() => s.data?.production)
const title = ref(p.value?.title || ''),
  revision = ref(p.value?.revision || 0)
const initial = s.data!.context,
  owner = crypto.randomUUID()
const attempt = ref(0)
let commandId = crypto.randomUUID()
watch(title, () => (commandId = crypto.randomUUID()))
function reload() {
  title.value = p.value!.title
  revision.value = p.value!.revision
  commandId = crypto.randomUUID()
}
async function save() {
  const input = title.value
  const ok = await s.act(
    { kind: 'save', revision: revision.value, title: input, commandId },
    initial,
  )
  if (ok && p.value && input === title.value) reload()
}
async function lease() {
  await s.act({ kind: 'lease', owner })
  if (p.value?.run?.owner === owner) attempt.value = p.value.run.attempt
}
const steps = computed(() => [
  ['接收原件', p.value?.run ? 'v1 已保存 · 2 MB' : '等待接收 PDF', !!p.value?.run],
  [
    '解析与重试',
    p.value?.run?.id === 'R2'
      ? 'R2 · 租约 ' + p.value.run.attempt
      : p.value?.run
        ? 'R1 解析失败，请重试'
        : '首次解析将模拟失败',
    p.value?.run?.id === 'R2',
  ],
  [
    '切片交付',
    p.value?.unknown ? '响应丢失，等待核对' : p.value?.receipt || '等待目标回执',
    !!p.value?.receipt,
  ],
])
</script>
<template>
  <div class="heading">
    <div>
      <h1>数据与任务</h1>
      <p>验证原件接收、失败重试与交付回执的一致性。</p>
    </div>
    <span class="badge"><CloudOff />本地演示</span>
  </div>
  <div v-if="p" class="grid">
    <div class="stack">
      <section>
        <div class="sectionTop">
          <h2>文档工作区</h2>
          <RouterLink to="/knowledge/A/X/preview">预览原件 <ArrowUpRight /></RouterLink>
        </div>
        <div class="file">
          <div class="fileIcon"><FileText /><b>PDF</b></div>
          <div>
            <strong>{{ p.title }}</strong>
            <p>差旅制度库　/　12 页　·　2 MB　·　v1</p>
          </div>
        </div>
        <form @submit.prevent="save">
          <label for="title"
            >文档名称 <small>修订 {{ revision }}</small></label
          >
          <div class="row">
            <input id="title" v-model="title" maxlength="80" required /><button
              class="primary"
              :disabled="s.busy"
            >
              保存
            </button>
          </div>
          <button v-if="revision !== p.revision" type="button" class="link" @click="reload">
            已更新至修订 {{ p.revision }}，重载最新名称
          </button>
        </form>
      </section>
      <section>
        <div class="sectionTop">
          <h2>本地存储</h2>
          <button class="icon" aria-label="刷新数据" @click="s.refresh()"><RefreshCw /></button>
        </div>
        <div class="metrics">
          <div
            v-for="(v, k) in {
              原件: p.totals.files,
              版本: p.totals.versions,
              运行: p.totals.runs,
              切片: p.totals.chunks,
              回执: p.totals.receipts,
              审计: p.totals.audit,
            }"
            :key="k"
          >
            <small>{{ k }}</small><b :data-testid="k">{{ v }}</b>
          </div>
        </div>
        <div class="foot">
          <Database />样本代次 {{ s.data?.context.epoch.slice(0, 8) }}
          <span>已用容量 {{ p.bytes / 1048576 }} MB</span>
        </div>
      </section>
    </div>
    <section class="timeline">
      <div class="sectionTop">
        <h2>入库任务</h2>
        <span class="tag">流程 P · p3</span>
      </div>
      <div v-for="([name, description, done], i) in steps" :key="i" class="step" :class="{ done }">
        <div class="number">
          <Check v-if="done" /><span v-else>{{ i + 1 }}</span>
        </div>
        <div>
          <strong>{{ name }}</strong>
          <p>{{ description }}</p>
          <button v-if="i === 0 && !done" class="primary" @click="s.act({ kind: 'accept' })">
            接收原件
          </button>
          <button v-if="i === 1 && p.run && !p.receipt && !p.unknown" @click="lease">
            {{ done ? '重新领取' : '领取重试任务' }}
          </button>
          <div v-if="i === 2 && p.run?.id === 'R2' && !p.receipt" class="row">
            <button
              v-if="!p.unknown"
              :disabled="!attempt"
              class="primary"
              @click="s.act({ kind: 'commit', owner, attempt, lose: false })"
            >
              交付切片
            </button>
            <button @click="s.act({ kind: 'lookup' })">查询回执</button>
          </div>
        </div>
      </div>
    </section>
    <section class="wide">
      <div class="sectionTop">
        <h2><FlaskConical />故障模拟</h2>
        <small>仅操作本地样本</small>
      </div>
      <div class="row wrap">
        <button :disabled="!!p.run" @click="s.act({ kind: 'accept', fault: 'abort' })">
          中止写入
        </button>
        <button :disabled="!!p.run" @click="s.act({ kind: 'accept', fault: 'quota' })">
          模拟配额不足
        </button>
        <button :disabled="!attempt" @click="s.act({ kind: 'commit', owner, attempt, lose: true })">
          交付并丢失响应
        </button>
        <button :disabled="!p.run" @click="s.act({ kind: 'late', run: 'R1' })">重放 R1</button>
        <button @click="s.act({ kind: 'reset', fail: true, seq: s.data!.seq })">
          模拟复位失败
        </button>
      </div>
    </section>
  </div>
  <section v-else class="empty">
    当前任务仅限资料维护者操作。<RouterLink to="/demo/tools">查看会话权限</RouterLink>
  </section>
</template>
