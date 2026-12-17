<script setup lang="ts">
import { ref, computed, onMounted, nextTick, defineAsyncComponent } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeft, Download, ShieldCheck, Pencil } from 'lucide-vue-next'
import { useLibrary, change } from './library'
import { useSearchHistory } from '../../app/searchHistory'
import LibraryHome from './LibraryHome.vue'
import FolderPage from './FolderPage.vue'
import BasicSettings from './BasicSettings.vue'
import AccessEditor from './AccessEditor.vue'
import AccessWindow from './AccessWindow.vue'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
import { readCatalog } from '../../application/service'
const Directory = defineAsyncComponent(() => import('../DirectoryPage.vue'))
const Article = defineAsyncComponent(() => import('../ArticlePage.vue'))
const Pdf = defineAsyncComponent(() => import('../PdfPage.vue'))
const { s, library: lib, item, base } = useLibrary()
const route = useRoute(),
  router = useRouter(),
  search = useSearchHistory()
const pdf = computed(() => lib.value?.id === 'A' && item.value?.id === 'X')
const access = ref(false),
  editing = ref(false),
  name = ref(''),
  rev = ref(0)
const heading = ref<HTMLElement>()
const path = route.path
function back() {
  if (history.state?.back) router.back()
  else router.replace(base.value + '/' + (item.value?.parent ?? '0') + '/folder')
}
function rendered() {
  if (path !== route.path) return
  heading.value?.focus({ preventScroll: true })
  search.rendered(path)
}
onMounted(() => {
  if (item.value && !pdf.value) void nextTick(rendered)
})
async function download() {
  const current = item.value
  if (!current || current.access < 3) return
  try {
    const doc = (await readCatalog(s.data!)).find(
      (d) => d.libraryId === lib.value?.id && d.id === current.id,
    )
    if (!doc || route.path !== path || !item.value || item.value.access < 3) throw Error()
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([current.body], { type: 'text/plain;charset=utf-8' }))
    a.download = current.name + '.txt'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  } catch {
    void s.refresh(true)
    s.notify('资料不可用，请重新核对权限', true)
  }
}
function rename() {
  editing.value = true
  name.value = item.value!.name
  rev.value = lib.value!.revision
}
async function save() {
  if (await change(lib.value!, { op: 'rename', item: item.value!.id, name: name.value }, rev.value))
    editing.value = false
}
</script>
<template>
  <template v-if="!lib"><Article v-if="route.params.item" /><Directory v-else /></template>
  <div v-else class="kb">
    <LibraryHome v-if="route.path.endsWith('/home')" :library="lib" />
    <FolderPage v-else-if="route.params.folder || route.path.endsWith('/recycle')" :library="lib" />
    <AccessEditor v-else-if="route.path.endsWith('/permission')" class="inner" :library="lib" />
    <BasicSettings v-else-if="route.path.endsWith('/setting')" :library="lib" />
    <template v-else-if="item">
      <div class="tools fields">
        <button class="plain" aria-label="← 返回" @click="back">
          <ArrowLeft :size="16" />返回
        </button>
        <strong class="cut">{{ item.name }}</strong>
        <div class="push fields">
          <button v-if="item.access >= 3" class="action" @click="download">
            <Download />下载文本
          </button>
          <button v-if="item.access >= 4" class="action" @click="rename"><Pencil />重命名</button>
          <button v-if="item.access >= 5" class="action" @click="access = true">
            <ShieldCheck />权限
          </button>
        </div>
      </div>
      <div v-if="pdf" class="lab">
        <div class="view"><Pdf @ready="rendered" /></div>
      </div>
      <article v-else class="view stack">
        <h1 ref="heading" tabindex="-1">{{ item.name }}</h1>
        <span class="caption"
          >{{ lib.name }} · {{ item.kind === 'qa' ? '问答' : '文档' }} · {{ item.updated }}</span
        >
        <p>{{ item.body }}</p>
      </article>
      <AccessWindow
        v-if="access && item.access >= 5"
        :library="lib"
        :target="item"
        @close="access = false"
      />
      <SurfaceLayer v-if="editing && item.access >= 4" title="重命名" @close="editing = false"
        ><form class="stack" @submit.prevent="save">
          <input v-model="name" class="field" data-first aria-label="名称" />
          <p v-if="s.error" class="field-error">{{ s.notice }}</p>
          <button class="action solid">保存</button>
        </form></SurfaceLayer
      >
    </template>
    <Directory v-else />
  </div>
</template>
<style scoped>
.tools {
  border-bottom: 1px solid var(--line);
  padding: 12px 24px;
}
.tools strong {
  max-width: 36%;
}
article {
  max-width: 820px;
  overflow-wrap: anywhere;
}
article h1 {
  outline: none;
}
article p {
  font-size: 16px;
  line-height: 1.9;
}
</style>
