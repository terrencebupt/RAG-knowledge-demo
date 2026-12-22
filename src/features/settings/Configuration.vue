<script setup lang="ts">
import { ref, watch, computed } from 'vue'
import { useSettings, clone } from './shared'
import { defaultPolicy, channels, outcome, type Watermark } from '../../domain/management'
import { roles, type Role } from '../../domain/model'
import ConfirmBox from '../../ui/ConfirmBox.vue'
const { office, can, section, begin, end, manage, dirty, request, s } = useSettings()
const policy = ref(clone(office.value.policy ?? defaultPolicy())),
  water = ref<Watermark>(clone(office.value.watermark ?? { mode: '无水印', text: '' })),
  lost = ref(false)
const channel = ref(channels[0]),
  pending = ref(''),
  status = ref<'已配置' | '连接不可用'>('已配置')
const saved = computed(() => office.value.channels[channel.value] ?? '未配置')
const who = ref<Role>('guest'),
  preview = computed(() =>
    water.value.mode === '用户信息'
      ? roles[s.role] + ' · DEMO-0' + (Object.keys(roles).indexOf(s.role) + 1)
      : water.value.mode === '自定义文字'
        ? water.value.text
        : '',
  )
watch(
  [policy, water, status],
  () => {
    if (!dirty.value) begin()
  },
  { deep: true, flush: 'sync' },
)
function reset() {
  policy.value = clone(office.value.policy ?? defaultPolicy())
  water.value = clone(office.value.watermark ?? { mode: '无水印', text: '' })
  status.value = '已配置'
  lost.value = false
  end()
}
watch(office, () => {
  if (!dirty.value) reset()
})
function change(v: string) {
  if (channel.value === v) return
  if (dirty.value) {
    pending.value = v
    return
  }
  channel.value = v
  reset()
}
async function submit() {
  const ok = await manage(
    section === 'device-config'
      ? { page: section, value: policy.value, lost: lost.value }
      : section === 'watermark'
        ? { page: section, value: water.value }
        : { page: 'account', channel: channel.value, status: status.value },
  )
  if (ok) reset()
}
</script>
<template>
  <div class="tabs" v-if="section === 'account'">
    <button v-for="v in channels" :key="v" :class="{ on: channel === v }" @click="change(v)">
      {{ v }}
    </button>
  </div>
  <fieldset class="columns" :disabled="!can('修改')">
    <template v-if="section === 'device-config'">
      <section class="form-panel stack">
        <h2>登录安全策略</h2>
        <label><input type="checkbox" v-model="policy.lock" /> 登录失败锁定</label
        ><label><input type="checkbox" v-model="policy.device" /> 设备管控</label>
        <h3>适用人员与白名单例外</h3>
        <div class="fields" v-for="(name, id) in roles" :key="id">
          <span>{{ name }}</span><label class="push"
            ><input type="checkbox" v-model="policy.restricted" :value="id" /> 受限</label
          ><label><input type="checkbox" v-model="policy.exceptions" :value="id" /> 例外</label>
        </div>
      </section>
      <section class="form-panel stack">
        <h2>模拟进入</h2>
        <select aria-label="演示用户" class="field" v-model="who">
          <option v-for="(name, id) in roles" :key="id" :value="id">{{ name }}</option>
        </select>
        <strong>{{ outcome(policy, who) }}</strong>
        <p class="hint">
          预计限制
          {{
            (Object.keys(roles) as Role[]).filter((r) => outcome(policy, r).startsWith('受限'))
              .length
          }}
          人。保存后仅改变演示提示，不影响实际登录和资料权限。
        </p>
        <button class="action" @click="policy = defaultPolicy()">恢复默认</button
        ><label><input type="checkbox" v-model="lost" /> 模拟响应不明并核对结果</label>
      </section>
    </template>
    <template v-else-if="section === 'watermark'"
      ><section class="form-panel stack">
        <h2>阅读水印</h2>
        <label v-for="v in ['无水印', '用户信息', '自定义文字']" :key="v"
          ><input type="radio" v-model="water.mode" :value="v" /> {{ v }}</label
        ><textarea
          v-if="water.mode === '自定义文字'"
          rows="4"
          class="field"
          aria-label="水印文字"
          v-model="water.text"
          maxlength="160"
        />
        <p class="caption">只在文档预览时显示，不修改原件和下载文件。</p>
      </section>
      <section class="form-panel stack">
        <h2>示例文档预览</h2>
        <div class="water-demo">
          差旅制度 · 归档要求
          <p>请整理行程单及票据，在返程后提交。</p>
          <span>{{ preview }}</span>
        </div>
      </section></template
    >
    <template v-else
      ><section class="form-panel stack">
        <div class="fields">
          <h2>{{ channel }} · 模拟接入</h2>
          <span class="status push">{{ saved }}</span>
        </div>
        <p>演示地址 · example.invalid / {{ channel }}</p>
        <label class="stack"
          >虚构平台配置<select class="field" v-model="status">
            <option>已配置</option>
            <option>连接不可用</option>
          </select></label
        ><button
          class="action danger"
          :disabled="saved !== '已配置' || dirty"
          @click="
            request('确认解绑', `仅解除 ${channel} 的本地关联，保留现有人员。`, {
              page: 'account',
              channel,
              status: '已解绑',
            })
          "
        >
          解绑
        </button>
      </section>
      <section class="form-panel stack">
        <h2>接入说明</h2>
        <p class="hint">
          {{ channel }} 仅供演示配置与解绑，不跳转、不连接外部系统。请勿提供真实凭据。
        </p>
      </section></template
    >
  </fieldset>
  <div v-if="can('修改')" class="fields">
    <button class="action push" @click="reset">取消</button
    ><button class="action solid" :disabled="s.busy" @click="submit">保存配置</button>
  </div>
  <ConfirmBox
    v-if="pending"
    title="放弃当前平台的修改？"
    accept="放弃更改"
    @close="pending = ''"
    @confirm="
      () => {
        channel = pending
        pending = ''
        reset()
      }
    "
    >未保存的配置不会带到 {{ pending }}。</ConfirmBox
  >
</template>
<style scoped>
.water-demo {
  height: 220px;
  background: #f5f8fe;
  position: relative;
  padding: 24px;
  overflow: hidden;
  line-height: 2;
}
.water-demo span {
  position: absolute;
  inset: 30% 12%;
  transform: rotate(-20deg);
  opacity: 0.28;
  overflow-wrap: anywhere;
  pointer-events: none;
}
</style>
