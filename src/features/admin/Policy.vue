<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeft, ShieldCheck } from 'lucide-vue-next'
import { leaf, permissions, scopes, type Policy } from '../../domain/permissions'
import { useDirtyGuard } from '../../ui/useDirtyGuard'
import ConfirmBox from '../../ui/ConfirmBox.vue'
import { clone, uid, today, useDirectory } from './shared'
import Pagination from './Pagination.vue'
const { s, d, can, submit } = useDirectory(),
  router = useRouter(),
  id = String(useRoute().params.id)
const current = computed(() => d.value.policies.find((p) => p.id === id))
const editing = id !== 'new'
const editable = computed(() => can('role', editing ? '修改' : '新增'))
const empty: Policy = {
  id: uid(),
  name: '',
  description: '',
  rights: [],
  created: today(),
  scopes: [],
  clearance: 1,
}
const initial = ref(clone(current.value ?? empty)),
  draft = ref(clone(initial.value)),
  version = ref(d.value.version)
const key = ['policy', s.role, s.data!.context.epoch, history.state.aisEntry].join('.')
const previous = JSON.parse(sessionStorage.getItem(key) ?? '{}')
const page = ref<number>(previous.page ?? 1),
  size = ref<number>(previous.size ?? 10)
watch([page, size], () =>
  sessionStorage.setItem(key, JSON.stringify({ page: page.value, size: size.value })),
)
const shown = computed(() =>
  permissions.slice((page.value - 1) * size.value, page.value * size.value),
)
const dirty = computed(() => JSON.stringify(initial.value) !== JSON.stringify(draft.value))
const back = () =>
  history.state.back === '/setting/role' ? router.back() : router.push('/setting/role')
const { confirming, decide, requestClose } = useDirtyGuard(dirty, back)
const ask = ref(''),
  pending = ref<string[]>(),
  review = ref(false)
const error = ref(''),
  fail = ref(false)
const checked = (key: string) => draft.value.rights.includes(key)
const count = (g: (typeof permissions)[number]) =>
  g.ops.filter((op) => checked(leaf(g.id, op))).length
function toggle(g: (typeof permissions)[number], op?: string) {
  const all = g.ops.map((x) => leaf(g.id, x)),
    view = leaf(g.id),
    k = op ? leaf(g.id, op) : ''
  const has = checked(k),
    r = draft.value.rights
  if (!op) {
    draft.value.rights =
      count(g) === all.length ? r.filter((x) => !all.includes(x)) : [...new Set([...r, ...all])]
    return
  }
  if (k === view && has && count(g) > 1) {
    ask.value =
      '取消「' +
      g.name +
      '」查看将一并收回 ' +
      g.ops
        .slice(1)
        .filter((x) => checked(leaf(g.id, x)))
        .join('、')
    pending.value = r.filter((x) => !all.includes(x))
    return
  }
  if (k !== view && !checked(view)) {
    ask.value = '选择「' + g.name + ' · ' + op + '」需同时开启查看权限'
    pending.value = [...r, view, k]
    return
  }
  draft.value.rights = has ? r.filter((x) => x !== k) : [...r, k]
}
function applyPending() {
  if (pending.value) draft.value.rights = pending.value
  pending.value = undefined
}
function reload() {
  initial.value = clone(current.value ?? empty)
  draft.value = clone(initial.value)
  version.value = d.value.version
  error.value = ''
}
const affected = computed(() =>
  d.value.people.filter((x) => x.roles.includes(id)).map((p) => p.name),
)
const changes = (a: string[], b: string[]) =>
  permissions
    .flatMap((g) =>
      g.ops
        .filter((op) => a.includes(leaf(g.id, op)) && !b.includes(leaf(g.id, op)))
        .map((op) => g.name + '·' + op),
    )
    .join('、') || '无'
