<script setup lang="ts">
import { ref, computed, onUnmounted, watch } from 'vue'
import {
  getDocument,
  GlobalWorkerOptions,
  type PDFDocumentLoadingTask,
  type RenderTask,
} from 'pdfjs-dist'
import workerURL from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { ChevronLeft, ChevronRight, Quote, FileText } from 'lucide-vue-next'
import { useSession } from '../application/session'
GlobalWorkerOptions.workerSrc = workerURL
const emit = defineEmits<{ ready: [] }>()
const s = useSession()
const version = ref('v1'),
  page = ref(1),
  limited = ref(false),
  canvas = ref<HTMLCanvasElement>()
const limit = computed(() => (limited.value ? 10 : 12))
const state = ref(''),
  text = ref(''),
  retry = ref(0)
let task: PDFDocumentLoadingTask | undefined,
  render: RenderTask | undefined,
  loadedKey = '',
  generation = 0
const available = computed(() => s.role !== 'c')
function previewImport() {
  limited.value = true
  page.value = Math.min(page.value, 10)
}
function locate() {
  limited.value = false
  version.value = 'v1'
  page.value = 12
}
watch(
  [version, page, limited, retry, available],
  async () => {
    const seq = ++generation
    state.value = '加载中'
    text.value = ''
    render?.cancel()
    const key = version.value + '-' + retry.value
    if (!available.value || key !== loadedKey) {
      const last = task
      task = undefined
      if (last) await last.destroy().catch(() => {})
    }
    if (!available.value || seq !== generation) return
    try {
      if (!task) {
        // 首次缺失脚本时不要进入 PDF.js 会缓存失败结果的降级路径。
        const check = await fetch(workerURL, { method: 'HEAD', cache: 'no-store' })
        if (seq !== generation) return
        if (!check.ok || !check.headers.get('content-type')?.includes('javascript'))
          throw Error('Worker unavailable')
        loadedKey = key
        task = getDocument({ url: '/samples/X-' + version.value + '.pdf' })
      }
      const doc = await task.promise
      if (seq !== generation) return
      const current = await doc.getPage(page.value)
      if (seq !== generation) return
      const viewport = current.getViewport({ scale: 1.6 })
      const buffer = document.createElement('canvas')
      buffer.width = viewport.width
      buffer.height = viewport.height
      render = current.render({ canvas: buffer, viewport })
      await render.promise
      const content = await current.getTextContent()
      if (seq !== generation || !canvas.value) return
      const visible = canvas.value
      visible.width = buffer.width
      visible.height = buffer.height
      visible.getContext('2d')!.drawImage(buffer, 0, 0)
      text.value = content.items.map((x) => ('str' in x ? x.str : '')).join(' ')
      state.value = '就绪'
      emit('ready')
    } catch {
      if (seq === generation) state.value = '文档资源加载失败'
    }
  },
  { immediate: true },
)
onUnmounted(() => {
  generation++
  render?.cancel()
  void task?.destroy().catch(() => {})
})
</script>
<template>
  <div class="heading">
    <div>
      <h1>文档预览</h1>
      <p>差旅制度库　/　文件 X</p>
    </div>
    <div v-if="available" class="row">
      <button :class="{ primary: limited }" @click="previewImport">导入预览</button
      ><button :class="{ primary: !limited }" @click="limited = false">完整阅读</button>
    </div>
  </div>
  <div v-if="available" class="grid pdf">
    <section class="paper">
      <div class="bar">
        <FileText />出差样例甲.pdf<span class="spacer"></span
        ><button aria-label="上一页" :disabled="page === 1" @click="page--"><ChevronLeft /></button
        ><span>{{ page }} / {{ limit }}</span
        ><button aria-label="下一页" :disabled="page === limit" @click="page++">
          <ChevronRight />
        </button>
      </div>
      <div v-if="state !== '就绪'" class="empty">
        <p>{{ state }}</p>
        <button v-if="state !== '加载中'" @click="retry++">重试</button>
      </div>
      <canvas v-show="state === '就绪'" ref="canvas" :aria-label="text"></canvas>
    </section>
    <div class="stack">
      <section>
        <div class="sectionTop">
          <h2>文档版本</h2>
          <select v-model="version" aria-label="切换版本">
            <option>v1</option>
            <option>v2</option>
          </select>
        </div>
        <div class="pages">
          <button v-for="n in limit" :key="n" :class="{ primary: n === page }" @click="page = n">
            {{ n }}
          </button>
        </div>
        <p>{{ limited ? '仅展示导入前 10 页' : '完整文档共 12 页' }}</p>
      </section>
      <section>
        <h2><Quote />引用定位</h2>
        <p>本次归档要交什么？</p>
        <button class="link" @click="locate">查看 v1 第 12 页末片 →</button>
      </section>
    </div>
  </div>
  <section v-else>资料暂不可访问</section>
</template>
