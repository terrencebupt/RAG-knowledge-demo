<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  allows,
  membership,
  memberError,
  people,
  abilities,
  rights,
  type Principal,
  type Membership,
} from '../../domain/flowAccess'
import { copy, type Flow } from '../../domain/pipeline'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
import ConfirmBox from '../../ui/ConfirmBox.vue'
import { useStudio } from './studio'
const props = defineProps<{ flow: Flow }>(),
  emit = defineEmits<{ close: [] }>(),
  { s, act } = useStudio()
const manager = computed(() => allows(props.flow, s.role, 'manage')),
  revision = props.flow.memberRevision ?? 0
const initial = copy(membership(props.flow)),
  draft = ref<Membership>(copy(initial))
const ids = Object.keys(people) as Principal[],
  available = computed(() => ids.filter((k) => !draft.value[k]))
const selected = ref<Principal[]>([]),
  modal = ref(''),
  error = ref('')
const issue = computed(() => memberError(draft.value))
const changes = computed(() =>
  ids.filter((k) => JSON.stringify(initial[k]) !== JSON.stringify(draft.value[k])),
)
function choose() {
  selected.value = []
  modal.value = '添加成员'
}
function add() {
  for (const id of selected.value) draft.value[id] = ['view']
  modal.value = ''
}
async function submit() {
  modal.value = ''
  if (await act({ op: 'members', id: props.flow.id, revision, members: draft.value })) emit('close')
  else error.value = s.notice
}
</script>
<template>
  <template v-if="manager">
    <div class="line">
      <p class="caption">个人和团队权限合并生效。执行与重试包含查看日志，知识库权限单独校验。</p>
      <button class="action push" :disabled="!available.length" @click="choose">添加成员</button>
    </div>
    <div v-for="id in ids.filter((k) => draft[k])" :key="id" class="soft stack">
      <div class="line">
        <strong>{{ people[id] }}</strong><button class="text-action push" @click="delete draft[id]">
          移除
        </button>
      </div>
      <div class="fields">
        <label v-for="key in abilities" :key="key"
          ><input type="checkbox" v-model="draft[id]" :value="key" :disabled="key === 'view'" />{{
            rights[key]
          }}</label
        >
      </div>
    </div>
    <p class="danger" v-if="issue || error">{{ issue || error }}</p>
    <div class="actions">
      <button class="action" @click="emit('close')">取消</button
      ><button
        class="action primary"
        :disabled="!!issue || !changes.length || s.busy"
        @click="modal = '确认授权变更'"
      >
        保存成员
      </button>
    </div>
    <SurfaceLayer v-if="modal === '添加成员'" :title="modal" @close="modal = ''"
      ><div class="stack">
        <label v-for="id in available" :key="id"
          ><input type="checkbox" v-model="selected" :value="id" />{{ people[id] }}</label
        >
      </div>
      <template #actions
        ><button class="action" @click="modal = ''">取消</button
        ><button class="action solid" :disabled="!selected.length" @click="add">
          确认添加
        </button></template
      ></SurfaceLayer
    >
    <ConfirmBox
      v-else-if="modal"
      :title="modal"
      accept="确认保存"
      @confirm="submit"
      @close="modal = ''"
    >
      <p>保存后立即生效，撤销执行权可能中止待提交的任务。</p>
      <p v-for="id in changes" :key="id">
        {{ people[id] }} → {{ draft[id]?.map((key) => rights[key]).join('、') ?? '移除' }}
      </p>
    </ConfirmBox>
  </template>
  <p v-else>
    我的权限　{{
      abilities
        .filter((key) => allows(flow, s.role, key))
        .map((key) => rights[key])
        .join('、')
    }}
  </p>
</template>