async function save() {
  review.value = false
  if (
    (await submit({ kind: 'role', row: draft.value }, version.value, uid(), fail.value)) &&
    !fail.value
  ) {
    initial.value = clone(draft.value)
    back()
  } else error.value = s.notice
}
</script>
<template>
  <div class="view stack ad policy" v-if="editing ? current : editable">
    <header class="fields">
      <button class="icon-btn" aria-label="返回角色管理" @click="requestClose">
        <ArrowLeft />
      </button>
      <h1>{{ editing ? (editable ? '编辑' : '查看') : '新增' }}角色</h1>
      <span class="ad-tag" v-if="draft.builtin">默认角色 · 不可删除</span>
    </header>
    <section class="pane stack">
      <div class="ad-form">
        <label
          >角色名称<input
            class="field"
            :disabled="!editable"
            maxlength="50"
            v-model="draft.name"
            placeholder="请输入角色名称" /></label
        ><label
          >角色描述<input
            class="field"
            :disabled="!editable"
            maxlength="160"
            v-model="draft.description"
            placeholder="请输入角色描述"
        /></label>
      </div>
      <h2 class="fields">
        <ShieldCheck />权限列表
        <small
          >已选 {{ draft.rights.length }} /
          {{ permissions.reduce((n, g) => n + g.ops.length, 0) }} 项</small
        >
      </h2>
      <table>
        <thead>
          <tr>
            <th>分组</th>
            <th>功能</th>
            <th>操作权限</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="g in shown" :key="g.id">
            <td>{{ g.section }}</td>
            <td>
              <label
                ><input
                  type="checkbox"
                  :aria-label="g.name + '全选'"
                  :disabled="!editable"
                  :checked="count(g) === g.ops.length"
                  :indeterminate="count(g) > 0 && count(g) < g.ops.length"
                  @change="toggle(g)"
                />{{ g.name }} <small>{{ count(g) }} / {{ g.ops.length }}</small></label
              >
            </td>
            <td>
              <div class="fields">
                <label v-for="op in g.ops" :key="op"
                  ><input
                    type="checkbox"
                    :aria-label="g.name + op"
                    :checked="checked(leaf(g.id, op))"
                    :disabled="!editable"
                    @change="
                      ;($event.target as HTMLInputElement).checked = checked(leaf(g.id, op))
                      toggle(g, op)
                    "
                  />{{ op }}</label
                >
              </div>
            </td>
          </tr>
        </tbody>
      </table>
      <Pagination v-model="page" v-model:size="size" :count="permissions.length" />
    </section>
    <section class="pane stack">
      <h2>密级配置</h2>
      <div class="fields">
        密级上限<select
          aria-label="密级上限"
          class="field"
          :disabled="!editable"
          v-model.number="draft.clearance"
        >
          <option :value="1">一般</option>
          <option :value="2">内部</option>
        </select>
      </div>
      <div class="fields">
        本地演示范围<label v-for="(label, k) in scopes" :key="k"
          ><input type="checkbox" :disabled="!editable" v-model="draft.scopes" :value="k" />{{
            label
          }}</label
        >
      </div>
      <small
        >财务指南需要内部密级。操作、范围与密级须由同一个角色满足，访问文档还需通过知识库授权。</small
      >
    </section>
    <aside class="pane stack" v-if="version !== d.version" role="alert">
      版本冲突，已保留输入。最新角色为 {{ current?.name }} · {{ current?.description }}
      <p v-if="current">
        他人新增 {{ changes(current.rights, initial.rights) }}，移除
        {{ changes(initial.rights, current.rights) }} · {{ current.scopes.join('、') }} · 密级
        {{ current.clearance }}
      </p>
      <button class="action" @click="reload">放弃输入并重新载入</button>
    </aside>
    <footer class="actions">
      <span role="alert" v-if="error" class="field-error">{{ error }}</span><button
        class="action"
        @click="requestClose"
      >
        {{ editable ? '取消' : '关闭' }}</button
      ><button
        v-if="editable"
        :disabled="s.busy || !draft.name.trim() || !dirty"
        class="action solid"
        @click="review = true"
      >
        确认
      </button>
    </footer>
    <ConfirmBox
      v-if="pending"
      title="关联权限"
      accept="确认调整"
      @close="pending = undefined"
      @confirm="applyPending"
      >{{ ask }}</ConfirmBox
    >
    <ConfirmBox
      v-if="confirming"
      title="放弃未保存的修改？"
      accept="放弃修改"
      @close="decide(false)"
      @confirm="decide(true)"
      >角色权限尚未保存。</ConfirmBox
    >
    <ConfirmBox
      v-if="review"
      title="核对角色变更"
      accept="确认保存"
      @close="review = false"
      @confirm="save"
    >
      <div class="stack">
        <label><input type="checkbox" v-model="fail" /> 模拟保存失败</label
        ><b>{{ draft.name }} · 影响 {{ affected.length }} 人</b>{{ affected.join('、') }}
        <p>新增 {{ changes(draft.rights, initial.rights) }}</p>
        <p>移除 {{ changes(initial.rights, draft.rights) }}</p>
        <p>
          密级 {{ draft.clearance === 1 ? '一般' : '内部' }} ·
          {{
            Object.entries(scopes)
              .filter(([k]) => draft.scopes.includes(k))
              .map((x) => x[1])
              .join('、') || '无范围'
          }}
        </p>
      </div>
    </ConfirmBox>
  </div>
  <div class="view" v-else>
    角色不存在或无权操作。<RouterLink to="/setting/role">返回角色管理</RouterLink>
  </div>
</template>
