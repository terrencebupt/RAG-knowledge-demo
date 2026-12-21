<script setup lang="ts">
import { ref, computed } from 'vue'
import { useRoute } from 'vue-router'
import { roles, type Role } from '../../domain/model'
import { beijing } from '../../domain/documents'
import { issueStates, activeIssue, checks } from '../../domain/governance'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
import { useHealth } from './useHealth'
const { row, base, s, library, save, error, reset } = useHealth(),
  route = useRoute()
const state = ref(''),
  priority = ref(''),
  detection = ref(''),
  type = ref(String(route.query.type ?? '')),
  term = ref('')
const id = ref(String(route.query.issue ?? '')),
  note = ref(''),
  person = ref<Role>('a'),
  deadline = ref('')
const title = (item: string) =>
  library.value?.items.find((i) => i.id === item)?.name ?? '培训资料样例'
const filtered = computed(() =>
  row.value.issues.filter(
    (i) =>
      (state.value ? state.value === i.state : !route.query.type || activeIssue(i)) &&
      (!priority.value || priority.value === i.priority) &&
      (!type.value || type.value === i.type) &&
      (!detection.value || detection.value === i.detection) &&
      (i.id + title(i.item) + i.type).includes(term.value.trim()),
  ),
)
const issue = computed(() => row.value.issues.find((i) => i.id === id.value))
function open(key: string) {
  reset()
  id.value = key
  note.value = ''
  deadline.value = ''
  person.value = issue.value?.people.find((p) => p !== issue.value?.assignee) ?? 'a'
}
const actions = computed(() => {
  const i = issue.value
  if (!i) return []
  const mine = i.assignee === s.role,
    manage = row.value.manage
  if (i.state === '等待审批' && mine) return ['批准', '驳回']
  if (i.state === '待确认' && manage) return ['确认问题', '忽略']
  if (i.state === '待分派' && manage) return ['分派']
  if (i.state === '处理中') return [...(manage ? ['转交'] : []), ...(mine ? ['提交处理'] : [])]
  if (i.state === '待验收' && manage) return ['退回', i.evidence ? '验收通过' : '复检']
  return []
})
async function act(action: string) {
  if (
    await save({
      op: 'issue',
      id: id.value,
      action,
      person: person.value,
      deadline: deadline.value,
      note: note.value,
    })
  )
    open(id.value)
}
</script>
<template>
  <div class="fields">
    <button
      v-for="v in ['待确认', '待分派', '处理中', '待验收', '已关闭']"
      :key="v"
      class="action"
      :class="{ solid: state === v }"
      @click="state = state === v ? '' : v"
    >
      {{ v }} · {{ row.issues.filter((i) => i.state === v).length }}
    </button>
  </div>
  <div class="fields filters">
    <input class="field" placeholder="问题或文档" v-model="term" />
    <select class="field" aria-label="检测项" v-model="detection">
      <option value="">全部检测项</option>
      <option>文档质检</option>
    </select>
    <select class="field" aria-label="问题类型" v-model="type">
      <option value="">全部类型</option>
      <option v-for="t in checks" :key="t">{{ t }}</option>
    </select>
    <select class="field" aria-label="问题状态" v-model="state">
      <option value="">{{ route.query.type ? '待处理' : '全部状态' }}</option>
      <option v-for="t in issueStates" :key="t">{{ t }}</option>
    </select>
    <select class="field" aria-label="优先级" v-model="priority">
      <option value="">全部优先级</option>
      <option>高</option>
      <option>中</option>
      <option>低</option>
    </select>
    <RouterLink
      v-if="!row.summaryOnly"
      class="text-action push"
      :to="base + '/health/admission?mine=1'"
      >待我审批</RouterLink
    >
  </div>
  <div class="grid-scroll">
    <table>
      <thead>
        <tr>
          <th>问题类型</th>
          <th>对象</th>
          <th>状态</th>
          <th>优先级</th>
          <th>置信度</th>
          <th>处理人</th>
          <th>截止时间</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="i in filtered" :key="i.id">
          <td>
            <button class="text-action" @click="open(i.id)">{{ i.type }}</button>
          </td>
          <td>{{ title(i.item) }}</td>
          <td>
            <span class="pill">{{ i.state }}</span>
          </td>
          <td>{{ i.priority }}</td>
          <td>{{ i.confidence }}%</td>
          <td>{{ i.assignee ? roles[i.assignee] : '—' }}</td>
          <td>{{ i.deadline || '—' }}</td>
        </tr>
      </tbody>
    </table>
    <p v-if="!filtered.length" class="empty">暂无匹配问题</p>
  </div>
  <SurfaceLayer v-if="issue" mode="drawer" title="问题详情" :width="560" @close="id = ''">
    <div class="gov stack">
      <div class="fields">
        <h2>{{ issue.type }}</h2>
        <span class="pill">{{ issue.state }}</span>
      </div>
      <RouterLink v-if="issue.item" class="text-action" :to="base + '/' + issue.item + '/preview'"
        >{{ title(issue.item) }} →</RouterLink
      >
      <p class="caption">{{ issue.id }} · 最近发现 {{ issue.seen.replace('T', ' ') }}</p>
      <p v-for="(v, k) in issue.log" :key="k">{{ v }}</p>
      <p v-if="issue.evidence" class="hint">{{ issue.evidence }}</p>
      <div class="fields filters sep" v-if="actions.includes('转交') || actions.includes('分派')">
        <select class="field" aria-label="处理人" v-model="person">
          <option v-for="r in issue.people" :disabled="issue.assignee === r" :key="r" :value="r">
            {{ roles[r] }}
          </option>
        </select>
        <label
          >截止日期
          <input class="field" type="date" :min="beijing().slice(0, 10)" v-model="deadline"
        /></label>
      </div>
      <textarea
        v-if="actions.length"
        :disabled="s.busy"
        class="field"
        rows="4"
        v-model="note"
        placeholder="处理说明或原因"
      />
      <p v-if="error" role="alert" class="problem">{{ error }}</p>
    </div>
    <template #actions
      ><button
        v-for="a in actions"
        :key="a"
        class="action"
        :disabled="s.busy"
        :class="{ solid: !['退回', '忽略', '转交', '驳回'].includes(a) }"
        @click="act(a)"
      >
        {{ a }}
      </button></template
    >
  </SurfaceLayer>
</template>
