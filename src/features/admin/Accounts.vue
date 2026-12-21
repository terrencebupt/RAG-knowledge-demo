<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  Search,
  Plus,
  ChevronDown,
  ChevronRight,
  SlidersHorizontal,
  UsersRound,
  ArrowRightLeft,
  Upload,
  Inbox,
} from 'lucide-vue-next'
import {
  ancestors,
  records,
  sections,
  type Section,
  type Edit,
  type Change,
} from '../../domain/directory'
import { clone, uid, today, useDirectory } from './shared'
import Pagination from './Pagination.vue'
import Form from './Form.vue'
import ImportRows from './ImportRows.vue'
import Handover from './Handover.vue'
import ConfirmBox from '../../ui/ConfirmBox.vue'
const router = useRouter(),
  route = useRoute(),
  { d, can, submit, s, org, person } = useDirectory()
const section = route.path.split('/')[2] as Section,
  name = sections[section]
const member = section === 'member',
  team = section === 'team',
  role = section === 'role',
  tree = section === 'institution'
const create = computed(() => can(section, '新增')),
  modify = computed(() => can(section, '修改')),
  deleting = computed(() => can(section, '删除'))
const key = ['accounts', s.role, s.data!.context.epoch, history.state.aisEntry, section].join('.')
const saved = JSON.parse(sessionStorage.getItem(key) ?? '{}')
const page = ref<number>(saved.page ?? 1),
  size = ref<number>(saved.size ?? (tree ? 10 : team ? 12 : 20))
const blank = { org: '', status: '', role: '', term: '' }
const filter = ref<typeof blank>(saved.filter ?? { ...blank }),
  draft = ref({ ...filter.value })
const advanced = ref(false),
  closed = ref<string[]>([]),
  selected = ref<string[]>([])
const rows = computed(() => {
  const f = filter.value,
    term = f.term.toLowerCase()
  if (tree) {
    const ids = new Set(
      d.value.orgs
        .filter((x) => x.name.toLowerCase().includes(term))
        .flatMap((x) => ancestors(d.value, x.id)),
    )
    const walk = (parent: string): string[] =>
      d.value.orgs
        .filter((x) => x.parent === parent && ids.has(x.id))
        .flatMap((x) => [x.id, ...(closed.value.includes(x.id) ? [] : walk(x.id))])
    return walk('').map((id) => d.value.orgs.find((x) => x.id === id)!)
  }
  return records(d.value, section).filter((x) =>
    'code' in x
      ? [x.name, x.login, x.phone, x.code].some((k) => k.toLowerCase().includes(term)) &&
        (!f.role || x.roles.includes(f.role)) &&
        (!f.org || ancestors(d.value, x.org).includes(f.org)) &&
        (!f.status || (f.status === '启用') === x.enabled)
      : x.name.toLowerCase().includes(term),
  )
})
const list = computed(() =>
  rows.value.slice((page.value - 1) * size.value, page.value * size.value),
)
const ids = computed(() => list.value.map((x) => x.id)),
  all = computed(() => !!ids.value.length && selected.value.length === ids.value.length)
watch([page, size, filter, () => d.value.version, closed], () => {
  selected.value = []
  sessionStorage.setItem(
    key,
    JSON.stringify({ page: page.value, size: size.value, filter: filter.value }),
  )
})
function search(reset = false) {
  if (reset) draft.value = { ...blank }
  filter.value = { ...draft.value, term: draft.value.term.trim() }
  advanced.value = false
  page.value = 1
  closed.value = []
}
function cancel() {
  advanced.value = false
  draft.value = { ...filter.value, term: draft.value.term }
}
const edit = ref<Edit>(),
  version = ref(0),
  importing = ref(''),
  transfer = ref(false),
  batch = ref<Change>(),
  readOnly = ref(false)
