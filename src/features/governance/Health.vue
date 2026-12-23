<script setup lang="ts">
import { ref, computed } from 'vue'
import { useRoute } from 'vue-router'
import { Settings2, HeartPulse } from 'lucide-vue-next'
import { beijing } from '../../domain/documents'
import { dimensions, weightError, activeIssue, grade, display } from '../../domain/governance'
import type { LibraryView } from '../../domain/knowledge'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
import { useHealth } from './useHealth'
import Trend from './Trend.vue'
import Issues from './Issues.vue'
import Admission from './Admission.vue'
import Inspection from './Inspection.vue'
import ReportLayout from './ReportLayout.vue'
import './governance.css'
defineProps<{ library: LibraryView }>()
const { row, base, s, error, save, reset } = useHealth(),
  route = useRoute()
const period = ref(30),
  modal = ref(''),
  weights = ref<number[]>([]),
  fail = ref(false)
const pending = computed(() => row.value.issues.filter(activeIssue).length)
const current = computed(() => row.value.current)
const start = computed(() => beijing(Date.now() - (period.value - 1) * 86400000).slice(0, 10))
function edit() {
  reset()
  weights.value = [...(row.value.pending?.weights ?? current.value.weights)]
  modal.value = '调整权重'
  fail.value = false
}
async function submit() {
  if (modal.value === '调整权重') {
    modal.value = '确认重算'
    return
  }
  if (await save({ op: 'score', weights: weights.value, fail: fail.value })) modal.value = ''
}
</script>
<template>
  <ReportLayout v-if="row" title="知识健康" :library="library"
    ><template #tabs>
      <RouterLink :to="base + '/health'">健康总览</RouterLink>
      <RouterLink :to="{ path: base + '/health/issues', query: { type: route.query.type } }"
        >待处理任务 ({{ pending }})</RouterLink
      >
      <RouterLink v-if="!row.summaryOnly" :to="base + '/health/admission'">知识准入</RouterLink>
      <RouterLink v-if="row.manage" :to="base + '/health/inspection'">质检计划</RouterLink>
    </template>
    <div class="fields">
      <h1>{{ route.path.endsWith('/health') ? '知识健康总览' : '知识健康' }}</h1>
      <span class="caption">{{ row.name }}</span><RouterLink
        v-if="s.role === 'a'"
        class="text-action push"
        to="/knowledge-health/analytics"
        >全局健康分析</RouterLink
      >
    </div>

    <p v-if="route.query.type" class="hint">来自全局问题分布 · {{ route.query.type }}</p>
    <Issues v-if="route.path.endsWith('/issues')" />
    <Admission v-else-if="route.path.endsWith('/admission')" />
    <Inspection v-else-if="route.path.endsWith('/inspection')" />
    <template v-else>
      <div class="box stack">
        <div class="fields">
          <HeartPulse color="#335bd5" :size="20" />
          <h2>健康评分</h2>
          <button
            v-if="row.manage"
            class="action push"
            :disabled="!!row.pending?.due"
            @click="edit"
          >
            <Settings2 :size="16" />调整权重
          </button>
        </div>
        <div class="fields">
          <strong class="metric">{{ display(current.score) }}</strong><span class="pill">{{
            grade(current.score)
          }}</span
          ><span class="caption"
            >计算时间　{{ current.at.replace('T', ' ') || '—' }} · 本地评分样例</span
          >
          <RouterLink class="text-action push" :to="base + '/health/issues'"
            >{{ pending }} 项待处理问题 →</RouterLink
          >
        </div>
        <div class="hint" v-if="row.pending || row.dirty">
          {{
            row.pending?.due
              ? '正在重算，保留上次结果'
              : row.pending
                ? '重算失败 · 待计算权重 ' + row.pending.weights.join(' / ')
                : '问题已验收，评分待更新'
          }}
          <button
            class="text-action"
            v-if="row.manage && !row.pending?.due"
            @click="
              save(
                { op: 'score', weights: row.pending?.weights ?? current.weights, fail: false },
                true,
              )
            "
          >
            {{ row.pending ? '重试重算' : '立即重算' }}
          </button>
        </div>
        <div class="cards">
          <div class="stack" v-for="(d, i) in dimensions" :key="d">
            <div class="fields">
              {{ d }}<small class="caption push">权重 {{ current.weights[i] }}%</small>
            </div>
            <strong>{{ display(current.values[i]) }}</strong>
            <div class="track"><i :style="{ width: (current.values[i] ?? 0) + '%' }"></i></div>
          </div>
        </div>
      </div>
      <div class="box stack">
        <div class="fields">
          <h2>健康评分趋势</h2>
          <span class="push" /><button
            class="action"
            v-for="n in [30, 90, 180]"
            :class="{ solid: period === n }"
            :key="n"
            @click="period = n"
          >
            {{ n }} 天
          </button>
        </div>
        <Trend :history="[row.history]" :start="start" :end="beijing().slice(0, 10)" />
      </div>
      <SurfaceLayer v-if="modal" :width="384" :title="modal" @close="modal = ''">
        <div class="gov stack">
          <p>{{ row.name }} · 仅重算本库当前评分，历史快照保留。</p>
          <template v-if="modal === '调整权重'"
            ><label class="stack" v-for="(d, i) in dimensions" :key="d"
              >{{ d }}（%）<input
                type="number"
                class="field"
                min="0"
                max="100"
                v-model.number="weights[i]"
            /></label>
            <p :class="{ problem: weightError(weights) }">
              {{ weightError(weights) || '合计 100%' }}
            </p>
            <label><input type="checkbox" v-model="fail" /> 模拟本次重算失败</label></template
          >
          <p v-else>{{ weights.join('% / ') }}% · 确认使用以上权重？</p>
          <p class="problem" v-if="error">{{ error }}</p>
        </div>
        <template #actions
          ><button class="action" @click="modal = ''">取消</button
          ><button
            class="action solid"
            :disabled="!!weightError(weights) || s.busy"
            @click="submit"
          >
            {{ modal === '调整权重' ? '保存' : '确认重算' }}
          </button></template
        >
      </SurfaceLayer>
    </template>
  </ReportLayout>
</template>
