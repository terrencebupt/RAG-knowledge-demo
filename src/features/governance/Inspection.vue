<script setup lang="ts">
import { ref } from 'vue'
import { checks } from '../../domain/governance'
import { beijing } from '../../domain/documents'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
import { useHealth } from './useHealth'
const { row, base, error, save, reset } = useHealth()
const modal = ref(false),
  name = ref(''),
  policy = ref(''),
  periodic = ref(false),
  time = ref(''),
  fail = ref(false)
function open() {
  reset()
  modal.value = true
  name.value = policy.value = time.value = ''
  periodic.value = false
}
async function create() {
  if (
    await save({
      op: 'plan',
      name: name.value,
      policy: policy.value,
      periodic: periodic.value,
      time: time.value,
    })
  )
    modal.value = false
}
</script>
<template>
  <div class="fields">
    <h2>质检计划</h2>
    <label class="push"><input type="checkbox" v-model="fail" /> 模拟运行失败</label
    ><button class="action solid" @click="open">新建计划</button>
  </div>
  <p v-if="error && !modal" class="problem">{{ error }}</p>
  <div class="grid-scroll">
    <table>
      <thead>
        <tr>
          <th>名称</th>
          <th>策略</th>
          <th>运行模式</th>
          <th>下次运行</th>
          <th>状态</th>
          <th>操作</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="p in row.plans" :key="p.id">
          <td>{{ p.name }}</td>
          <td>{{ p.policy }}</td>
          <td>{{ p.time ? '每日 ' + p.time : '手动' }}</td>
          <td>{{ p.next ? beijing(p.next).replace('T', ' ') : '—' }}</td>
          <td>{{ p.enabled ? '已启用' : '已停用' }}</td>
          <td class="fields">
            <button
              class="text-action"
              :disabled="!p.enabled"
              @click="save({ op: 'run', id: p.id, fail }, true)"
            >
              {{ p.time ? '模拟触发' : '立即运行' }}</button
            ><button class="text-action" @click="save({ op: 'toggle', id: p.id }, true)">
              {{ p.enabled ? '停用' : '启用' }}
            </button>
          </td>
        </tr>
      </tbody>
    </table>
    <p class="empty" v-if="!row.plans.length">暂无质检计划</p>
  </div>
  <h2>全库运行历史</h2>
  <div class="grid-scroll">
    <table>
      <thead>
        <tr>
          <th>运行标识</th>
          <th>计划 / 策略</th>
          <th>状态</th>
          <th>进度</th>
          <th>新增问题</th>
          <th>当前问题</th>
          <th>开始时间</th>
          <th>操作</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="r in row.runs" :key="r.id">
          <td :title="r.id">{{ r.id.slice(0, 8) }}</td>
          <td>{{ r.name }} / {{ r.policy }}</td>
          <td>{{ r.reason || (r.due ? '运行中' : '已完成') }}</td>
          <td>{{ r.due ? '50%' : r.reason ? '失败' : '100%' }}</td>
          <td>{{ r.added }}</td>
          <td>{{ r.total }}</td>
          <td>{{ r.started.replace('T', ' ') }}</td>
          <td>
            <button
              v-if="r.reason"
              class="text-action"
              @click="save({ op: 'retry', id: r.id }, true)"
            >
              重试
            </button>
            <RouterLink
              class="text-action"
              :to="{ path: base + '/health/issues', query: { type: r.policy } }"
              >查看问题</RouterLink
            >
          </td>
        </tr>
      </tbody>
    </table>
    <p v-if="!row.runs.length" class="empty">暂无运行历史</p>
  </div>
  <SurfaceLayer v-if="modal" title="新建质检计划" @close="modal = false"
    ><div class="gov stack">
      <label class="stack">计划名称<input class="field" v-model="name" /></label
      ><label class="stack"
        >质检策略<select class="field" v-model="policy">
          <option value="">请选择策略</option>
          <option v-for="v in checks" :key="v">{{ v }}</option>
        </select></label
      >
      <label><input type="checkbox" v-model="periodic" /> 周期运行</label>
      <label v-if="periodic"
        >每日执行时间（北京时间）<input type="time" class="field" v-model="time"
      /></label>
      <p class="caption">
        本地模拟每次抽检一篇可用文件。页面打开时执行到期计划，离线期间错过的周期合并补跑一次。
      </p>
      <p v-if="error" class="problem" role="alert">{{ error }}</p>
    </div>
    <template #actions
      ><button class="action solid" @click="create">保存计划</button></template
    ></SurfaceLayer
  >
</template>
