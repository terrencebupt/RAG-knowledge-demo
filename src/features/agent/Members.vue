<script setup lang="ts">
import { ref, computed } from 'vue'
import { useSession } from '../../application/session'
const s = useSession()
const teams = computed(() => s.data?.candidates?.teams ?? [])
const members = computed(
  () =>
    Object.fromEntries(
      [...(s.data?.candidates?.people ?? []), ...teams.value].map((x) => [
        x.id as keyof Members,
        x.name,
      ]),
    ) as Record<keyof Members, string>,
)
import { roles, type Role } from '../../domain/model'
import { ranks, type Members } from '../../domain/agents'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
const grants = defineModel<Members>({ required: true })
const visible = defineModel<boolean>('open', { required: true })
defineProps<{ owner: Role }>()
const adding = ref(false),
  chosen = ref<(keyof Members)[]>([])
function add() {
  for (const id of chosen.value) grants.value[id] ??= '使用者'
  adding.value = false
}
</script>
<template>
  <div class="fields">
    <label><input type="radio" v-model="visible" :value="false" />仅成员可见</label
    ><label><input type="radio" v-model="visible" :value="true" />企业公开可见</label
    ><button
      class="action ag-push"
      @click="
        () => {
          chosen = []
          adding = true
        }
      "
    >
      添加成员
    </button>
  </div>
  <div class="ag-row fields">
    {{ roles[owner] }}<small>个人</small><b class="ag-push">所有者</b>
  </div>
  <template v-for="(label, id) in members" :key="id"
    ><div v-if="grants[id]" class="ag-row fields">
      {{ label }}<small>{{ teams.some((t) => t.id === id) ? '团队' : '个人' }}</small>
      <select
        :aria-label="label + '角色'"
        v-model="grants[id]"
        class="field ag-push"
        style="width: auto"
      >
        <option v-for="rank in ranks" :key="rank">{{ rank }}</option>
      </select>
      <button @click="delete grants[id]">移除</button>
    </div></template
  >
  <SurfaceLayer v-if="adding" title="添加成员" @close="adding = false">
    <div class="stack">
      <template v-for="(label, id) in members" :key="id"
        ><label v-if="id !== owner"
          ><input type="checkbox" v-model="chosen" :value="id" />{{ label }}</label
        ></template
      >
    </div>
    <template #actions
      ><button class="action" @click="adding = false">取消</button
      ><button class="action solid" :disabled="!chosen.length" @click="add">
        确认添加
      </button></template
    >
  </SurfaceLayer>
</template>
