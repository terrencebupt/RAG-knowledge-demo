<script setup lang="ts">
import { ref, computed, onUnmounted, watch } from 'vue'
import { type PDFDocumentLoadingTask, type RenderTask } from 'pdfjs-dist'
import { workerURL, openPdf } from '../infra/pdf'
import { ChevronLeft, ChevronRight, Quote, FileText } from 'lucide-vue-next'
import { useSession } from '../application/session'

const props = defineProps<{
  sampleUrl?: string
  source?: Blob
  embedded?: boolean
  preview?: boolean
  initial?: number
}>()
const pages = ref(12)
const emit = defineEmits<{ ready: [] }>()
const s = useSession()
const version = ref('v1'),
  page = ref(props.initial ?? 1),
  limited = ref(!!props.preview),
  canvas = ref<HTMLCanvasElement>()
const limit = computed(() => (limited.value ? Math.min(10, pages.value) : pages.value))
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
        const data = await props.source?.arrayBuffer()
        if (seq !== generation) return
        task = openPdf(
          data ? { data } : { url: props.sampleUrl ?? '/samples/X-' + version.value + '.pdf' },
        )
      }
      const doc = await task.promise
      if (seq !== generation) return
      pages.value = doc.numPages
      if (page.value > limit.value) {
        page.value = limit.value
        return
      }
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
  <div v-if="!embedded" class="heading">
    <div>
      <h1>文档预览</h1>
      <p>差旅制度库　/　文件 X</p>
    </div>
    <div v-if="available" class="row">
      <button :class="{ primary: limited }" @click="previewImport">导入预览</button
      ><button :class="{ primary: !limited }" @click="limited = false">完整阅读</button>
    </div>
  </div>
  <div v-if="available" :class="embedded ? 'embedded' : 'grid pdf'">
    <section class="paper">
      <div v-if="!embedded" class="bar">
        <FileText />出差样例甲.pdf<span class="spacer"></span
        ><button aria-label="上一页" :disabled="page === 1" @click="page--"><ChevronLeft /></button
        ><span>{{ page }} / {{ limit }}</span
        ><button aria-label="下一页" :disabled="page === limit" @click="page++">
          <ChevronRight />
        </button>
      </div>
      <div v-if="embedded && sampleUrl !== '/samples/D02.pdf' && limit > 1" class="fields pdfnav">
        <button class="icon-btn" aria-label="上一页" :disabled="page <= 1" @click="page--">
          <ChevronLeft />
        </button>
        <select class="field" aria-label="选择页码" v-model="page">
          <option v-for="n in limit" :key="n" :value="n">{{ n }}</option>
        </select>
        <span>/ {{ limit }} 页</span
        ><button class="icon-btn" aria-label="下一页" :disabled="page >= limit" @click="page++">
          <ChevronRight />
        </button>
      </div>
      <div v-if="state !== '就绪'" class="empty">
        <p>{{ state }}</p>
        <button v-if="state !== '加载中'" @click="retry++">重试</button>
      </div>
      <canvas v-show="state === '就绪'" ref="canvas" :aria-label="text"></canvas>
    </section>
    <div v-if="!embedded" class="stack">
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
<style scoped>
.embedded {
  background: #f3f4f7;
  min-height: 100%;
  padding-bottom: 14px;
}
.pdfnav {
  position: sticky;
  top: 0;
  justify-content: center;
  background: white;
  border-bottom: 1px solid var(--line);
  padding: 5px;
  font-size: 13px;
}
.pdfnav .field {
  width: auto;
  height: 30px;
}
.embedded canvas {
  display: block;
  width: min(94%, 760px);
  margin: 12px auto;
  box-shadow: 0 1px 6px #26335424;
}
.empty {
  text-align: center;
  padding: 24px;
}
</style>
