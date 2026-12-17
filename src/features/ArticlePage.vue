<script setup lang="ts">
import { defineAsyncComponent, onMounted, onBeforeUnmount, nextTick, ref, shallowRef } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeft, FolderOpen } from 'lucide-vue-next'
import { loadArticle } from '../application/articles'
import { StaleSessionError } from '../application/service'
import { useSession } from '../application/session'
import { useSearchHistory } from '../app/searchHistory'
import StatePanel from '../ui/StatePanel.vue'
const Pdf = defineAsyncComponent(() => import('./PdfPage.vue'))
const session = useSession(),
  route = useRoute(),
  router = useRouter(),
  search = useSearchHistory()
const { path } = route,
  library = String(route.params.library),
  id = String(route.params.item)
const pdf = library === 'A' && id === 'X'
const article = shallowRef<Awaited<ReturnType<typeof loadArticle>>>()
const state = ref<'loading' | 'error' | 'denied' | 'ready'>('loading')
const heading = ref<HTMLElement>(),
  backButton = ref<HTMLElement>()
let request: AbortController | undefined
function back() {
  if (history.state?.back) router.back()
  else router.replace('/knowledge/' + encodeURIComponent(library) + '/0/folder')
}
async function read() {
  request?.abort()
  const current = (request = new AbortController())
  state.value = 'loading'
  try {
    const result = await loadArticle(session.data!, library, id, current.signal)
    if (current.signal.aborted) return
    article.value = result
    state.value = result ? 'ready' : 'denied'
  } catch (error) {
    if (current.signal.aborted) return
    state.value = 'error'
    if (error instanceof StaleSessionError) void session.refresh(true)
  }
  await nextTick()
  if (current.signal.aborted) return
  if (state.value === 'ready' && heading.value) {
    heading.value.focus({ preventScroll: true })
    search.rendered(path)
  } else backButton.value?.focus({ preventScroll: true })
}
onMounted(() => {
  if (!pdf) void read()
})
onBeforeUnmount(() => request?.abort())
</script>
<template>
  <div v-if="pdf" class="lab">
    <div class="view"><Pdf /></div>
  </div>
  <div v-else class="reading view">
    <button ref="backButton" aria-label="← 返回" class="back" @click="back">
      <ArrowLeft :size="16" />返回
    </button>
    <article v-if="state === 'ready' && article">
      <h1 ref="heading" tabindex="-1">{{ article.title }}</h1>
      <p class="source"><FolderOpen :size="15" />{{ article.scope }}</p>
      <div class="body">{{ article.body }}</div>
    </article>
    <StatePanel v-else-if="state === 'error'" state="error" text="文章暂时无法打开"
      ><button class="action" @click="read">重试</button></StatePanel
    >
    <StatePanel v-else-if="state === 'denied'" state="denied" text="资料暂不可访问" />
    <StatePanel v-else state="loading" text="正在打开文章…" />
  </div>
</template>
<style scoped>
.reading {
  max-width: 820px;
  overflow-wrap: anywhere;
}
.back,
.source {
  display: flex;
  align-items: center;
  gap: 7px;
  color: var(--muted);
}
.back:hover {
  color: var(--ink);
}
h1 {
  margin: 36px 0 12px;
  outline: none;
}
.source {
  font-size: 13px;
  border-bottom: 1px solid var(--line);
  padding-bottom: 22px;
}
.body {
  padding: 26px 0 64px;
  white-space: pre-wrap;
  font-size: 16px;
  line-height: 1.95;
}
</style>
