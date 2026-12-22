<script setup lang="ts">
import { ref, computed } from 'vue'
import { useRoute } from 'vue-router'
import { roles } from '../../domain/model'
import { periodText, policies, type Policy } from '../../domain/documents'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
import { useHealth } from './useHealth'
import type { GovernanceRow } from '../../application/governance'
const { s, row, base, save, reset, error } = useHealth()
type Entry = GovernanceRow['reviews'][number]
const modal = ref(''),
  draft = ref<Policy>(row.value.policy),
  term = ref(''),
  channel = ref(''),
  status = ref(''),
  mine = ref(!!useRoute().query.mine)
const list = computed(() =>
  row.value.reviews.filter(
    (r) =>
      (!mine.value || r.mine) &&
      r.v.title.includes(term.value.trim()) &&
      (!channel.value || channel.value === r.channel) &&
      (!status.value || r.status === status.value),
  ),
)
const selected = ref<string[]>([]),
  key = ref(''),
  note = ref(''),
  batch = ref<Entry[]>([])
const detail = computed(() => row.value.reviews.find((r) => r.key === key.value))
const plans = computed(() => s.data!.catalog.plans)
const selectedPlan = computed(() => plans.value.find((x) => x.name === draft.value.policy))
function configure() {
  reset()
  const p = row.value.policy
  draft.value = { ...p, reviewers: [...p.reviewers] }
  modal.value = '准入配置'
}
async function update() {
  if (await save({ op: 'policy', config: draft.value })) modal.value = ''
}
function inspect(e: Entry) {
  reset()
  key.value = e.key
  modal.value = '审核详情'
}
function decide(reject: boolean, entry?: Entry) {
  reset()
  note.value = ''
  batch.value = entry ? [entry] : list.value.filter((r) => selected.value.includes(r.key))
  modal.value = reject ? '确认驳回' : '确认通过'
}
function valid(e: Entry) {
  return row.value.reviews.some((r) => r.key === e.key && r.node === e.node && r.mine)
}
async function submit() {
  if (
    await save({
      op: 'decide',
      entries: batch.value.map(({ item, n, node }) => ({ item, n, node })),
      note: note.value,
      reject: modal.value === '确认驳回',
    })
  ) {
    selected.value = []
    modal.value = ''
  }
}
</script>
<template>
  <div class="fields">
    <h2>准入审核</h2>
    <span class="pill">{{ row.policy.enabled ? row.policy.policy : '未启用' }}</span>
    <span
      class="problem"
      v-if="
        row.policy.enabled &&
        !policies.includes(row.policy.policy) &&
        !plans.some((p) => p.name === row.policy.policy)
      "
      >已停用，请更换策略</span
    >
    <RouterLink
      class="text-action"
      v-if="row.manage && s.data?.rights.includes('admission.新增')"
      to="/setting/admission/policies?create=1"
      >新建准入策略</RouterLink
    ><button class="action push" v-if="row.manage" @click="configure">准入配置</button>
  </div>
  <div class="fields filters">
    <input class="field" placeholder="文档标题" v-model="term" />
    <select class="field" aria-label="渠道" v-model="channel">
      <option value="">全部渠道</option>
      <option>知识库</option>
      <option>知识加工</option>
    </select>
    <select class="field" aria-label="审核状态" v-model="status">
      <option value="">全部状态</option>
      <option v-for="v in ['未提交', '待审核', '已驳回', '已准入', '已暂停']" :key="v">
        {{ v }}
      </option>
    </select>
    <label><input type="checkbox" v-model="mine" /> 待我审批</label>
    <button
      class="action push"
      :disabled="!list.some((r) => selected.includes(r.key))"
      @click="decide(false)"
    >
      批量通过
    </button>
    <button
      class="action"
      :disabled="!list.some((r) => selected.includes(r.key))"
      @click="decide(true)"
    >
      批量驳回
    </button>
  </div>
  <div class="grid-scroll">
    <table>
      <thead>
        <tr>
          <th>选择</th>
          <th>文档标题</th>
          <th>渠道</th>
          <th>提交人</th>
          <th>创建时间</th>
          <th>状态</th>
          <th>当前审批人</th>
          <th>发布进度</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="r in list" :key="r.key">
          <td>
            <input
              type="checkbox"
              v-model="selected"
              :value="r.key"
              :aria-label="'选择 ' + r.v.title + ' v' + r.n"
            />
          </td>
          <td>
            <button class="text-action" @click="inspect(r)">{{ r.v.title }} · v{{ r.n }}</button>
          </td>
          <td>{{ r.channel }}</td>
          <td>{{ r.v.editor }}</td>
          <td>{{ r.v.at.replace('T', ' ') }}</td>
          <td>
            <span class="pill">{{ r.status }}</span>
          </td>
          <td>{{ r.status === '待审核' ? roles[r.reviewer] : '—' }}</td>
          <td>{{ r.v.stage }}</td>
        </tr>
      </tbody>
    </table>
    <p v-if="!list.length" class="empty">暂无准入记录</p>
  </div>
  <SurfaceLayer v-if="modal" :title="modal" mode="drawer" :width="560" @close="modal = ''">
    <div class="stack gov">
      <template v-if="modal === '准入配置'">
        <label><input type="checkbox" v-model="draft.enabled" /> 启用知识准入</label>
        <template v-if="draft.enabled">
          <label class="stack"
            >准入策略<select class="field" v-model="draft.policy" @change="draft.reviewers = []">
              <option value="">请选择可用策略</option>
              <option v-for="v in policies" :key="v">{{ v }}</option>
              <option v-for="p in plans" :key="p.name">{{ p.name }}</option>
            </select></label
          >
          <div v-if="selectedPlan" class="hint">
            共 {{ selectedPlan.count }} 条规则 ·
            {{
              selectedPlan.manual ? '必须配置人工节点' : '无节点且未命中驳回时自动通过'
            }}。策略升级需明确选择版本。
          </div>
          <div v-else-if="draft.policy" class="hint">
            共 {{ draft.policy === policies[0] ? 2 : 1 }} 条规则 ·
            标题、说明、标签和元数据含“禁止入库”时自动驳回。{{
              draft.policy === policies[0]
                ? '含“复核”时需人工复核，未命中仍按配置顺序审批。'
                : '其余自动准入。'
            }}
          </div>
          <template v-if="draft.policy === policies[0] || selectedPlan">
            <h2>审批流程 · 顺序审批</h2>
            <label v-for="(_, i) in draft.reviewers" :key="i" class="fields filters"
              >节点 {{ i + 1
              }}<select class="field" v-model="draft.reviewers[i]">
                <option v-for="r in row.people" :key="r" :value="r">{{ roles[r] }}</option></select
              ><button class="text-action" @click="draft.reviewers.splice(i, 1)">
                移除
              </button></label
            >
            <button
              class="action"
              :disabled="draft.reviewers.length >= row.people.length"
              @click="draft.reviewers.push(row.people.find((r) => !draft.reviewers.includes(r))!)"
            >
              添加审批节点
            </button>
          </template></template
        >
        <p class="caption">变更仅作用于新提交版本。已提交版本保留当时规则与审批节点。</p>
      </template>
      <template v-else-if="modal === '审核详情' && detail">
        <h2>{{ detail.v.title }} · v{{ detail.n }}</h2>
        <p>
          {{ detail.status }} · {{ detail.v.stage
          }}{{ detail.v.reason ? ' · ' + detail.v.reason : '' }}
        </p>
        <p v-if="detail.paused" class="hint">节点权限已变化或提交已过期，审批暂停。</p>
        <p>渠道　{{ detail.channel }} · {{ detail.v.flowJob || '本地导入' }}</p>
        <p>
          {{ detail.v.editor }} 提交于 {{ detail.v.at.replace('T', ' ') }}　完成于
          {{ detail.v.reviewed?.replace('T', ' ') || '—' }}
        </p>
        <p>有效期　{{ periodText(detail.v.submission ?? detail.v) }}</p>
        <p>
          标签　{{ detail.v.submission?.labels.join('、') || '无' }}　元数据　{{
            detail.v.submission?.metadata || '无'
          }}
        </p>
        <p v-for="(v, k) in detail.v.submission?.attributes" :key="k">{{ k }}　{{ v }}</p>
        <p>说明　{{ detail.v.note || '无' }}</p>
        <h2 class="sep">规则 · {{ detail.v.policy }}</h2>
        <p v-for="line in detail.v.review?.results" :key="line">{{ line }}</p>
        <h2 class="sep">审批节点</h2>
        <p v-for="(r, k) in detail.v.review?.reviewers" :key="k">
          {{
            detail.v.review?.records[k]?.replace('T', ' ') ||
            '节点 ' +
              (k + 1) +
              ' · ' +
              roles[r] +
              (detail.status === '已驳回' ? ' · 已终止' : ' · 未处理')
          }}
        </p>
        <RouterLink class="text-action" :to="base + '/' + detail.item + '/admission-records'"
          >查看版本审核记录 →</RouterLink
        >
      </template>
      <template v-else>
        <p>
          可处理 {{ batch.filter(valid).length }} 条，跳过
          {{ batch.filter((e) => !valid(e)).length }} 条。
        </p>
        <p v-for="e in batch" :key="e.key">
          {{ e.v.title }} · v{{ e.n }}　{{
            valid(e) ? '节点 ' + (e.node + 1) : '跳过 · 已失效、已处理或非本人节点'
          }}
        </p>
        <textarea rows="4" class="field" placeholder="审批说明，驳回必填" v-model="note" />
      </template>
      <p class="problem" role="alert" v-if="error">{{ error }}</p>
    </div>
    <template #actions>
      <button class="action" @click="modal = ''">取消</button>
      <button class="action solid" v-if="modal === '准入配置'" @click="update">保存配置</button>
      <template v-else-if="modal === '审核详情'"
        ><template v-if="detail?.mine"
          ><button class="action" @click="decide(true, detail)">驳回</button
          ><button class="action solid" @click="decide(false, detail)">通过</button></template
        ></template
      >
      <button v-else class="action solid" :disabled="!batch.some(valid) || s.busy" @click="submit">
        {{ modal }}
      </button>
    </template>
  </SurfaceLayer>
</template>
