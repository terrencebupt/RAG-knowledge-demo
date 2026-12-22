<script setup lang="ts">
import { ref, shallowRef, onUnmounted } from 'vue'
import { Download } from 'lucide-vue-next'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
import { workbook } from '../../infra/workbook'
import { useSession } from '../../application/session'
const p = defineProps<{
  name: string
  range: string
  sheet: string[][]
  signature: string
  apps?: string[]
  resources?: string[]
  verify: () => Promise<string>
}>()
const s = useSession(),
  ctx = s.data!.context
const visible = ref(false),
  busy = ref(false),
  error = ref(''),
  fail = ref(false),
  file = shallowRef<File>()
let expected = '',
  id = 0
function open() {
  expected = p.signature
  visible.value = true
  error.value = ''
  file.value = undefined
}
function close() {
  id++
  busy.value = false
  visible.value = false
  file.value = undefined
}
onUnmounted(close)
let ticket = ''
async function run() {
  if (busy.value) return
  const snapshot = s.data!
  busy.value = true
  const job = ++id
  try {
    const fresh = await p.verify()
    if (job !== id) return
    if (
      s.blocked ||
      ctx.role !== s.role ||
      expected !== fresh ||
      expected !== p.signature ||
      p.sheet.length < 2
    )
      throw Error('范围或授权已变化，请关闭后重新确认')
    if (!file.value) {
      if (fail.value) {
        fail.value = false
        throw Error('生成失败，请重试')
      }
      const generated = workbook(p.name, p.sheet)
      ticket = await s.archive(
        snapshot,
        generated,
        { kind: 'report', apps: p.apps, keys: p.resources },
        '运营分析',
        p.range + ' · ' + (p.sheet.length - 1) + ' 条',
      )
      if (job !== id) return
      file.value = generated
      error.value = ''
      return
    }
    await s.download(ticket)
    close()
  } catch (e) {
    if (job === id) {
      error.value = (e as Error).message
      file.value = undefined
    }
  } finally {
    if (job === id) busy.value = false
  }
}
</script>
<template>
  <button type="button" class="action" :disabled="sheet.length < 2" @click="open">
    <Download :size="15" />导出{{ name }}
  </button>
  <SurfaceLayer v-if="visible" :title="'导出' + name" @close="close">
    <div class="gov stack">
      <p>{{ range }} · 共 {{ sheet.length - 1 }} 条</p>
      <p class="caption">{{ sheet[0].join('、') }}</p>
      <label v-if="!file"><input type="checkbox" v-model="fail" /> 模拟本次生成失败</label>
      <p v-if="error" class="problem" role="alert">{{ error }}</p>
    </div>
    <template #actions
      ><button class="action" @click="close">取消</button
      ><button class="action solid" :disabled="busy" @click="run">
        {{ file ? '领取文件' : '确认生成' }}
      </button></template
    >
  </SurfaceLayer>
</template>
