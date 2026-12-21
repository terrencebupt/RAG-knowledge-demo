<script setup lang="ts">
import { ref, computed } from 'vue'
import { UserPlus } from 'lucide-vue-next'
import { members, rights, type Grants } from '../../domain/knowledge'
import type { Role } from '../../domain/model'
import { useSession } from '../../application/session'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
const grants = defineModel<Grants>({ required: true })
const props = defineProps<{ owner: Role; inherited?: Grants; external: boolean }>()
const s = useSession()
const choices = computed(() => s.data?.candidates)
const lookup = (id: string) =>
  choices.value?.teams.find((t) => t.id === id)?.name ??
  choices.value?.people.find((p) => p.id === id)?.name ??
  members[id as keyof typeof members] ??
  id
const group = (id: string) => choices.value?.teams.some((t) => t.id === id)
const department = ref('')
const search = ref(''),
  tab = ref('人员管理'),
  query = ref(''),
  picker = ref(false),
  chosen = ref<string[]>([]),
  selected = ref<string[]>([]),
  bulk = ref(2)
const rows = computed(() =>
  Array.from(
    new Set([props.owner, ...Object.keys(grants.value), ...Object.keys(props.inherited ?? {})]),
  ).filter((id) => lookup(id).includes(search.value.trim())),
)
const editable = (id: string) => id !== props.owner && id !== s.role && !!grants.value[id]
const ids = computed(() => rows.value.filter(editable))
const people = computed(() =>
  (choices.value?.people ?? [])
    .filter((p) => !department.value || p.org === department.value)
    .map((p) => p.id)
    .filter(
      (id) =>
        id !== 'team' &&
        (props.external || id !== 'outside') &&
        lookup(id).includes(query.value.trim()),
    ),
)
function open() {
  chosen.value = []
  tab.value = '人员管理'
  department.value = ''
  query.value = ''
  picker.value = true
}
function add() {
  const result = { ...grants.value }
  for (const id of chosen.value) result[id] = 2
  grants.value = result
  picker.value = false
}
const warning = ref('')
function modify(ids: string[], level: number) {
  const result = { ...grants.value }
  const notes = []
  for (const id of ids.filter(editable)) {
    if (level) result[id] = level
    else {
      delete result[id]
      const inherited =
        props.inherited?.[id] ?? (id === 'b' ? (props.inherited?.team ?? result.team) : undefined)
      notes.push(
        lookup(id) +
          (inherited ? ' 将恢复继承「' + rights[inherited] + '」' : ' 将按剩余授权重新计算'),
      )
    }
  }
  warning.value = notes.join('，')
  selected.value = []
  grants.value = result
}
</script>
<template>
  <div class="kb grants stack">
    <div class="line">
      <h3>协作者 · {{ rows.length }}</h3>
      <button type="button" class="action" @click="open"><UserPlus />添加协作者</button>
    </div>
    <div class="fields">
      <input
        class="field"
        style="width: 170px"
        placeholder="搜索成员"
        v-model="search"
        @input="selected = []"
      />
      <template v-if="selected.length"
        ><span>已选 {{ selected.length }}</span
        ><select class="field" style="width: 145px" v-model.number="bulk" aria-label="批量角色">
          <option v-for="n in 5" :key="n" :value="n">{{ rights[n] }}</option>
          <option :value="0">移除</option></select
        ><button type="button" class="action" @click="modify(selected, bulk)">
          批量操作
        </button></template
      >
    </div>
    <div class="members">
      <div class="member caption">
        <input
          aria-label="全选可操作成员"
          type="checkbox"
          :disabled="!ids.length"
          :checked="!!ids.length && ids.length === selected.length"
          :indeterminate="!!selected.length && selected.length < ids.length"
          @change="selected = selected.length === ids.length ? [] : ids"
        /><span>用户</span><span>类型</span><span>角色</span><span>操作</span>
      </div>
      <div v-for="id in rows" :key="id" class="member">
        <input
          :aria-label="'选择 ' + lookup(id)"
          type="checkbox"
          v-model="selected"
          :value="id"
          :disabled="!editable(id)"
        />
        <span>{{ lookup(id) }}</span><small class="muted"
          >{{ group(id) ? '团队' : id === 'outside' ? '外部' : '人员'
          }}{{ id !== owner && !grants[id] ? ' · 继承' : '' }}</small
        >
        <select
          v-if="editable(id)"
          class="field"
          :aria-label="lookup(id) + ' 角色'"
          :value="grants[id]"
          @change="modify([id], Number(($event.target as HTMLSelectElement).value))"
        >
          <option v-for="n in 5" :key="n" :value="n">{{ rights[n] }}</option>
        </select>
        <span v-else>{{ rights[id === owner ? 6 : (grants[id] ?? inherited?.[id] ?? 0)] }}</span>
        <button v-if="editable(id)" type="button" class="danger" @click="modify([id], 0)">
          移除</button
        ><span v-else>—</span>
      </div>
    </div>
    <p v-if="warning" class="caption">{{ warning }}</p>
    <SurfaceLayer
      v-if="picker"
      title="添加协作者"
      :width="600"
      :height="620"
      @close="picker = false"
    >
      <div class="kb stack">
        <div class="chips">
          <button
            type="button"
            v-for="t in ['组织', '团队', '人员管理']"
            :key="t"
            :aria-pressed="tab === t"
            @click="tab = t"
          >
            {{ t }}
          </button>
        </div>
        <template v-if="tab === '人员管理'"
          ><input placeholder="搜索人员" class="field" data-first v-model="query" />
          <label v-for="id in people" :key="id" class="fields"
            ><input
              type="checkbox"
              v-model="chosen"
              :disabled="id === owner || !!grants[id] || id === s.role"
              :value="id"
            />{{ lookup(id)
            }}<small v-if="id === owner || grants[id]" class="caption">已添加</small></label
          >
          <span v-if="!people.length" class="caption">未找到人员</span></template
        >
        <template v-else-if="tab === '团队'">
          <label v-for="t in choices?.teams" :key="t.id" class="fields"
            ><input type="checkbox" :value="t.id" v-model="chosen" :disabled="!!grants[t.id]" />{{
              t.name
            }}</label
          >
          <p v-if="!choices?.teams.some((t) => t.id !== 'team')" class="muted">
            暂无团队新增记录
          </p></template
        >
        <template v-else-if="choices?.orgs.length"
          ><select class="field" v-model="department" aria-label="选择组织">
            <option value="">全部组织</option>
            <option v-for="o in choices.orgs" :key="o.id" :value="o.id">{{ o.name }}</option>
          </select>
          <label v-for="id in people" :key="id" class="fields"
            ><input
              type="checkbox"
              v-model="chosen"
              :value="id"
              :disabled="id === owner || id === s.role || !!grants[id]"
            />{{ lookup(id) }}</label
          ></template
        >
        <p v-else class="muted">暂无组织</p>
        <p class="caption">已选择 {{ chosen.length }} 人。确认后加入协作者草稿，保存后生效。</p>
      </div>
      <template #actions
        ><button class="action" @click="picker = false">取消</button
        ><button class="action solid" :disabled="!chosen.length" @click="add">
          确认
        </button></template
      >
    </SurfaceLayer>
  </div>
</template>
<style scoped>
.member {
  display: grid;
  grid-template-columns: 22px minmax(110px, 1fr) 90px 140px 48px;
  gap: 8px;
  align-items: center;
  min-height: 49px;
  border-bottom: 1px solid var(--line);
  padding: 4px 8px;
}
.member:first-child {
  background: var(--aside);
  min-height: 36px;
}
.members {
  overflow: auto;
}
.member input {
  margin: 0;
}
</style>
