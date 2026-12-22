<script setup lang="ts">
import { computed, ref } from 'vue'
import { useSettings } from './shared'
import Pagination from '../admin/Pagination.vue'
import Edit from './Edit.vue'
import { beijing } from '../../domain/documents'
const { section, s, office, can, begin, end, error } = useSettings()
const devices = section === 'device-analysis'
const defaults = () => ({ term: '', group: '', type: '', start: '', end: '' })
const draft = ref(defaults()),
  query = ref(defaults()),
  page = ref(1),
  size = ref(10),
  exporting = ref(false),
  file = ref('')
const source = computed(() =>
  devices
    ? office.value.devices.map((x) => ({
        name: x.name,
        group: x.device,
        type: x.end === '—' ? '在线' : '已离线',
        at: x.start,
        values: [
          x.name,
          x.device,
          x.start,
          x.end,
          x.place,
          x.address,
          x.end === '—' ? '在线' : '已离线',
        ],
      }))
    : s.data!.logs.map((x) => ({
        name: x.name,
        group: x.module,
        type: x.kind,
        at: beijing(x.time),
        values: [
          x.name,
          x.module,
          x.kind,
          x.detail,
          '192.0.2.***',
          beijing(x.time).replace('T', ' '),
          x.result,
        ],
      })),
)
const headers = devices
  ? ['用户', '设备', '登录时间', '登出时间', '位置', '地址', '状态']
  : ['用户名', '模块', '操作类型', '操作明细', '脱敏地址', '操作时间', '结果']
const rows = computed(() => {
  const q = query.value
  return source.value.filter(
    (v) =>
      (!q.group || q.group === v.group) &&
      (!q.type || q.type === v.type) &&
      v.at.slice(0, 10) >= q.start &&
      (!q.end || v.at.slice(0, 10) <= q.end) &&
      v.values.join(' ').toLowerCase().includes(q.term.trim().toLowerCase()),
  )
})
function submit(reset = false) {
  if (reset) draft.value = defaults()
  if (draft.value.end && draft.value.start > draft.value.end) {
    error.value = '开始日期不能晚于结束日期'
    return
  }
  error.value = ''
  query.value = { ...draft.value }
  page.value = 1
  file.value = ''
}
const groups = computed(() => [...new Set(source.value.map((v) => v.group))])
const kinds = computed(() => [...new Set(source.value.map((v) => v.type))])
const pending = ref<string[][]>([]),
  busy = ref(false)
async function generate() {
  if (busy.value) return
  busy.value = true
  try {
    const result = await s.archive(s.data!, {
      source: { kind: 'devices' },
      module: '设备登录分析',
      range: pending.value.length + ' 条会话',
      sheet: {
        title: '设备登录分析',
        criteria: JSON.stringify(query.value),
        rows: [headers, ...pending.value],
      },
    })
    if (result.error) throw Error(result.error)
    file.value = result.id
    exporting.value = false
    end()
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <form class="fields" @submit.prevent="submit()">
    <input
      class="field"
      v-model="draft.term"
      :placeholder="devices ? '用户名或设备' : '用户名或操作明细'"
    />
    <select class="field" v-model="draft.group" :aria-label="devices ? '设备' : '模块'">
      <option value="">{{ devices ? '全部设备' : '全部模块' }}</option>
      <option v-for="v in groups" :key="v">{{ v }}</option>
    </select>
    <select class="field" v-model="draft.type" :aria-label="devices ? '状态' : '操作类型'">
      <option value="">{{ devices ? '全部状态' : '全部类型' }}</option>
      <option v-for="v in kinds" :key="v">{{ v }}</option>
    </select>
    <template v-if="devices"
      ><input class="field" aria-label="登录开始日期" type="date" v-model="draft.start" />至<input
        class="field"
        aria-label="登录结束日期"
        type="date"
        v-model="draft.end"
    /></template>
    <button class="action solid">查询</button
    ><button type="button" class="action" @click="submit(true)">重置</button
    ><button type="button" class="text-action" @click="s.refresh()">刷新</button>
    <button
      type="button"
      v-if="devices && can('导出')"
      class="action push"
      :disabled="!rows.length"
      @click="
        () => {
          begin()
          pending = rows.map((x) => x.values)
          exporting = true
        }
      "
    >
      导出
    </button>
    <button
      type="button"
      v-if="file"
      class="text-action"
      @click="s.download(file).catch(() => s.notify('领取资格已失效', true))"
    >
      领取文件
    </button>
  </form>
  <p class="caption">
    {{
      devices
        ? '按登录时间查询虚构会话，同一设备可有多次记录。'
        : '只读审计 · 按操作时间倒序，仅展示操作标识和变更字段。'
    }}
  </p>
  <div class="ad-grid pane">
    <table>
      <thead>
        <tr>
          <th v-for="h in headers" :key="h">{{ h }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(row, i) in rows.slice((page - 1) * size, page * size)" :key="i">
          <td v-for="(v, j) in row.values" :key="j" :class="{ 'wrap-cell': !devices && j === 3 }">
            {{ v }}
          </td>
        </tr>
      </tbody>
    </table>
    <div class="ad-empty" v-if="!rows.length">暂无匹配记录</div>
  </div>
  <Pagination v-model="page" v-model:size="size" :count="rows.length" />
  <Edit
    v-if="exporting"
    title="导出设备登录记录"
    accept="确认生成"
    :disabled="busy"
    @save="generate"
    @close="
      () => {
        exporting = false
        end()
      }
    "
    >按已提交条件导出 {{ pending.length }} 条虚构会话，地址已脱敏。文件可在下载中心领取。</Edit
  >
</template>
