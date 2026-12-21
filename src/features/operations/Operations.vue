<script setup lang="ts">
import { computed, ref, shallowRef, watch, nextTick, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ListFilter, RefreshCw } from 'lucide-vue-next'
import { useSession } from '../../application/session'
import { readOperations } from '../../application/service'
import type { OperationView } from '../../application/operations'
import { displayTime, days, matching, metrics, split, type Query } from '../../domain/operations'
import { examples } from '../../domain/operationSamples'
import { stamp } from '../../domain/model'
import Overview from './Overview.vue'
import Records from './Records.vue'
import '../governance/governance.css'
import './operations.css'
const s = useSession(),
  route = useRoute(),
  router = useRouter()
const page = String(route.meta.pageId),
  analysis = page === 'P09',
  feedback = page === 'P10'
const context = s.data!.context
const params = Object.fromEntries(
  Object.entries(route.query).filter(([, v]) => typeof v === 'string'),
) as Query
const sample = params.sample || ''
const now = sample ? Date.parse(stamp) : Date.now()
const defaults = days(now, page === 'P11' ? 60 : 30)
const q: Query = { ...(!params.locate ? defaults : {}), ...params }
const advanced = ref(false),
  error = ref(''),
  failure = ref(''),
  draft = ref({ ...q }),
  refresh = ref(0),
  loading = ref(false)
