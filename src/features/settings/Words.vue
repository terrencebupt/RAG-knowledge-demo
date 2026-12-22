<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { keyOf, type Word } from '../../domain/system'
import { useSettings, listing, uid, clone } from './shared'
import Edit from './Edit.vue'
import Pagination from '../admin/Pagination.vue'
const { data, can, save, ask, begin, end, error } = useSettings()
const { term, size, page, list, visible, search } = listing(
  () => data.value.words,
  (x) => x.name,
)
const ids = ref<string[]>([]),
  form = ref<Word>(),
  batch = ref(false),
  raw = ref(''),
  count = ref(0)
watch(visible, () => (ids.value = []))
const header = '敏感词,指定回复,屏蔽用户输入,联网检索屏蔽'
const sample = '星环样例,请更换演示词,是,否\n星环样例,,否,是\n,,是,是'
function download() {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(
    new Blob(['\ufeff', header + '\n' + sample.split('\n')[0]], { type: 'text/csv' }),
  )
  a.download = '敏感词演示模板.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
async function read(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0]
  if (!f) return
  raw.value = ''
  if (f.size > 50000) {
    error.value = '仅支持 50 KB 内的演示 CSV'
    return
  }
  try {
    raw.value = await f.text()
    error.value = ''
  } catch {
    error.value = '文件读取失败'
  }
}
function edit(x?: Word) {
  begin()
  form.value = x
    ? clone(x)
    : { id: uid(), name: '', input: true, web: false, reply: '', enabled: true }
}
const checks = computed(() => {
  const seen = new Set(data.value.words.map((x) => keyOf(x.name)))
  return raw.value.split(/\r?\n/).flatMap((line, i) => {
    if (!line.trim() || (!i && line.trim() === header)) return []
    const fields = line.split(',').map((v) => v.trim()),
      [name, reply, input, web] = fields
    const issue = !name
      ? '缺少敏感词'
      : seen.has(keyOf(name))
        ? '重复'
        : fields.length !== 4 || ![input, web].every((v) => ['是', '否'].includes(v))
          ? '请按四列填写并用是或否标记'
          : ''
    if (!issue) seen.add(keyOf(name))
    return [
      {
        n: i + 1,
        line,
        issue,
        value: { name, reply, input: input === '是', web: web === '是', enabled: true, id: uid() },
      },
    ]
  })
})
const valid = computed(() => checks.value.filter((x) => !x.issue).map((x) => x.value))
async function send() {
  const values = valid.value,
    failed = checks.value.filter((x) => x.issue)
  if (await save({ op: 'words', values })) {
    count.value += values.length
    raw.value = failed.map((x) => x.line).join('\n')
    if (failed.length) begin()
    else batch.value = false
  }
}
function toggle(keys: string[], enabled: boolean) {
  ask(enabled ? '启用词条' : '停用词条', '对 ' + keys.length + ' 条记录生效，仅影响后续提问。', {
    op: 'words',
    values: data.value.words.filter((x) => keys.includes(x.id)).map((x) => ({ ...x, enabled })),
  })
}
function remove(keys: string[]) {
  ask('删除敏感词', '将删除 ' + keys.length + ' 条记录。', {
    op: 'delete',
    list: 'words',
    ids: [...keys],
  })
}
async function commit() {
  if (form.value && (await save({ op: 'words', values: [form.value] }))) form.value = undefined
}
</script>
<template>
  <div class="fields">
    <input class="field" v-model="term" placeholder="敏感词" @keydown.enter="search()" /><button
      class="action"
      @click="search()"
    >
      查询</button
    ><button class="text-action" @click="search(true)">重置</button
    ><button class="text-action push" @click="download">下载模板</button>
    <template v-if="can('新增')"
      ><button
        class="action"
        @click="
          () => {
            begin()
            raw = sample
            batch = true
            count = 0
          }
        "
      >
        批量导入</button
      ><button class="action solid" @click="edit()">添加敏感词</button></template
    >
  </div>
  <div v-if="ids.length" class="fields hint">
    已选 {{ ids.length }} 条<template v-if="can('修改')"
      ><button class="text-action" @click="toggle(ids, true)">批量启用</button
      ><button class="text-action" @click="toggle(ids, false)">批量停用</button></template
    ><button v-if="can('删除')" class="text-action danger" @click="remove(ids)">批量删除</button>
  </div>
  <div class="ad-grid pane">
    <table>
      <thead>
        <tr>
          <th>
            <input
              type="checkbox"
              aria-label="全选本页"
              :checked="!!visible.length && visible.length === ids.length"
              @change="ids = ids.length === visible.length ? [] : visible.map((x) => x.id)"
            />
          </th>
          <th>敏感词</th>
          <th>指定回复</th>
          <th>屏蔽用户输入</th>
          <th>联网检索屏蔽</th>
          <th>状态</th>
          <th>操作</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="x in visible" :key="x.id">
          <td><input type="checkbox" :aria-label="x.name" v-model="ids" :value="x.id" /></td>
          <td>{{ x.name }}</td>
          <td>{{ x.reply || '默认说明' }}</td>
          <td>{{ x.input ? '是' : '否' }}</td>
          <td>{{ x.web ? '是' : '否' }}</td>
          <td>{{ x.enabled ? '启用' : '停用' }}</td>
          <td>
            <div class="fields">
              <template v-if="can('修改')"
                ><button class="text-action" @click="edit(x)">编辑</button
                ><button class="text-action" @click="toggle([x.id], !x.enabled)">
                  {{ x.enabled ? '停用' : '启用' }}
                </button></template
              ><button v-if="can('删除')" class="text-action danger" @click="remove([x.id])">
                删除
              </button>
            </div>
          </td>
        </tr>
      </tbody>
    </table>
    <div v-if="!list.length" class="ad-empty">暂无敏感词，请使用虚构的演示词条。</div>
  </div>
  <Pagination v-model:size="size" v-model="page" :count="list.length" />
  <Edit
    v-if="form"
    title="敏感词设置"
    @close="
      () => {
        form = undefined
        end()
      }
    "
    @save="commit"
  >
    <label class="stack"
      >敏感词 *<input class="field" v-model="form.name" placeholder="仅使用虚构测试词" /></label
    ><label class="stack">指定回复<textarea class="field" v-model="form.reply" /></label>
    <label><input type="checkbox" v-model="form.input" /> 屏蔽用户输入</label
    ><label><input type="checkbox" v-model="form.web" /> 联网检索屏蔽</label>
  </Edit>
  <Edit
    v-if="batch"
    title="批量导入"
    :width="680"
    :disabled="!valid.length || (!!error && !raw)"
    :accept="count ? '重试有效行' : '确认导入'"
    @close="
      () => {
        batch = false
        end()
      }
    "
    @save="send"
  >
    <p class="hint">仅限本地虚构词条，使用英文逗号分隔，字段内不含逗号。{{ header }}</p>
    <input type="file" accept=".csv" @change="read" /><textarea
      class="field"
      aria-label="导入内容"
      rows="4"
      v-model="raw"
      @input="error = ''"
    />
    <h3>预览 · 可导入 {{ valid.length }} 条 · 已导入 {{ count }} 条</h3>
    <div v-for="x in checks" :key="x.n" :class="{ 'field-error': x.issue }">
      第 {{ x.n }} 行 · {{ x.value.name || '—' }} · {{ x.issue || '有效' }}
    </div>
  </Edit>
</template>