function open(id = '', detail = false) {
  if (role) {
    router.push('/setting/role/' + (id || 'new'))
    return
  }
  version.value = d.value.version
  readOnly.value = detail
  const row = records(d.value, section).find((x) => x.id === id)
  edit.value = row
    ? (clone({ kind: section, row }) as Edit)
    : tree
      ? { kind: 'institution', row: { name: '', parent: '', id: uid(), type: '部门' } }
      : team
        ? { kind: 'team', row: { name: '', org: '', lead: '', users: [], id: uid() } }
        : {
            kind: 'member',
            row: {
              id: uid(),
              name: '',
              login: '',
              code: '',
              org: '',
              phone: '',
              email: '',
              enabled: true,
              roles: [],
              joined: today(),
            },
          }
}
function confirm(ids: string[], enabled?: boolean) {
  version.value = d.value.version
  batch.value =
    enabled === undefined ? { kind: 'delete', ids, section } : { kind: 'status', enabled, ids }
}
const batchIds = computed(() => (batch.value && 'ids' in batch.value ? batch.value.ids : []))
const impact = computed(() => batchIds.value.flatMap((id) => s.data?.related[id] ?? []))
async function commit() {
  if (batch.value && (await submit(batch.value, version.value))) selected.value = []
  batch.value = undefined
}
</script>
<template>
  <div class="view ad stack">
    <header class="fields">
      <h1>{{ route.meta.title }}</h1>
      <span class="push"></span>
      <button v-if="member && modify" class="action" @click="transfer = true">
        <ArrowRightLeft />员工交接
      </button>
      <button v-if="tree && create" class="action" @click="importing = '第三方导入'">
        第三方导入
      </button>
      <button
        v-if="!role && create"
        class="action"
        @click="importing = team ? '批量创建团队' : '导入'"
      >
        <Upload />{{ team ? '批量创建' : '导入' }}
      </button>
      <button v-if="create" class="action solid" @click="open()"><Plus />新增{{ name }}</button>
    </header>
    <div class="fields ad-query">
      <form class="fields" @submit.prevent="search()">
        <div class="ad-input">
          <Search /><input
            class="field"
            :placeholder="member ? '搜索姓名、电话或工号' : '搜索' + name + '名称'"
            v-model="draft.term"
          />
        </div>
        <button class="action solid">查询</button
        ><button class="action" type="button" @click="search(true)">重置</button>
      </form>
      <div class="ad-anchor" v-if="member">
        <button class="text-action fields" @click="advanced ? cancel() : (advanced = true)">
          <SlidersHorizontal />高级搜索
        </button>
        <form
          v-if="advanced"
          class="ad-advanced pane stack"
          @keydown.esc="cancel"
          @submit.prevent="search()"
          role="dialog"
          aria-label="高级搜索"
        >
          <label
            >组织或部门<select aria-label="组织或部门" class="field" v-model="draft.org">
              <option value="">全部组织</option>
              <option v-for="o in d.orgs" :key="o.id" :value="o.id">{{ o.name }}</option>
            </select></label
          >
          <label
            >状态<select aria-label="状态" class="field" v-model="draft.status">
              <option value="">全部</option>
              <option>启用</option>
              <option>禁用</option>
            </select></label
          >
          <label
            >角色<select aria-label="角色" class="field" v-model="draft.role">
              <option value="">全部角色</option>
              <option v-for="p in d.policies" :key="p.id" :value="p.id">{{ p.name }}</option>
            </select></label
          >
          <div class="actions">
            <button type="button" class="action" @click="cancel">取消</button
            ><button type="button" class="action" @click="draft = { ...blank }">重置</button
            ><button class="action solid">查询</button>
          </div>
        </form>
      </div>
      <span class="push"></span><small v-if="selected.length">已选 {{ selected.length }} 项</small>
      <template v-if="member && modify"
        ><button class="action" :disabled="!selected.length" @click="confirm(selected, true)">
          批量启用</button
        ><button class="action" :disabled="!selected.length" @click="confirm(selected, false)">
          批量禁用
        </button></template
      >
      <button
        v-else-if="deleting && !role && !member"
        class="action"
        :disabled="!selected.length"
        @click="confirm(selected)"
      >
        批量删除
      </button>
    </div>
    <section class="ad-grid pane">
      <table>
        <thead>
          <tr>
            <th v-if="!role">
              <input
                type="checkbox"
                aria-label="本页全选"
                :checked="all"
                :indeterminate="selected.length > 0 && !all"
                @change="selected = all ? [] : ids"
              />
            </th>
            <th
              v-for="label in member
                ? ['用户名', '姓名', '手机', '角色', '部门', '邮箱', '入职时间', '状态']
                : team
                  ? ['团队名称', '所属组织', '负责人', '成员人数', '来源']
                  : tree
                    ? ['组织', '层级', '类型']
                    : ['角色名称', '角色描述', '创建时间']"
              :key="label"
            >
              {{ label }}
            </th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="x in list" :key="x.id">
            <td v-if="!role">
              <input
                type="checkbox"
                :aria-label="'选择 ' + x.name"
                v-model="selected"
                :value="x.id"
              />
            </td>
            <template v-if="'rights' in x"
              ><td>
                <button class="text-action" @click="open(x.id)">{{ x.name }}</button>
                <span v-if="x.builtin" class="ad-tag">默认</span>
              </td>
              <td>{{ x.description || '—' }}</td>
              <td>{{ x.created }}</td></template
            >
            <template v-else-if="'parent' in x"
              ><td>
                <div
                  class="fields"
                  :style="{ paddingLeft: (ancestors(d, x.id).length - 1) * 22 + 'px' }"
                >
                  <button
                    v-if="d.orgs.some((o) => o.parent === x.id)"
                    :aria-label="(closed.includes(x.id) ? '展开' : '收起') + x.name"
                    @click="
                      closed = closed.includes(x.id)
                        ? closed.filter((y) => y !== x.id)
                        : [...closed, x.id]
                    "
                  >
                    <ChevronRight v-if="closed.includes(x.id)" /><ChevronDown v-else /></button
                  >{{ x.name }}
                </div>
              </td>
              <td>第 {{ ancestors(d, x.id).length }} 级</td>
              <td>{{ x.type }}</td></template
            >
            <template v-else-if="'lead' in x"
              ><td>
                <button class="fields text-action" @click="open(x.id, true)">
                  <UsersRound />{{ x.name }}
                </button>
              </td>
              <td>{{ org(x.org) }}</td>
              <td>{{ person(x.lead) }}</td>
              <td>{{ x.users.length }} 人</td>
              <td>{{ x.id === 'team' ? '预置协作' : '本地创建' }}</td></template
            >
            <template v-else
              ><td>{{ x.login }}</td>
              <td>
                <button class="text-action" @click="open(x.id, true)">{{ x.name }}</button>
              </td>
              <td>{{ x.phone || '—' }}</td>
              <td>
                {{
                  d.policies
                    .filter((p) => x.roles.includes(p.id))
                    .map((p) => p.name)
                    .join('、')
                }}
              </td>
              <td>{{ org(x.org) }}</td>
              <td>{{ x.email || '—' }}</td>
              <td>{{ x.joined }}</td>
              <td>
                <span :class="x.enabled ? 'ad-on' : 'caption'">{{
                  x.enabled ? '启用' : '禁用'
                }}</span>
              </td></template
            >
            <td>
              <div class="fields">
                <button class="text-action" @click="open(x.id, !modify)">
                  {{ modify ? '编辑' : '详情' }}</button><button
                  v-if="member && modify && 'enabled' in x"
                  class="text-action"
                  @click="confirm([x.id], !x.enabled)"
                >
                  {{ x.enabled ? '禁用' : '启用' }}
                </button>
                <button
                  v-if="deleting && !member"
                  class="text-action"
                  :disabled="'builtin' in x && x.builtin"
                  @click="confirm([x.id])"
                >
                  删除
                </button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
      <div v-if="!list.length" class="ad-empty">
        <Inbox />{{ records(d, section).length ? '没有匹配的' + name : '暂无' + name }}
      </div>
    </section>
    <Pagination v-model="page" v-model:size="size" :teams="team" :count="rows.length" />
    <Form
      v-if="edit"
      :initial="edit"
      :readonly="readOnly"
      :version="version"
      @close="edit = undefined"
    />
    <ImportRows v-if="importing" :title="importing" :section="section" @close="importing = ''" />
    <Handover v-if="transfer" @close="transfer = false" />
    <ConfirmBox
      v-if="batch"
      title="核对影响范围"
      accept="确认操作"
      @close="batch = undefined"
      @confirm="commit"
    >
      <div class="stack">
        {{ batch.kind === 'status' ? (batch.enabled ? '启用' : '禁用') : '删除' }}
        {{ batchIds.length }} 项
        <p>
          {{
            list
              .filter((x) => batchIds.includes(x.id))
              .map((x) => x.name)
              .join('、')
          }}
        </p>
        <p v-if="team">
          将移除该团队的授权，个人和其他团队的权限保留。关联 {{ impact.length }} 项
          {{ impact.join('、') }}
        </p>
        <p v-else-if="member">禁用后将退出该账号的会话。资产、审批或负责人依赖须先处理。</p>
        <p v-else>存在成员、子组织或授权依赖时将阻止删除。</p>
      </div>
    </ConfirmBox>
  </div>
</template>