const data = shallowRef<OperationView>()
const rows = computed(() => matching(data.value?.rows ?? [], page, q))
const cards = computed(() => metrics(rows.value, page, now))
const badge = [q.from || q.to, q.type, q.channel, q.status].filter(Boolean).length
const groups: Record<string, string[]> = {
  channel: ['站内', 'SDK'],
  type: ['点赞', '点踩'],
  status: ['无需处理', '待处理', '处理中', '已处理'],
}
const labels: Record<string, string> = { channel: '反馈来源', type: '反馈类型', status: '处理状态' }
const entry = history.state?.aisEntry
const scrollKey = 'ais.ops.y.' + entry
const stop = router.beforeEach(() =>
  sessionStorage.setItem(scrollKey, String(document.querySelector('.shell-body')?.scrollTop ?? 0)),
)
onUnmounted(stop)
watch(
  [() => s.data, refresh],
  async (_, __, cleanup) => {
    let current = true
    cleanup(() => (current = false))
    loading.value = true
    try {
      const fresh = await readOperations(context, sample)
      if (!current) return
      const first = !data.value
      data.value = fresh
      failure.value = ''
      if (first) {
        await nextTick()
        if (current)
          document
            .querySelector('.shell-body')
            ?.scrollTo(0, Number(sessionStorage.getItem(scrollKey)) || 0)
      }
    } catch {
      if (current) {
        data.value = undefined
        failure.value = '无法读取当前范围，请检查访问权限后重试'
      }
    } finally {
      if (current) loading.value = false
    }
  },
  { immediate: true },
)
function update(query: Query) {
  draft.value = { ...query }
  error.value = ''
  advanced.value = false
  router.replace({ query })
}
function search() {
  const { from, to } = draft.value
  if (from && to && from > to) {
    error.value = '开始日期不能晚于结束日期'
    return
  }
  if (analysis && (!from || !to || Date.parse(to) - Date.parse(from) >= 366 * 86400000)) {
    error.value = '请选择完整的统计时间，最多 366 天'
    return
  }
  const fields: Query = { sample, from, to }
  if (analysis && q.cats) fields.cats = q.cats
  for (const key of ['term', 'user', 'app', 'channel', 'type', 'status'])
    if (draft.value[key]) fields[key] = draft.value[key].trim()
  update(fields)
}
function reset() {
  update({ sample, ...(feedback ? { from: '', to: '' } : defaults) })
}
function toggle() {
  advanced.value = !advanced.value
  draft.value = { ...q, term: draft.value.term }
  error.value = ''
}
function check(key: string, v: string) {
  const a = split(draft.value[key])
  draft.value[key] = (a.includes(v) ? a.filter((x) => x !== v) : [...a, v]).join(',')
}
function clearDates() {
  draft.value.from = ''
  draft.value.to = ''
}
function change(e: Event) {
  update({ sample: (e.target as HTMLSelectElement).value })
}
</script>
<template>
  <section class="gov stack ops">
    <header class="fields filters">
      <h1>{{ route.meta.title }}</h1>
      <span class="caption"
        >{{
          feedback ? '按首次评价时间' : analysis ? '按正式提问时间' : '按提问时间 · 含调试请求'
        }}
        · 北京时间</span
      >
      <span class="push caption">{{
        loading
          ? '正在刷新…'
          : sample
            ? '独立样例 · 2026-12-15'
            : data
              ? '更新于 ' + displayTime(data.now)
              : '本地数据'
      }}</span>
      <select class="field" aria-label="数据范围" :value="sample" @change="change">
        <option value="">本地记录</option>
        <option v-for="v in examples" :key="v">{{ v }}</option>
      </select>
      <button class="action" aria-label="刷新数据" :disabled="loading" @click="refresh++">
        <RefreshCw :size="15" />
      </button>
    </header>
    <p v-if="failure" class="hint" role="alert">
      {{ failure }} <button class="text-action" @click="refresh++">重试</button>
    </p>
    <template v-else-if="data">
      <p v-if="q.locate" class="hint fields">
        {{
          feedback
            ? (q.origin === 'analysis' ? '按提问时间定位' : '按反馈标识定位') +
              ' · 不限首次评价时间'
            : '原问答定位 · 仅显示此轮回答'
        }}
        <button class="text-action push" @click="reset">
          {{ feedback ? '切换为普通查询 · 首次评价时间' : '返回普通查询' }}
        </button>
      </p>
      <form v-else class="stack box op-form" @submit.prevent="search">
        <div class="fields filters">
          <input
            v-if="!analysis"
            class="field"
            type="search"
            v-model="draft.term"
            placeholder="搜索问题"
            aria-label="问题"
          />
          <input
            v-if="page === 'P11'"
            class="field"
            v-model="draft.user"
            placeholder="用户名"
            aria-label="用户名"
          />
          <template v-if="!feedback">
            <select aria-label="应用" class="field" v-model="draft.app">
              <option :value="undefined">全部应用</option>
              <option v-for="a in data.apps" :key="a.id" :value="a.id">{{ a.name }}</option>
            </select>
            <template v-if="!analysis">
              <select aria-label="渠道来源" class="field" v-model="draft.channel">
                <option :value="undefined">全部渠道</option>
                <option v-for="v in ['站内', 'SDK', '预览', '调试']" :key="v">{{ v }}</option>
              </select>
              <select aria-label="评价状态" class="field" v-model="draft.type">
                <option :value="undefined">全部评价</option>
                <option v-for="v in ['点赞', '点踩', '未评价', '调试记录']" :key="v">
                  {{ v }}
                </option>
              </select>
            </template>
          </template>
          <template v-if="!feedback || advanced">
            <input aria-label="开始日期" class="field" type="date" v-model="draft.from" />至<input
              aria-label="结束日期"
              class="field"
              type="date"
              v-model="draft.to"
            />
            <button v-if="!analysis" type="button" class="text-action" @click="clearDates">
              清空日期
            </button>
          </template>
          <button
            v-if="feedback"
            type="button"
            class="action"
            :aria-expanded="advanced"
            @click="toggle"
          >
            <ListFilter :size="16" />高级筛选{{ badge ? ' (' + badge + ')' : '' }}
          </button>
          <button class="action solid">查询</button
          ><button type="button" class="action" @click="reset">重置</button>
          <span v-if="feedback && !advanced" class="push caption"
            >{{ q.from || '不限' }} 至 {{ q.to || '不限' }}</span
          >
        </div>
        <template v-if="advanced"
          ><div v-for="(values, key) in groups" :key="key" class="fields op-checks">
            <span class="muted">{{ labels[key] }}</span>
            <label v-for="v in values" :key="v"
              ><input
                type="checkbox"
                :checked="split(draft[key]).includes(v)"
                @change="check(key, v)"
              />
              {{ v }}</label
            >
          </div></template
        >
        <p v-if="error" role="alert" class="problem">{{ error }}</p>
      </form>
      <div class="cards op-cards" :class="{ seven: analysis }">
        <div v-for="[label, value, hint] in cards" :key="label" class="box">
          <p>{{ label }}</p>
          <div class="metric">{{ value }}</div>
          <small class="caption">{{ hint }}</small>
        </div>
      </div>
      <Overview v-if="analysis" :rows :q :data :sample />
      <Records v-else :rows :q :sample :feedback :page :data />
    </template>
    <div v-else class="box empty">正在读取授权范围内的记录…</div>
  </section>
</template>
