<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ancestors, available, type LibraryView, type ItemView } from '../../domain/knowledge'
import { change } from './library'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
import { useSession } from '../../application/session'
const props = defineProps<{
  library: LibraryView
  returnTo?: string
  item?: ItemView
  op: 'archive' | 'restore' | 'delete'
}>()
const router = useRouter()
const close = defineEmits<{ close: [] }>()
const s = useSession()
const revision = props.library.revision
const label = { archive: '归档', restore: '恢复', delete: '删除' }[props.op]
const target = props.item ?? props.library
const error = ref(''),
  destination = ref('0')
const affected = !props.item
  ? props.library.retainedCount
  : props.library.items.filter(
      (i) =>
        !props.item || ancestors(props.library, i.parent)?.some((p) => p.id === props.item?.id),
    ).length
const pick = computed(
  () =>
    props.op === 'restore' &&
    props.item?.state === '已删除' &&
    props.item.parent !== '0' &&
    !props.library.items.some((i) => i.id === props.item?.parent && available(props.library, i)),
)
async function save() {
  const path = router.currentRoute.value.fullPath
  if (
    await change(
      props.library,
      {
        op: props.op,
        item: props.item?.id,
        destination: pick.value ? destination.value : undefined,
      },
      revision,
    )
  ) {
    if (props.returnTo && router.currentRoute.value.fullPath === path)
      await router.replace(props.returnTo)
    close('close')
  } else error.value = s.notice
}
</script>
<template>
  <SurfaceLayer :title="label + (item ? '目录项' : '知识库')" locked @close="close('close')">
    <div class="kb stack">
      <p>确认{{ label }}「{{ target.name }}」？</p>
      <p class="muted">
        关联下级 {{ affected }} 项 · 关联应用 0 个 · 进行中任务 {{ library.task ? 1 : 0 }} 个
      </p>
      <p v-if="library.task && op !== 'restore'" class="field-error">
        存在进行中的同步任务，请在库主页结束后重试。
      </p>
      <p v-else-if="op === 'delete'">
        移入{{ item ? '目录回收区' : '库列表的回收站' }}，可按原标识恢复。
      </p>
      <p v-else-if="op === 'archive'">归档后暂停访问与检索，可在已归档列表中恢复。</p>
      <p v-else>恢复时会重新核对权限，原先单独归档的子项仍保留归档状态。</p>
      <label v-if="pick" class="label"
        >原目录不可用，请选择恢复位置<select v-model="destination" class="field">
          <option value="0">根目录</option>
          <option
            v-for="dir in library.items.filter(
              (i) => i.kind === 'folder' && i.access >= 4 && available(library, i),
            )"
            :key="dir.id"
            :value="dir.id"
          >
            {{ dir.name }}
          </option>
        </select></label
      >
      <p v-if="error" role="alert" class="field-error">{{ error }}</p>
    </div>
    <template #actions
      ><button class="action" data-first @click="close('close')">取消</button
      ><button
        class="action solid"
        :disabled="s.busy || (!!library.task && op !== 'restore')"
        @click="save"
      >
        确认{{ label }}
      </button></template
    >
  </SurfaceLayer>
</template>
