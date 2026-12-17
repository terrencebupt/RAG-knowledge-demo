<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import {
  ancestors,
  scopes,
  type Grants,
  type LibraryView,
  type ItemView,
} from '../../domain/knowledge'
import { useDirtyGuard } from '../../ui/useDirtyGuard'
import { change } from './library'
import { useSession } from '../../application/session'
import ConfirmBox from '../../ui/ConfirmBox.vue'
import GrantEditor from './GrantEditor.vue'
const props = defineProps<{ library: LibraryView; target?: ItemView }>()
const emit = defineEmits<{ close: [] }>()
const router = useRouter(),
  s = useSession()
const revision = ref(0),
  scope = ref(props.library.scope),
  external = ref(false),
  grants = ref<Grants>({}),
  old = ref<Grants>({})
const snapshot = ref(''),
  error = ref(''),
  saving = ref(false)
const current = computed(() => JSON.stringify([scope.value, external.value, grants.value]))
const dirty = computed(() => snapshot.value !== current.value)
function leave() {
  if (props.target) emit('close')
  else router.push('/knowledge/' + props.library.id + '/home')
}
const { confirming, requestClose, decide } = useDirtyGuard(dirty, leave)
function discard() {
  snapshot.value = current.value
  decide(true)
}
defineExpose({ requestClose })
function load() {
  revision.value = props.library.revision
  scope.value = props.library.scope
  external.value = props.library.external
  old.value = { ...(props.target ?? props.library).grants }
  grants.value = { ...old.value }
  snapshot.value = current.value
  error.value = ''
}
load()
const inherited = computed(() => {
  if (!props.target) return undefined
  const map = { ...props.library.grants }
  for (const folder of ancestors(props.library, props.target.parent) ?? [])
    Object.assign(map, folder.grants)
  if (map.team && !map.b) map.b = map.team
  return map
})
const diff = computed(() => {
  const keys = Object.keys(grants.value)
  const added = keys.filter((id) => !old.value[id]).length
  const changed = keys.filter((id) => old.value[id] && old.value[id] !== grants.value[id]).length
  const removed = Object.keys(old.value).filter((id) => !grants.value[id]).length
  const expanded =
    keys.filter((id) => grants.value[id] > (old.value[id] ?? 0)).length +
    removed +
    Number(scope.value !== props.library.scope || external.value !== props.library.external)
  return (
    '新增 ' +
    added +
    '，修改 ' +
    changed +
    '，移除 ' +
    removed +
    '。可能扩大权限 ' +
    expanded +
    ' 项。范围调整会重新计算成员权限。'
  )
})
async function save() {
  saving.value = false
  const ok = await change(
    props.library,
    {
      op: 'access',
      item: props.target?.id,
      scope: scope.value,
      external: external.value,
      grants: grants.value,
    },
    revision.value,
  )
  if (ok) {
    snapshot.value = current.value
    if (props.target) emit('close')
    else load()
  } else error.value = s.notice
}
</script>
<template>
  <div class="kb stack">
    <template v-if="!target">
      <h1>权限配置</h1>
      <h3>知识库可见范围</h3>
      <label v-for="v in scopes" :key="v"
        ><input v-model="scope" type="radio" :value="v" /> {{ v }}</label
      >
      <label><input type="checkbox" v-model="external" /> 支持企业外部人员查看</label>
    </template>
    <p class="caption">
      {{
        target
          ? '继承上级权限。直接角色可收窄继承范围，不能超过库级权限。'
          : '仅问答可获得样例答复，无法阅读原文。所有者固定。'
      }}
    </p>
    <GrantEditor
      v-model="grants"
      :owner="library.owner"
      :external="external"
      :inherited="inherited"
    />
    <div v-if="error || revision !== library.revision" class="fields field-error" role="alert">
      {{ error || '内容已更新，请重新载入后核对'
      }}<button class="action" @click="load">重新载入</button>
    </div>
    <div class="actions">
      <button class="action" @click="requestClose">取消</button
      ><button class="action primary" :disabled="!dirty || s.busy" @click="saving = true">
        保存
      </button>
    </div>
    <ConfirmBox
      v-if="saving"
      title="保存权限"
      accept="确认保存"
      @close="saving = false"
      @confirm="save"
      >{{ diff }}</ConfirmBox
    >
    <ConfirmBox
      v-if="confirming"
      title="更改尚未保存"
      accept="放弃更改"
      cancel="继续编辑"
      @close="decide(false)"
      @confirm="discard"
      >放弃本次授权修改？</ConfirmBox
    >
  </div>
</template>
