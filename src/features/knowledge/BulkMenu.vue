<script setup lang="ts">
import FieldValue from './FieldValue.vue'
import { submitBatch } from '../../application/batchDownloads'
import type { Batch } from '../../domain/personal'
import { ref, computed } from 'vue'
import { Layers, ChevronDown } from 'lucide-vue-next'
import { ancestors, type LibraryView, type ItemView } from '../../domain/knowledge'
import { published } from '../../domain/documents'
import { validDate } from '../../domain/advanced'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
import MoreMenu from './MoreMenu.vue'
import { saveAdvanced, change, documentAction, useLibrary } from './library'
const props = defineProps<{ library: LibraryView; items: ItemView[] }>(),
  emit = defineEmits<{ clear: [] }>()
const { s } = useLibrary()
const actions = [
  '下载原文件',
  '下载解析后 MD',
  '导出 QA 对',
  '重新处理',
  '归档/恢复',
  '设置元数据',
  '删除',
]
type Result = { id: string; name: string; status: string; reason: string }
const selection = ref<ItemView[]>([]),
  action = ref(-1),
  restore = ref(false),
  fault = ref(false),
  busy = ref(false)
const results = ref<Result[]>([]),
  fields = ref<string[]>([]),
  clear = ref<string[]>([]),
  values = ref<Record<string, string>>({}),
  revision = ref(0)
