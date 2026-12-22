<script setup lang="ts">
import FieldValue from './FieldValue.vue'
import { readTableRows } from '../../application/service'
import { ref, computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { Table2, Upload, Share2 } from 'lucide-vue-next'
import type { LibraryView, ItemView } from '../../domain/knowledge'
import { rowError, stale } from '../../domain/advanced'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
import ConfirmBox from '../../ui/ConfirmBox.vue'
import RowImport from './RowImport.vue'
import Pager from './Pager.vue'
import { saveAdvanced, useLibrary } from './library'
const props = defineProps<{ library: LibraryView; item: ItemView }>()
const sheet = computed(() => props.item.table!),
  edit = computed(() => props.item.access >= 4),
  { s } = useLibrary()
const route = useRoute(),
  target = Number(route.query.row) || 0,
  size = ref(10),
  page = ref(Math.max(1, Math.ceil(target / 10)))
const live = ref(!!target),
  rows = computed(() => (live.value ? (sheet.value.live ?? []) : sheet.value.rows))
const offset = computed(() => (page.value - 1) * size.value)
const mode = ref(''),
  index = ref<number>(),
  cells = ref<string[]>([]),
  values = ref<Record<string, string>>({}),
  tags = ref(''),
  revision = ref(0),
  link = location.origin + route.path
onMounted(() => {
  void s.visit(props.library.id, props.item.id)
})
async function exportTable() {
  const snapshot = s.data!
  try {
    const data = await readTableRows(s.data!.context, props.library.id, props.item.id, live.value)
    if (data.rows.length < 2) throw Error('暂无可导出记录')
    const result = await s.archive(snapshot, {
      sheet: { title: data.title, rows: data.rows, criteria: JSON.stringify({ live: live.value }) },
      source: {
        kind: 'document',
        library: props.library.id,
        item: props.item.id,
        level: live.value || !edit.value ? 3 : 4,
      },
      module: '结构表',
      range: props.library.name + ' · ' + (data.rows.length - 1) + ' 条',
    })
    if (result.error) throw Error(result.error)
    await s.download(result.id)
  } catch (e) {
    s.notify((e as Error).message, true)
  }
}
function open(label: string, n?: number) {
  mode.value = label
  index.value = n
  revision.value = props.library.revision
  cells.value = n === undefined ? sheet.value.fields.map(() => '') : [...rows.value[n]]
  values.value = { 来源说明: props.item.metadata ?? '', ...props.item.attributes }
  tags.value = props.item.labels?.join('，') ?? ''
}
const issue = computed(() => rowError(sheet.value.fields, cells.value))
async function save() {
  const id = props.item.id
  if (
    await saveAdvanced(
      props.library,
      mode.value === '发布'
        ? { op: 'release', id }
        : mode.value === '标签与元数据'
          ? { op: 'info', id, values: values.value, labels: tags.value.split(/[,，]/) }
          : {
              op: 'rows',
              id,
              index: index.value,
              rows: [{ key: crypto.randomUUID(), cells: cells.value }],
            },
      revision.value,
    )
  )
    mode.value = ''
}
</script>
<template>
  <div class="inner stack">
    <div class="line">
      <div class="fields">
        <Table2 />
        <h1>{{ item.name }}</h1>
        <span class="tag">{{ sheet.version ? '已发布 v' + sheet.version : '尚未发布' }}</span><span
          v-if="stale(library, item)"
          class="field-error"
          >需重新发布</span
        >
      </div>
      <div class="fields">
        <button class="action" v-if="item.access >= 3" @click="exportTable">导出 Excel</button>
        <button class="action" @click="open('分享')"><Share2 />分享</button>
        <button v-if="edit" class="action" @click="open('标签与元数据')">标签与元数据</button>
        <button
          v-if="edit"
          class="action primary"
          :disabled="item.process !== '草稿' && !stale(library, item)"
          @click="open('发布')"
        >
          发布
        </button>
      </div>
    </div>
    <div class="fields">
      <div class="chips" v-if="edit">
        <button :aria-pressed="!live" @click="live = false">工作稿</button
        ><button :aria-pressed="live" :disabled="!sheet.live" @click="live = true">发布版</button>
      </div>
      <span class="caption" v-if="edit && !live">发布后更新检索结果</span>
      <template v-if="edit && !live"
        ><button class="action push" @click="open('导入数据')"><Upload />导入数据</button
        ><button class="action" @click="open('新增记录')">新增记录</button></template
      >
    </div>
    <div class="matrix">
      <table>
        <thead>
          <tr>
            <th>#</th>
            <th v-for="f in sheet.fields" :key="f.name">
              {{ f.name }} <small class="caption">{{ f.type }}{{ f.required ? ' *' : '' }}</small>
            </th>
            <th v-if="edit && !live">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="(r, i) in rows.slice(offset, offset + size)"
            :key="i"
            :class="{ highlight: live && offset + i + 1 === target }"
          >
            <td>{{ offset + i + 1 }}</td>
            <td v-for="(value, j) in r" :key="j">{{ value }}</td>
            <td v-if="edit && !live">
              <button class="text-action" @click="open('编辑记录', offset + i)">编辑</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <div class="line">
      <select
        class="field"
        style="width: 124px"
        aria-label="每页条数"
        v-model="size"
        @change="page = 1"
      >
        <option v-for="n in [10, 20, 50]" :key="n" :value="n">{{ n }} 条/页</option></select
      ><Pager v-model="page" :size="size" :total="rows.length" />
    </div>
    <RowImport
      v-if="mode === '导入数据'"
      :item="item"
      :library="library"
      parent="0"
      @close="mode = ''"
    />
    <ConfirmBox
      v-else-if="mode === '发布'"
      title="发布结构表"
      accept="确认发布"
      @confirm="save"
      @close="mode = ''"
      >将以当前 {{ sheet.rows.length }} 条记录更新发布版及检索结果。</ConfirmBox
    >
    <SurfaceLayer v-else-if="mode" :title="mode" @close="mode = ''"
      ><div class="kb stack">
        <template v-if="mode === '分享'"
          ><p>仅已获授权的成员可以访问</p>
          <input
            class="field"
            readonly
            :value="link"
            @focus="($event.target as HTMLInputElement).select()"
        /></template>
        <template v-else-if="mode === '标签与元数据'"
          ><label class="label"
            >标签<input v-model="tags" placeholder="用逗号分隔" class="field" /></label
          ><label v-for="field in library.fields" :key="field" class="label"
            >{{ field }}<FieldValue :name="field" v-model="values[field]" /></label
        ></template>
        <template v-else
          ><label class="label" v-for="(f, i) in sheet.fields" :key="f.name"
            >{{ f.name }} {{ f.required ? '*' : ''
            }}<input class="field" :type="f.type === '日期' ? 'date' : 'text'" v-model="cells[i]"
          /></label>
          <p class="field-error">{{ issue }}</p></template
        >
        <p v-if="s.error" class="field-error">{{ s.notice }}</p>
        <div class="fields" v-if="mode !== '分享'">
          <button class="action push" @click="mode = ''">取消</button
          ><button
            class="action primary"
            :disabled="s.busy || (mode !== '标签与元数据' && !!issue)"
            @click="save"
          >
            保存
          </button>
        </div>
      </div></SurfaceLayer
    >
  </div>
</template>
