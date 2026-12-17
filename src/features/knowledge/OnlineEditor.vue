<script setup lang="ts">
import { computed, ref, onMounted, watch, nextTick } from 'vue'
import { useRouter } from 'vue-router'
import { Undo2, Redo2, Heading, List, Plus } from 'lucide-vue-next'
import { readDraft } from '../../application/service'
import type { ItemView, LibraryView } from '../../domain/knowledge'
import type { Online } from '../../domain/advanced'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
import ConfirmBox from '../../ui/ConfirmBox.vue'
import { useDirtyGuard } from '../../ui/useDirtyGuard'
import { saveAdvanced, useLibrary } from './library'
const props = defineProps<{
  library: LibraryView
  item?: ItemView
  parent: string
  initial?: Online
}>()
const emit = defineEmits<{ close: [] }>()
const router = useRouter(),
  { s } = useLibrary(),
  id = props.item?.id ?? crypto.randomUUID()
const draft = ref<Online>(props.initial ?? { title: '', text: '' }),
  ready = ref(!props.item),
  issue = ref(''),
  revision = ref(props.library.revision)
const area = ref<HTMLTextAreaElement>()
const serialized = computed(() => JSON.stringify(draft.value)),
  baseline = ref(serialized.value)
const dirty = computed(() => ready.value && baseline.value !== serialized.value)
const { confirming, decide, requestClose } = useDirtyGuard(dirty, () => emit('close'))
const past = ref<string[]>([]),
  future = ref<string[]>([])
let moving = false
watch(
  serialized,
  (_, old) => {
    if (!ready.value || moving) return
    past.value.push(old)
    if (past.value.length > 60) past.value.shift()
    future.value = []
  },
  { flush: 'sync' },
)
function step(back: boolean) {
  const before = back ? past.value : future.value,
    after = back ? future.value : past.value
  if (!before.length) return
  moving = true
  after.push(serialized.value)
  draft.value = JSON.parse(before.pop()!)
  moving = false
}
function format(prefix: string) {
  const el = area.value!,
    pos = el.selectionStart,
    body = draft.value.text
  const start = body.slice(0, pos).lastIndexOf('\n') + 1
  draft.value.text = body.slice(0, start) + prefix + body.slice(start)
  nextTick(() => {
    el.focus()
    el.setSelectionRange(pos + prefix.length, pos + prefix.length)
  })
}
function resize(action: string) {
  const grid = draft.value.grid!
  draft.value.grid =
    action === '新增行'
      ? [...grid, grid[0].map(() => '')]
      : action === '新增列'
        ? grid.map((r) => [...r, ''])
        : grid.map((r) => r.map(() => ''))
}
const blank = computed(() =>
  draft.value.grid
    ? !draft.value.grid.some((r) => r.some((v) => v.trim()))
    : !draft.value.text.trim(),
)
onMounted(async () => {
  if (!props.item) return
  try {
    const record = await readDraft(s.data!.context, props.library.id, id)
    draft.value = record.value
    revision.value = record.revision
    baseline.value = serialized.value
    ready.value = true
  } catch (e) {
    issue.value = (e as Error).message
  }
})
async function save(submit: boolean) {
  issue.value = ''
  const snapshot = serialized.value
  if (
    !(await saveAdvanced(
      props.library,
      { op: 'draft', parent: props.parent, content: JSON.parse(snapshot), id, submit },
      revision.value,
    ))
  ) {
    issue.value = s.notice
    return
  }
  baseline.value = snapshot
  revision.value = props.library.revision
  if (!props.item) await router.push('/knowledge/' + props.library.id + '/' + id + '/preview')
  else if (submit && props.item.versions?.length) emit('close')
}
</script>
<template>
  <SurfaceLayer :title="draft.grid ? '在线 Excel' : '在线文档'" :width="960" @close="requestClose">
    <div class="kb stack">
      <template v-if="ready">
        <div class="line">
          <input
            class="field"
            style="font-size: 18px; font-weight: 600"
            aria-label="文档标题"
            data-first
            placeholder="请输入标题"
            v-model="draft.title"
            :disabled="s.busy"
          />
        </div>
        <div class="fields">
          <button class="icon-btn" aria-label="撤销" :disabled="!past.length" @click="step(true)">
            <Undo2 /></button
          ><button
            class="icon-btn"
            aria-label="重做"
            :disabled="!future.length"
            @click="step(false)"
          >
            <Redo2 />
          </button>
          <template v-if="draft.grid"
            ><button
              v-for="a in ['新增行', '新增列', '清空']"
              :key="a"
              class="action"
              @click="resize(a)"
            >
              <Plus v-if="a !== '清空'" />{{ a }}</button
            ><small class="caption">仅保存单元格文本</small></template
          >
          <template v-else
            ><button class="action" @click="format('## ')"><Heading />标题</button
            ><button class="action" @click="format('- ')"><List />列表</button
            ><small class="caption">Markdown · 回车分段</small></template
          >
          <span class="caption push">{{
            dirty
              ? '尚未保存'
              : item?.saved
                ? '最近保存 ' + new Date(item.saved).toLocaleString('zh-CN')
                : '新草稿'
          }}</span>
        </div>
        <div class="matrix" v-if="draft.grid">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th v-for="(_, j) in draft.grid[0]" :key="j">{{ j + 1 }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(row, i) in draft.grid" :key="i">
                <td>{{ i + 1 }}</td>
                <td v-for="(_, j) in row" :key="j">
                  <input
                    class="field"
                    :disabled="s.busy"
                    :aria-label="i + 1 + ' 行 ' + (j + 1) + ' 列'"
                    v-model="row[j]"
                  />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <textarea
          v-else
          ref="area"
          class="field"
          style="height: 38vh; line-height: 1.9; padding: 20px"
          placeholder="在这里输入正文…"
          aria-label="正文"
          v-model="draft.text"
          :disabled="s.busy"
        />
        <small v-if="blank" class="caption">空白内容可以保存草稿，补充后才能提交处理。</small>
      </template>
      <p class="field-error" role="alert" v-if="issue">{{ issue }}</p>
    </div>
    <template #actions
      ><button class="action" @click="requestClose">返回</button
      ><button
        class="action"
        :disabled="s.busy || !ready || !draft.title.trim()"
        @click="save(false)"
      >
        保存草稿</button
      ><button
        class="action solid"
        :disabled="s.busy || !ready || !draft.title.trim() || blank"
        @click="save(true)"
      >
        提交处理
      </button></template
    >
    <ConfirmBox
      v-if="confirming"
      title="更改尚未保存"
      accept="放弃更改"
      cancel="继续编辑"
      @confirm="decide(true)"
      @close="decide(false)"
      >离开后只保留上次保存的内容。</ConfirmBox
    ></SurfaceLayer
  >
</template>
<style scoped>
.matrix td {
  padding: 2px 4px;
}
.matrix .field {
  border-color: transparent;
}
</style>
