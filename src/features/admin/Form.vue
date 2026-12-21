<script setup lang="ts">
import { computed, ref } from 'vue'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
import ConfirmBox from '../../ui/ConfirmBox.vue'
import { useDirtyGuard } from '../../ui/useDirtyGuard'
import { ancestors, sections, collision, records, type Edit } from '../../domain/directory'
import { clone, useDirectory } from './shared'
const props = defineProps<{ initial: Edit; readonly: boolean; version: number }>()
const emit = defineEmits<{ close: [] }>()
const { d, s, submit } = useDirectory()
const e = ref(clone(props.initial)),
  error = ref(''),
  ask = ref(false)
const row = computed(() => e.value.row)
const current = computed(() => records(d.value, e.value.kind).find((x) => x.id === row.value.id))
const changed = computed(
  () => !props.readonly && JSON.stringify(e.value) !== JSON.stringify(props.initial),
)
const { confirming, decide, requestClose } = useDirtyGuard(changed, () => emit('close'))
const title = computed(
  () => (props.readonly ? '查看' : current.value ? '编辑' : '新增') + sections[e.value.kind],
)
const count = computed(
  () => d.value.people.filter((p) => ancestors(d.value, p.org).includes(row.value.id)).length,
)
const removed = computed(() =>
  props.initial.kind === 'team'
    ? props.initial.row.users.filter(
        (id) => e.value.kind === 'team' && !e.value.row.users.includes(id),
      )
    : [],
)
function review() {
  error.value = collision(d.value, e.value)
  if (!error.value) ask.value = true
}
async function save() {
  ask.value = false
  if (await submit(e.value, props.version)) emit('close')
  else error.value = s.notice
}
</script>
<template>
  <SurfaceLayer :title="title" :width="520" mode="drawer" @close="requestClose">
    <div class="ad stack">
      <fieldset :disabled="readonly" class="stack">
        <label
          >{{ e.kind === 'member' ? '姓名' : sections[e.kind] + '名称'
          }}<input class="field" v-model="row.name" maxlength="50" data-first
        /></label>
        <template v-if="e.kind === 'institution'">
          <label
            >父级组织<select aria-label="父级组织" class="field" v-model="e.row.parent">
              <option value="">无上级</option>
              <option v-for="o in d.orgs" :key="o.id" :value="o.id">{{ o.name }}</option>
            </select></label
          >
          <label
            >组织类型<select aria-label="组织类型" class="field" v-model="e.row.type">
              <option>部门</option>
              <option>机构</option>
            </select></label
          >
        </template>
        <label v-if="'org' in row"
          >所属部门<select aria-label="所属部门" class="field" v-model="row.org">
            <option value="">未分配</option>
            <option v-for="o in d.orgs" :key="o.id" :value="o.id">{{ o.name }}</option>
          </select></label
        >
        <template v-if="e.kind === 'team'">
          <label
            >负责人<select aria-label="负责人" class="field" v-model="e.row.lead">
              <option value="">请从成员中选择</option>
              <option
                v-for="p in d.people.filter((p) => p.enabled)"
                :key="p.id"
                :value="p.id"
                :disabled="!e.row.users.includes(p.id)"
              >
                {{ p.name }}
              </option>
            </select></label
          >
          团队成员
          <div class="ad-choice">
            <label v-for="p in d.people.filter((p) => p.enabled)" :key="p.id"
              ><input type="checkbox" v-model="e.row.users" :value="p.id" />{{ p.name }}</label
            >
          </div>
          <small
            >来源 · {{ row.id === 'team' ? '预置协作' : '本地创建' }}　关联
            {{ s.data?.related[row.id]?.join('、') || '无' }}</small
          >
        </template>
        <template v-if="e.kind === 'member'">
          <div class="ad-form">
            <label>用户名<input class="field" maxlength="50" v-model="e.row.login" /></label>
            <label>工号<input class="field" maxlength="40" v-model="e.row.code" /></label>
            <label>手机<input class="field" maxlength="20" v-model="e.row.phone" /></label>
            <label>邮箱<input class="field" maxlength="80" v-model="e.row.email" /></label>
            <label>入职时间<input class="field" type="date" v-model="e.row.joined" /></label>
            <label
              >状态<select aria-label="状态" class="field" v-model="e.row.enabled">
                <option :value="true">启用</option>
                <option :value="false">禁用</option>
              </select></label
            >
          </div>
          角色
          <div class="ad-choice">
            <label v-for="p in d.policies" :key="p.id"
              ><input type="checkbox" v-model="e.row.roles" :value="p.id" />{{ p.name }}</label
            >
          </div>
          <small>仅使用虚构信息。新增人员可参与组织与协作配置，演示登录限预置身份。</small>
        </template>
      </fieldset>
      <p v-if="version !== d.version" class="field-error">
        内容已变更，请关闭后重新载入。最新值 {{ current?.name || '无' }}
        {{ current && 'roles' in current ? current.roles.join('、') : '' }}
      </p>
      <p role="alert" class="field-error" v-if="error">{{ error }}</p>
    </div>
    <template #actions
      ><button class="action" @click="requestClose">{{ readonly ? '关闭' : '取消' }}</button
      ><button v-if="!readonly" class="action solid" :disabled="!changed || s.busy" @click="review">
        保存
      </button></template
    >
  </SurfaceLayer>
  <ConfirmBox v-if="ask" title="确认变更" accept="确认保存" @close="ask = false" @confirm="save">
    <div class="stack">
      {{ title }} · {{ row.name }}
      <p v-if="e.kind === 'institution'">影响 {{ count }} 名成员，人员筛选与协作者选项将同步。</p>
      <template v-if="e.kind === 'team'"
        ><p>成员 {{ e.row.users.length }} 人，移出 {{ removed.length }} 人</p>
        <p>
          关联 {{ s.data?.related[row.id]?.join('、') || '无' }}。个人及其他团队的授权仍会生效。
        </p></template
      >
      <p v-if="e.kind === 'member'">
        {{ e.row.enabled ? '启用' : '禁用' }} ·
        {{ e.row.roles.length }} 个角色，权限将在保存后重新计算。
      </p>
    </div></ConfirmBox
  >
  <ConfirmBox
    v-if="confirming"
    title="放弃修改？"
    accept="放弃修改"
    @close="decide(false)"
    @confirm="decide(true)"
    >输入尚未保存。</ConfirmBox
  >
</template>
