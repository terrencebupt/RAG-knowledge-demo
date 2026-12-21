<script setup lang="ts">
import { ref, computed } from 'vue'
import { type Edit, type Section, preview, records } from '../../domain/directory'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
import { clone, useDirectory, today } from './shared'
const props = defineProps<{ section: Section; title: string }>()
const { d, s, submit } = useDirectory()
const emit = defineEmits<{ close: [] }>()
const tree = props.section === 'institution',
  team = props.section === 'team'
const header = tree
  ? '编号,组织,父级编号,类型'
  : team
    ? '编号,团队,负责人编号,成员编号（用 / 隔开）'
    : '编号,姓名,用户名,工号,角色编号,部门编号'
const example = tree
  ? 'O1,总部,,机构\nO2,产品部,O1,部门\nO3,运营部,O1,部门'
  : team
    ? Array.from(
        { length: Math.max(1, 13 - d.value.teams.length) },
        (_, i) => 'T' + (i + 1) + ',协作团队 ' + (i + 1) + ',a,a/b',
      ).join('\n')
    : 'U1,示例成员,sample01,DEMO-101,guest,\nU2,示例同事,sample02,DEMO-102,guest,'
const raw = ref(example),
  error = ref(''),
  failed = ref(''),
  result = ref(''),
  version = ref(d.value.version)
const lines = computed(() =>
  raw.value
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter((x) => x && x !== header),
)
function parse(line: string): Edit {
  const [id, name = '', a = '', b = '', role = '', org = ''] = line
    .split(/[,，]/)
    .map((x) => x.trim())
  return tree
    ? { kind: 'institution', row: { id, name, parent: a, type: b || '部门' } }
    : team
      ? { kind: 'team', row: { id, name, org: '', lead: a, users: b.split('/').filter(Boolean) } }
      : {
          kind: 'member',
          row: {
            id,
            name,
            login: a,
            code: b,
            org,
            phone: '',
            email: '',
            joined: today(),
            roles: [role],
            enabled: true,
          },
        }
}
const checks = computed(() => preview(d.value, lines.value.map(parse)))
const valid = computed(() => checks.value.filter((x) => !x.issue).map((x) => x.e))
function download() {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['\ufeff', header + '\n' + example], { type: 'text/csv' }))
  a.download = '演示模板.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
async function read(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0]
  if (!f) return
  if (f.size > 50000) {
    error.value = '仅支持 50 KB 以内的演示清单'
    return
  }
  raw.value = await f.text()
  error.value = ''
}
async function send() {
  const rows = clone(valid.value),
    old = lines.value,
    issues = checks.value.map((x) => x.issue)
  if (!(await submit({ kind: 'import', rows, fail: failed.value }, version.value))) {
    error.value = s.notice
    return
  }
  version.value = d.value.version
  const retry = old.filter(
    (line, i) =>
      issues[i] || !records(d.value, props.section).some((x) => x.id === parse(line).row.id),
  )
  result.value =
    '成功 ' +
    (old.length - retry.length) +
    ' 行，失败或跳过 ' +
    retry.length +
    ' 行。' +
    (retry.length ? '下方仅保留未完成行。' : '')
  raw.value = retry.join('\n')
  failed.value = ''
  error.value = ''
}
</script>
<template>
  <SurfaceLayer :title="title + ' · 导入预览'" :width="680" @close="emit('close')">
    <div class="ad stack">
      <p>仅使用本地虚构清单，不连接第三方通讯录。按行检查编号和依赖。</p>
      <div class="fields">
        <button class="action" @click="download">下载模板</button
        ><input type="file" accept=".csv,.txt" @change="read" />
      </div>
      <label
        >{{ header }}<textarea class="field" aria-label="演示清单" v-model="raw" rows="4" />
      </label>
      <div v-if="tree" class="fields">
        <button class="text-action" @click="raw = example.split('\n')[1]">缺父级样例</button
        ><button class="text-action" @click="raw = example">载入两级组织</button>
      </div>
      <div v-if="result" class="ad-on">{{ result }}</div>
      <div v-if="error" role="alert" class="field-error">{{ error }}</div>
      <template v-if="checks.length">
        <div class="ad-grid">
          <table>
            <thead>
              <tr>
                <th>行</th>
                <th>编号</th>
                <th>名称</th>
                <th>检查结果</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="({ e, issue }, i) in checks" :key="i">
                <td>{{ i + 1 }}</td>
                <td>{{ e.row.id }}</td>
                <td>{{ e.row.name }}</td>
                <td :class="issue ? 'field-error' : 'ad-on'">{{ issue || '可导入' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="fields">
          可导入 {{ valid.length }} 行，错误或跳过 {{ checks.length - valid.length }} 行<select
            class="field"
            aria-label="模拟失败行"
            v-model="failed"
          >
            <option value="">正常导入</option>
            <option v-for="x in valid" :key="x.row.id" :value="x.row.id">
              模拟 {{ x.row.name }} 失败
            </option>
          </select>
        </div></template
      >
    </div>
    <template #actions
      ><button class="action" @click="emit('close')">关闭</button
      ><button class="action solid" :disabled="!valid.length || s.busy" @click="send">
        {{ result ? '重试未完成行' : '确认导入' }}
      </button></template
    >
  </SurfaceLayer>
</template>
