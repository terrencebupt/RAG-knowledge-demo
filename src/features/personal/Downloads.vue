<script setup lang="ts">
import { ref, computed } from 'vue'
import { Search, Download } from 'lucide-vue-next'
import { submitBatch } from '../../application/batchDownloads'
import { beijing } from '../../domain/documents'
import { profile } from '../../app/navigation'
import type { Sample } from '../../domain/personal'
import StatePanel from '../../ui/StatePanel.vue'
import ConfirmBox from '../../ui/ConfirmBox.vue'
import { usePersonal } from './usePersonal'
const { account, s, t, time, act } = usePersonal()
const initial = () => ({ title: '', state: '', from: '', to: '' })
const draft = ref(initial()),
  q = ref(initial()),
  error = ref(''),
  fail = ref(false),
  pending = ref<{ scope: Sample; previous?: string }>()
const list = computed(() =>
  account.value.files.filter((f) => {
    const day = beijing(f.created).slice(0, 10)
    return (
      (!q.value.state || q.value.state === f.state) &&
      f.name.toLowerCase().includes(q.value.title.trim().toLowerCase()) &&
      (!q.value.from || day >= q.value.from) &&
      (!q.value.to || day <= q.value.to)
    )
  }),
)
function query(reset = false) {
  if (reset) draft.value = initial()
  if (draft.value.to && draft.value.from > draft.value.to) {
    error.value = t('结束时间不能早于开始时间', 'Check date range')
    return
  }
  q.value = { ...draft.value }
  error.value = ''
}
async function request() {
  if (!pending.value || s.busy) return
  const ok = await act({ op: 'request', ...pending.value, fail: fail.value })
  fail.value = false
  pending.value = undefined
  if (ok) query(true)
  else error.value = s.notice
}
const retrying = ref(false)
async function retry(id: string) {
  if (retrying.value) return
  retrying.value = true
  error.value = ''
  try {
    const f = account.value.files.find((x) => x.id === id)
    if (!f) throw Error('任务不可用')
    if (f.batch) await submitBatch(s, f.batch, f.module, f.id)
    else {
      const result = await s.archive(s.data!, { previous: id })
      if (result.error) throw Error(result.error)
    }
    query(true)
    s.notify(t('重试结束，请查看任务结果', 'Retry finished. Check the result.'))
  } catch (e) {
    error.value = (e as Error).message
    await s.refresh()
  } finally {
    retrying.value = false
  }
}
async function take(id: string, partId?: string) {
  error.value = ''
  try {
    await s.download(id, partId)
  } catch (e) {
    error.value = (e as Error).message
    await s.refresh()
  }
}
</script>
<template>
  <div class="pc stack">
    <form class="fields" @submit.prevent="query()">
      <input
        class="field grow"
        v-model="draft.title"
        type="search"
        :placeholder="t('搜索标题', 'Search title')"
      />
      <select class="field" :aria-label="t('状态')" v-model="draft.state">
        <option value="">{{ t('全部状态', 'All statuses') }}</option>
        <option
          v-for="x in ['排队', '生成中', '已完成', '生成失败', '已过期', '已作废']"
          :key="x"
          :value="x"
        >
          {{ t(x) }}
        </option>
      </select>
      <input class="field" :aria-label="t('开始日期')" type="date" v-model="draft.from" /> –
      <input class="field" :aria-label="t('结束日期')" type="date" v-model="draft.to" />
      <button class="action solid"><Search />{{ t('查询') }}</button
      ><button type="button" class="action" @click="query(true)">{{ t('重置') }}</button>
    </form>
    <p class="field-error" v-if="error" role="alert">{{ error }}</p>
    <div class="paper">
      <table>
        <thead>
          <tr>
            <th
              v-for="x in [
                '用户名',
                '标题',
                '导出模块',
                '状态',
                '进度',
                '结果',
                '过期时间',
                '操作',
              ]"
              :key="x"
            >
              {{ t(x) }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="f in list" :key="f.id">
            <td>{{ s.data?.displayName ?? profile[s.role].name }}</td>
            <td>
              <b>{{ f.name }}</b><small>{{ time(f.created) }} · {{ f.id.slice(0, 8) }}</small
              ><small v-if="f.previous">↳ {{ f.previous.slice(0, 8) }}</small>
            </td>
            <td>
              {{ f.module }}<small>{{ f.range }}</small>
              <details v-if="f.batch">
                <summary>{{ t('文件明细与领取', 'Files and downloads') }}</summary>
                <div v-for="part in f.batch.parts" :key="part.id" class="fields">
                  <span
                    >{{ part.name }} {{ part.version ? 'v' + part.version : '' }} ·
                    {{ t(part.status) }}</span
                  >
                  <small v-if="part.reason">{{ part.reason }}</small>
                  <small v-if="part.retries"
                    >{{ t('重试') }} × {{ part.retries }} · {{ t('上次失败', 'Previous failure') }}
                    {{ part.lastFailure }}</small
                  >
                  <button
                    class="text-action"
                    v-if="part.status === '成功' && ['已完成', '生成失败'].includes(f.state)"
                    @click="take(f.id, part.id)"
                  >
                    {{ t('领取') }}
                  </button>
                </div>
              </details>
            </td>
            <td>
              <span :class="f.state === '已完成' ? 'chip' : 'tag-small'">{{ t(f.state) }}</span>
            </td>
            <td>
              {{
                f.batch
                  ? f.batch.parts.filter((p) => p.status === '成功').length +
                    '/' +
                    f.batch.parts.filter((p) => p.status !== '跳过').length
                  : ['排队', '生成失败'].includes(f.state)
                    ? '0/1'
                    : f.state === '生成中'
                      ? '…'
                      : '1/1'
              }}
            </td>
            <td>
              {{
                f.batch && f.state !== '已作废'
                  ? t('按文件领取', 'Individual files')
                  : f.state === '生成失败'
                    ? f.retried && !f.sample
                      ? t('已重试，保留原记录', 'Retried')
                      : f.failure || t('生成中断，可重试', 'Generation interrupted')
                    : f.state === '已作废'
                      ? t('权限变化', 'Access changed')
                      : f.state === '已完成'
                        ? f.name.split('.').at(-1)?.toUpperCase()
                        : '—'
              }}
            </td>
            <td>{{ time(f.expires) }}</td>
            <td>
              <button
                v-if="f.retryable || (f.batch && f.state === '生成失败')"
                class="text-action"
                :disabled="retrying"
                @click="retry(f.id)"
              >
                {{ f.batch ? t('仅重试失败项', 'Retry failed files') : t('重试') }}
              </button>
              <button
                v-else-if="f.state === '已完成' && !f.batch"
                class="text-action"
                @click="take(f.id)"
              >
                <Download :size="14" />{{ t('领取') }}
              </button>
              <button
                v-else-if="f.sample && ['生成失败', '已过期', '已作废'].includes(f.state)"
                class="text-action"
                @click="pending = { scope: f.sample, previous: f.id }"
              >
                {{ t(f.state === '生成失败' ? '重试' : '重新申请') }}</button><span
                v-else
                class="caption"
                >{{
                  !f.sample && f.state === '已过期'
                    ? t('请从来源页重新导出', 'Export again at source')
                    : '—'
                }}</span
              >
            </td>
          </tr>
        </tbody>
      </table>
      <StatePanel
        v-if="!list.length"
        :text="
          account.files.length
            ? t('没有匹配结果', 'No matching results')
            : t('暂无下载任务', 'No downloads')
        "
      />
    </div>
    <p class="hint">
      {{
        t(
          '只显示本人任务。业务导出保留 24 小时，领取时重新核对权限。',
          'Your exports are retained for 24 hours. Access is checked again when downloading.',
        )
      }}
    </p>
    <details class="tools" v-if="account.scopes.length">
      <summary>
        {{ t('本地附件演示', 'Local attachment demo') }} · {{ time(account.demoTime) }}
      </summary>
      <div class="fields">
        <button
          class="action"
          v-for="scope in account.scopes"
          :key="scope"
          @click="pending = { scope }"
        >
          {{ t('申请', 'Request ') }}{{ scope === 'finance' ? '财务指南' : '办公支持' }}</button
        ><label
          ><input type="checkbox" v-model="fail" />{{
            t('模拟生成失败', 'Simulate failure')
          }}</label
        ><button class="action push" @click="act({ op: 'expire' })">
          {{ t('示例时钟 +1 小时', 'Advance demo by 1 hour') }}
        </button>
      </div>
    </details>
    <ConfirmBox
      v-if="pending"
      :title="t('确认生成', 'Generate file')"
      :cancel="t('取消')"
      :accept="t('确认')"
      @close="pending = undefined"
      @confirm="request"
      >{{ pending.scope === 'finance' ? '财务指南' : '办公支持' }} ·
      {{
        t('当前可用范围共 1 项，生成新的本地文件？', 'Generate a new local file for 1 item?')
      }}</ConfirmBox
    >
  </div>
</template>
