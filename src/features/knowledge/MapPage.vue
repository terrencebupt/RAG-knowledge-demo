<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Network, RefreshCw } from 'lucide-vue-next'
import type { LibraryView } from '../../domain/knowledge'
import { mapStates, abnormal } from '../../domain/advanced'
import { saveAdvanced, useLibrary } from './library'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
import Pager from './Pager.vue'
const props = defineProps<{ library: LibraryView }>()
const { s } = useLibrary(),
  nodes = computed(() => props.library.nodes ?? [])
const filter = ref(mapStates[0]),
  page = ref(1),
  confirm = ref(false),
  fault = ref(false)
watch(filter, () => (page.value = 1))
const errors = computed(() => nodes.value.filter(abnormal))
const rows = computed(() =>
  filter.value === mapStates[0]
    ? nodes.value
    : filter.value === mapStates[1]
      ? errors.value
      : nodes.value.filter((n) => n.state === filter.value),
)
const running = computed(() => nodes.value.filter((n) => n.due).length)
const last = computed(() =>
  nodes.value.filter((n) => n.batch && n.batch === props.library.mapBatch),
)
async function submit(name?: string) {
  const names = name ? [name] : errors.value.map((n) => n.name)
  if (await saveAdvanced(props.library, { op: 'map', names, fault: !name && fault.value })) {
    confirm.value = false
    fault.value = false
  }
}
</script>
<template>
  <div class="inner stack">
    <div class="line">
      <h1>地图索引</h1>
      <button class="action" @click="s.refresh()"><RefreshCw />刷新</button>
    </div>
    <div class="section fields">
      <Network :size="20" />
      <h2>根节点</h2>
      <span>{{ library.name }}</span><span class="tag">已完成</span
      ><span class="caption push">异常 {{ errors.length }}　运行中 {{ running }}</span>
    </div>
    <div class="line">
      <div class="fields">
        <h2>子节点</h2>
        <select class="field" aria-label="索引状态" style="width: 180px" v-model="filter">
          <option v-for="v in mapStates" :key="v">{{ v }}</option>
        </select>
      </div>
      <button class="action primary" :disabled="!errors.length || s.busy" @click="confirm = true">
        处理异常节点
      </button>
    </div>
    <div class="caption" v-if="last.length">
      最近一批　成功 {{ last.filter((n) => n.state === '已完成').length }}　失败
      {{ last.filter((n) => n.state === '失败').length }}　运行中
      {{ last.filter((n) => n.due).length }}
    </div>
    <div class="matrix">
      <table>
        <thead>
          <tr>
            <th>节点名称</th>
            <th>类型</th>
            <th>索引状态</th>
            <th>失败原因</th>
            <th>处理操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="n in rows.slice((page - 1) * 10, page * 10)" :key="n.name">
            <td>{{ n.name }}</td>
            <td>{{ n.type }}</td>
            <td>
              <span
                :class="abnormal(n) ? 'field-error' : n.state === '已完成' ? 'tag' : 'caption'"
                >{{ n.state }}</span
              >
            </td>
            <td>{{ n.reason || '—' }}</td>
            <td>
              <button
                v-if="abnormal(n) || n.due"
                class="text-action"
                :disabled="!abnormal(n) || s.busy"
                @click="submit(n.name)"
              >
                重试</button
              ><span v-else>—</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-if="!rows.length" class="caption">暂无匹配节点</p>
    <Pager v-model="page" :total="rows.length" :size="10" />
    <SurfaceLayer v-if="confirm" title="处理异常节点" @close="confirm = false"
      ><div class="kb stack">
        <p>
          全库跨页处理 {{ errors.length }} 条，运行中 {{ running }} 条，跳过
          {{ nodes.length - running - errors.length }} 条。
        </p>
        <p class="caption">{{ errors.map((n) => n.name).join('、') }}</p>
        <label><input type="checkbox" v-model="fault" /> 模拟一条失败</label>
      </div>
      <template #actions
        ><button class="action" @click="confirm = false">取消</button
        ><button class="action solid" :disabled="!errors.length || s.busy" @click="submit()">
          确认处理
        </button></template
      ></SurfaceLayer
    >
  </div>
</template>