let ticket = ''
function open(n: number) {
  ticket = ''
  selection.value = [...props.items]
  action.value = n
  results.value = []
  fields.value = []
  clear.value = []
  values.value = {}
  restore.value = fault.value = false
  revision.value = props.library.revision
}
function close() {
  if (busy.value) return
  if (results.value.length) emit('clear')
  action.value = -1
}
function check(i: ItemView) {
  const n = action.value
  if (i.access < (n < 3 ? 3 : n === 4 || n === 6 ? 5 : 4)) return '权限不足'
  if (n === 4 && restore.value) return i.state === '已归档' ? '' : '已在使用'
  if (i.state !== '使用中') return '已归档'
  if (n === 4 || n === 6) {
    if (props.library.task || [i, ...children(i)].some((c) => c.versions?.at(-1)?.due))
      return '任务运行中'
    return ''
  }
  if (i.kind === 'folder') return '文件夹'
  if (n === 5) return ''
  if (n === 2 ? i.kind !== 'qa' : i.kind !== 'file') return '类型不适用'
  const v = published(i)
  if (!v) return '无发布版本'
  if (n === 3 && i.versions?.length && !i.versions.at(-1)?.publishedAt) return '当前任务未发布'
  return n === 1 && !v.count ? '无解析结果' : ''
}
function children(i: ItemView) {
  return i.kind === 'folder'
    ? props.library.items.filter((v) =>
        ancestors(props.library, v.parent)?.some((p) => p.id === i.id),
      )
    : []
}
const planned = computed(() =>
  selection.value.map((i) => ({
    id: i.id,
    name: i.name,
    status: check(i) ? '跳过' : '待执行',
    reason: check(i),
  })),
)
const eligible = computed(() => planned.value.filter((r) => r.status === '待执行'))
const affected = computed(() =>
  selection.value.filter((i) => !check(i)).reduce((n, i) => n + children(i).length, 0),
)
const valid = computed(
  () =>
    action.value !== 5 ||
    (fields.value.length &&
      fields.value.every(
        (f) =>
          clear.value.includes(f) ||
          (values.value[f]?.trim() &&
            values.value[f].length <= 200 &&
            (f !== '生效日期' || validDate(values.value[f]))),
      )),
)
async function downloadBatch() {
  const previous = ticket
  const saved = s.data?.account?.files.find((f) => f.id === previous)?.batch
  if (previous && !saved) throw Error('原批次不可用，请重新申请')
  const batch: Batch = saved ?? {
    library: props.library.id,
    operation: action.value,
    parts: planned.value.map((row, n) => ({
      ...row,
      version: published(selection.value[n])?.n,
      status: row.status === '跳过' ? '跳过' : '失败',
      retries: 0,
    })),
  }
  const result = await submitBatch(
    s,
    batch,
    actions[action.value],
    previous,
    !previous && fault.value,
  )
  ticket = result.id
  const latest = s.data?.account?.files.find((f) => f.id === ticket)?.batch
  if (!latest) throw Error('请在下载中心查看批次')
  results.value = latest.parts
  for (const id of result.generated) await s.download(ticket, id)
}
async function run() {
  if (busy.value) return
  busy.value = true
  if (action.value < 3) {
    try {
      await downloadBatch()
    } catch (e) {
      s.notify((e as Error).message, true)
    } finally {
      busy.value = false
    }
    return
  }
  const retry = results.value.length > 0
  if (!retry) results.value = planned.value
  try {
    for (const row of results.value) {
      if (row.status !== (retry ? '失败' : '待执行')) continue
      try {
        const i = props.library.items.find((i) => i.id === row.id)
        if (!i || check(i)) throw Error('对象或状态已变化')
        const lib = props.library
        const ok =
          action.value === 3
            ? await documentAction(lib, { op: 'reprocess', item: i.id }, revision.value)
            : action.value === 5
              ? await saveAdvanced(
                  lib,
                  {
                    op: 'info',
                    id: i.id,
                    values: Object.fromEntries(
                      fields.value.map((f) => [f, clear.value.includes(f) ? '' : values.value[f]]),
                    ),
                  },
                  revision.value,
                )
              : await change(
                  lib,
                  {
                    op: action.value === 6 ? 'delete' : restore.value ? 'restore' : 'archive',
                    item: i.id,
                  },
                  revision.value,
                )
        if (!ok) throw Error(s.notice)
        revision.value = props.library.revision
        row.status = '成功'
        row.reason = action.value === 3 ? '已提交处理' : ''
      } catch (e) {
        row.status = '失败'
        row.reason = (e as Error).message
      }
    }
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <MoreMenu label="批量操作" text
    ><template #trigger><Layers />批量操作<ChevronDown /></template
    ><button v-for="(label, n) in actions" :key="label" :disabled="!items.length" @click="open(n)">
      {{ label }}
    </button></MoreMenu
  >
  <SurfaceLayer v-if="action >= 0" :title="actions[action]" :width="660" @close="close">
    <div class="kb stack">
      <template v-if="!results.length">
        <div v-if="action === 4" class="chips">
          <button :aria-pressed="!restore" @click="restore = false">归档</button
          ><button :aria-pressed="restore" @click="restore = true">恢复</button>
        </div>
        <div class="subtle">
          已选 {{ selection.length }} 项　可处理 {{ eligible.length }} 项　跳过
          {{ selection.length - eligible.length }} 项
        </div>
        <p v-if="!eligible.length" class="caption">无适用对象</p>
        <label v-else-if="action < 3"
          ><input type="checkbox" v-model="fault" /> 模拟一项下载失败</label
        >
        <p v-else-if="action === 3">
          将从原件创建新处理版本，人工修订保留在历史版本中。取消不影响现有结果。
        </p>
        <p v-else-if="action === 4 || action === 6">
          影响下级 {{ affected }} 项，保留下级原有状态。{{
            action === 6 ? '移入回收区后仍占容量，可从回收区恢复。' : ''
          }}
        </p>
        <template v-else-if="action === 5"
          ><p>仅更改勾选字段。请填写有效值或明确清空。</p>
          <div
            class="fields"
            v-for="f in library.fields?.filter((k) =>
              s.data!.catalog.fields.some((x) => x.name === k && x.enabled),
            )"
            :key="f"
          >
            <label><input type="checkbox" v-model="fields" :value="f" /> {{ f }}</label
            ><FieldValue
              :name="f"
              style="width: 260px"
              :aria-label="f + '值'"
              maxlength="200"
              :disabled="!fields.includes(f) || clear.includes(f)"
              v-model="values[f]"
            /><label
              ><input type="checkbox" :value="f" :disabled="!fields.includes(f)" v-model="clear" />
              清空</label
            >
          </div></template
        ></template
      >
      <div class="fields" v-else>
        <span class="tag" v-for="v in ['成功', '失败', '跳过']" :key="v"
          >{{ v }} {{ results.filter((r) => r.status === v).length }}</span
        >
      </div>
      <div class="matrix">
        <table>
          <thead>
            <tr>
              <th>名称</th>
              <th>状态</th>
              <th>说明</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in results.length ? results : planned" :key="r.id">
              <td>{{ r.name }}</td>
              <td>{{ r.status }}</td>
              <td>{{ r.reason || '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
    <template #actions
      ><button class="action" :disabled="busy" @click="close">
        {{ results.length ? '完成' : '取消' }}</button
      ><button
        class="action solid"
        v-if="!results.length"
        :disabled="!eligible.length || !valid || busy"
        @click="run"
      >
        确认执行</button
      ><button
        v-else-if="results.some((r) => r.status === '失败')"
        class="action solid"
        :disabled="busy"
        @click="run"
      >
        仅重试失败项
      </button></template
    >
  </SurfaceLayer>
</template>
