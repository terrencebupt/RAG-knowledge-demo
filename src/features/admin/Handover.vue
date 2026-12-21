<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { roles, type Role } from '../../domain/model'
import { conflict, identities } from '../../domain/directory'
import { useDirectory } from './shared'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
import ConfirmBox from '../../ui/ConfirmBox.vue'
const { s, d, submit } = useDirectory()
const emit = defineEmits<{ close: [] }>()
const from = ref<Role>('a'),
  to = ref<Role>('b'),
  keys = ref<string[]>([]),
  fail = ref(''),
  history = ref(false),
  ask = ref(false),
  result = ref('')
const version = ref(d.value.version)
const revisions = ref<Record<string, number>>({})
function review() {
  revisions.value = Object.fromEntries(selected.value.map((x) => [x.key, x.revision]))
  ask.value = true
}
const assets = computed(() => s.data!.assets.filter((a) => a.from === from.value))
const selected = computed(() => assets.value.filter((a) => keys.value.includes(a.key)))
const issue = (key: string) => conflict(d.value, from.value, to.value, key)
const reason = computed(() => keys.value.map(issue).find(Boolean))
const owners = computed(() => identities.filter((r) => s.data?.assets.some((x) => x.from === r)))
watch([from, to], () => {
  keys.value = []
  fail.value = ''
  result.value = ''
})
async function save() {
  ask.value = false
  if (
    await submit(
      {
        kind: 'transfer',
        from: from.value,
        to: to.value,
        keys: keys.value,
        revisions: revisions.value,
        fail: fail.value,
      },
      version.value,
    )
  ) {
    version.value = d.value.version
    keys.value = keys.value.filter((k) => assets.value.some((x) => x.key === k))
    fail.value = ''
  }
  result.value = s.notice
}
</script>
<template>
  <SurfaceLayer title="员工交接" :width="840" @close="emit('close')">
    <div class="ad stack">
      <div class="fields">
        <button class="action" :class="{ solid: !history }" @click="history = false">待交接</button
        ><button class="action" :class="{ solid: history }" @click="history = true">
          交接历史
        </button>
      </div>
      <template v-if="!history">
        <div class="ad-form">
          <label
            >原人员<select aria-label="原人员" class="field" v-model="from">
              <option v-for="id in owners" :key="id" :value="id">{{ roles[id] }}</option>
            </select></label
          ><label
            >接收人<select aria-label="接收人" class="field" v-model="to">
              <option v-for="id in identities" :key="id" :value="id">
                {{ roles[id] }}{{ d.people.find((p) => p.id === id)?.enabled ? '' : '（禁用）' }}
              </option>
            </select></label
          >
        </div>
        <small>仅变更选中资产的所有者。保留创建人和历史，不转移私人消息、设备、下载和角色。</small>
        <div class="ad-grid">
          <table>
            <thead>
              <tr>
                <th>选择</th>
                <th>资产标识</th>
                <th>名称</th>
                <th>接收检查</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="a in assets" :key="a.key">
                <td><input type="checkbox" :aria-label="a.key" v-model="keys" :value="a.key" /></td>
                <td>{{ a.key }}</td>
                <td>{{ a.name }}</td>
                <td :class="issue(a.key) ? 'field-error' : 'ad-on'">
                  {{ issue(a.key) || '可交接' }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="fields">
          <select aria-label="模拟交接失败" v-model="fail" class="field">
            <option value="">正常交接</option>
            <option v-for="a in selected" :value="a.key" :key="a.key">
              模拟 {{ a.name }} 失败
            </option></select
          ><small>已选 {{ selected.length }} 项</small>
        </div>
        <p v-if="reason" class="field-error">{{ reason }}。请先在角色管理中处理。</p>
        <b v-if="result">{{ result }}</b>
      </template>
      <div class="ad-grid" v-else>
        <table>
          <thead>
            <tr>
              <th>时间</th>
              <th>资产</th>
              <th>原人员</th>
              <th>接收人</th>
              <th>结果</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="h in d.history" :key="h.attempt + h.key">
              <td>{{ h.at }}</td>
              <td>{{ h.key }} · {{ h.name }}</td>
              <td>{{ roles[h.from] }}</td>
              <td>{{ roles[h.to] }}</td>
              <td :class="h.error ? 'field-error' : 'ad-on'">{{ h.error || '成功' }}</td>
            </tr>
          </tbody>
        </table>
        <div class="ad-empty" v-if="!d.history.length">暂无交接历史</div>
      </div>
    </div>
    <template #actions
      ><button class="action" @click="emit('close')">关闭</button
      ><button
        class="action solid"
        v-if="!history"
        :disabled="!selected.length || !!reason || s.busy"
        @click="review"
      >
        {{ result && keys.length ? '重试未完成项' : '下一步' }}
      </button></template
    >
  </SurfaceLayer>
  <ConfirmBox v-if="ask" title="确认资产交接" accept="确认交接" @close="ask = false" @confirm="save"
    ><div class="stack">
      {{ roles[from] }} → {{ roles[to] }}
      <p v-for="a in selected" :key="a.key">
        {{ a.key }} · {{ a.name }} · {{ issue(a.key) || '无冲突' }}
      </p>
    </div></ConfirmBox
  >
</template>
