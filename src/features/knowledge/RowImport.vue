<script setup lang="ts">
import { computed, ref } from 'vue'
import type { ItemView, LibraryView } from '../../domain/knowledge'
import { qaFields, rowError } from '../../domain/advanced'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
import { saveAdvanced, useLibrary } from './library'
const props = defineProps<{ library: LibraryView; item?: ItemView; parent: string }>()
const emit = defineEmits<{ close: [] }>()
const { s } = useLibrary(),
  fields = props.item?.table?.fields ?? qaFields,
  qa = !props.item
const batch = crypto.randomUUID(),
  stage = ref(0),
  revision = ref(props.library.revision)
const columns = qa
  ? ['问题', '别名', '回复']
  : fields.map((f, i) => '列 ' + (i + 1) + ' · ' + f.name)
const cells = ref(
  qa
    ? [
        ['报销截止时间？', '何时提交报销？', '每月最后一个工作日'],
        ['谁负责复核？', '', '财务负责人'],
        ['如何补交票据？', '', ''],
      ]
    : [0, 1, 2].map((i) =>
        fields.map((f) =>
          f.type === '日期'
            ? '2026-12-16'
            : f.type === '数字'
              ? i === 2
                ? '待核对'
                : String(4210 + i)
              : 'DR-' + (43 + i),
        ),
      ),
)
const mapping = ref(columns.map((_, i) => i)),
  done = ref<number[]>([])
const missing = computed(() => fields.some((f, i) => f.required && mapping.value[i] === -1))
const rows = computed(() =>
  cells.value.map((values, i) => {
    const row = mapping.value.map((n) => values[n]?.trim() ?? '')
    const key = fields.findIndex((f) => f.name === '编号')
    const conflict =
      key >= 0 &&
      row[key] &&
      (props.item?.table?.rows.some((r) => r[key].trim() === row[key]) ||
        cells.value.slice(0, i).some((v) => v[mapping.value[key]]?.trim() === row[key]))
    const duplicate =
      qa &&
      (props.library.items.some(
        (v) => v.parent === props.parent && v.state !== '已删除' && v.name === row[0],
      ) ||
        cells.value.slice(0, i).some((v) => v[mapping.value[0]]?.trim() === row[0]))
    return {
      cells: row,
      key: batch + '-' + i,
      i,
      error: rowError(fields, row, qa) || (duplicate ? '问题已存在' : conflict ? '编号已存在' : ''),
    }
  }),
)
const valid = computed(() => rows.value.filter((r) => !done.value.includes(r.i) && !r.error))
async function submit() {
  const list = valid.value
  if (!list.length || missing.value) return
  if (
    await saveAdvanced(
      props.library,
      props.item
        ? { op: 'rows', id: props.item.id, rows: list }
        : { op: 'qaBatch', parent: props.parent, rows: list },
      revision.value,
    )
  ) {
    done.value.push(...list.map((r) => r.i))
    revision.value = props.library.revision
  }
}
</script>
<template>
  <SurfaceLayer :title="qa ? '批量导入 QA 对' : '导入数据'" :width="890" @close="emit('close')">
    <div class="kb stack">
      <div class="chips">
        <span
          v-for="(label, i) in ['选择样例', '映射字段', '预览与修复']"
          :key="label"
          :class="i === stage ? 'tag' : 'caption'"
          >{{ i + 1 }}　{{ label }}</span
        >
      </div>
      <div v-if="!stage" class="subtle line">
        <span>{{ qa ? '问答清单' : '经营记录' }} · 本地样例，共 3 行</span
        ><button class="action" @click="stage = 1">选择本地样例</button>
      </div>
      <template v-else-if="stage === 1"
        ><label class="line" v-for="(f, i) in fields" :key="f.name"
          >{{ f.name }}{{ f.required ? ' *' : '' }}
          <select class="field" style="width: 50%" v-model="mapping[i]">
            <option :value="-1">不导入</option>
            <option v-for="(c, n) in columns" :value="n" :key="n">{{ c }}</option>
          </select></label
        >
        <p v-if="missing" class="field-error">缺少必填字段映射</p>
        <button class="action primary push" :disabled="missing" @click="stage = 2">
          预览数据
        </button></template
      >
      <template v-else
        ><div class="matrix">
          <table>
            <thead>
              <tr>
                <th>行号</th>
                <th v-for="c in columns" :key="c">{{ c }}</th>
                <th>检查结果</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in rows" :key="r.key">
                <td>{{ r.i + 1 }}</td>
                <td v-for="(c, n) in columns" :key="n">
                  <input
                    class="field"
                    style="min-width: 140px"
                    :disabled="done.includes(r.i)"
                    :aria-label="r.i + 1 + ' 行 ' + c"
                    v-model="cells[r.i][n]"
                  />
                </td>
                <td :class="!done.includes(r.i) && r.error ? 'field-error' : ''">
                  {{ done.includes(r.i) ? '已导入' : r.error || '有效' }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <small class="caption"
          >{{ qa ? '相似问题用分号分隔。' : '写入工作稿，发布后才参与检索。' }}已导入
          {{ done.length }} 行，可导入 {{ valid.length }} 行</small
        >
        <div class="fields">
          <button v-if="!done.length" class="action" @click="stage = 1">返回映射</button
          ><button class="action push" @click="emit('close')">完成</button
          ><button
            v-if="done.length !== rows.length"
            class="action primary"
            :disabled="!valid.length || s.busy"
            @click="submit"
          >
            {{ done.length ? '重试有效行' : '确认导入有效行' }}
          </button>
        </div></template
      >
      <p v-if="s.error" class="field-error">{{ s.notice }}</p>
    </div></SurfaceLayer
  >
</template>
