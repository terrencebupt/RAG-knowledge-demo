<script setup lang="ts">
import { ref, computed, nextTick, watch, onBeforeUnmount } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { Search, FileText, X } from 'lucide-vue-next'
import { useSession } from '../application/session'
import { docPath } from './navigation'
import SurfaceLayer from '../ui/SurfaceLayer.vue'
const s = useSession(),
  router = useRouter(),
  route = useRoute()
const show = ref(false),
  term = ref(''),
  ready = ref(''),
  active = ref(0),
  typing = ref(false),
  limit = ref(false)
const input = ref<HTMLInputElement>(),
  list = ref<HTMLElement>()
const recent = ref<string[]>([])
const segmenter = new Intl.Segmenter('zh', { granularity: 'grapheme' })
const characters = (v: string) => Array.from(segmenter.segment(v), (c) => c.segment)
const shortcut = /Mac/.test(navigator.platform) ? '⌘' : 'Ctrl'
const count = computed(() => characters(term.value).length)
const loading = ref(false)
const matches = computed(() =>
  ready.value
    ? (s.data?.docs.filter((d) =>
        [d.title, d.text].some((t) => t.toLowerCase().includes(ready.value.toLowerCase())),
      ) ?? [])
    : [],
)
let timer: number, restore: { position: string; term: string; id: string } | undefined
function close() {
  clearTimeout(timer)
  blocked.value = false
  show.value = false
  term.value = ''
  ready.value = ''
  loading.value = false
  limit.value = false
  typing.value = false
}
watch(() => route.fullPath, close)
watch(
  () => s.data?.authRevision,
  () => {
    close()
    restore = undefined
    recent.value = []
  },
)
onBeforeUnmount(() => clearTimeout(timer))
function highlight(i: number) {
  active.value = Math.max(0, Math.min(i, matches.value.length - 1))
  void nextTick(() =>
    list.value?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }),
  )
}
function change(value: string, delay = 200, id?: string) {
  clearTimeout(timer)
  blocked.value = false
  const chars = characters(value)
  limit.value = chars.length > 100
  term.value = chars.slice(0, 100).join('')
  if (input.value) input.value.value = term.value
  ready.value = ''
  active.value = 0
  loading.value = !!term.value.trim()
  if (!loading.value) return
  timer = window.setTimeout(() => {
    loading.value = false
    ready.value = term.value.trim()
    highlight(matches.value.findIndex((d) => d.id === id))
  }, delay)
}
function open() {
  if (!show.value) {
    show.value = true
    if (restore?.position === history.state.aisEntry) change(restore!.term, 0, restore!.id)
    restore = undefined
  }
  nextTick(() => input.value?.focus())
}
defineExpose({ open })
async function choose(i: number, newTab = false) {
  const item = matches.value[i]
  if (!item || loading.value || typing.value) return
  highlight(i)
  const path = docPath(item),
    word = term.value.trim()
  if (newTab) {
    const win = window.open('about:blank', '_blank')
    if (!win) {
      blocked.value = true
      return
    }
    win.sessionStorage.setItem('ais.role', s.role)
    win.opener = null
    win.location.replace(path)
  } else {
    restore = { position: history.state.aisEntry, term: term.value, id: item.id }
    const failed = await router.push(path)
    if (failed) {
      restore = undefined
      close()
      return
    }
  }
  recent.value = [
    word,
    ...recent.value.filter((v) => v.toLowerCase() !== word.toLowerCase()),
  ].slice(0, 5)
}
const blocked = ref(false)
function selectTerm(v: string) {
  change(v, 0)
  input.value?.focus()
}
function finish() {
  typing.value = false
  change(input.value!.value)
}
function keys(e: KeyboardEvent) {
  if (typing.value || e.isComposing) return
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault()
    highlight(active.value + (e.key === 'ArrowDown' ? 1 : -1))
  }
  if (e.key === 'Enter') {
    e.preventDefault()
    if (!e.repeat) void choose(active.value, e.ctrlKey || e.metaKey)
  }
}
</script>
<template>
  <SurfaceLayer v-if="show" mode="search" title="全局知识库搜索" :width="680" @close="close">
    <div class="query">
      <Search :size="19" />
      <input
        ref="input"
        data-first
        role="combobox"
        aria-controls="hits"
        :aria-expanded="!!matches.length"
        :aria-activedescendant="matches.length ? 'hit' + active : undefined"
        placeholder="搜索知识库文章…"
        aria-label="搜索知识库文章"
        :value="term"
        @compositionstart="typing = true"
        @compositionend="finish"
        @input="!typing && change(input!.value)"
        @keydown="keys"
      />
      <button v-if="term" aria-label="清空搜索" class="icon-btn" @click="selectTerm('')">
        <X /></button
      ><small>{{ count }}/100</small>
    </div>
    <p v-if="limit || blocked" role="alert" class="field-error">
      {{ limit ? '最多输入 100 个字符' : '未能打开新标签页，请按回车在当前页打开' }}
    </p>
    <div ref="list" id="hits" class="hits" role="listbox" aria-label="搜索结果">
      <div v-if="loading" class="hint">搜索中</div>
      <template v-else-if="matches.length">
        <p class="summary" aria-live="polite">文章 · {{ matches.length }} 条匹配</p>
        <button
          v-for="(doc, i) in matches"
          :id="'hit' + i"
          :key="doc.id"
          role="option"
          tabindex="-1"
          class="hit"
          :aria-selected="active === i"
          @click="choose(i)"
        >
          <FileText :size="18" /><span
            ><b>{{ doc.title }}</b
            ><small>{{ doc.scope }}</small
            ><span>{{ doc.text }}</span></span
          >
        </button>
      </template>
      <div v-else-if="ready" class="hint miss">
        <b>未找到相关文章</b><span>没有与「{{ ready }}」匹配的结果，换个关键词试试</span>
      </div>
      <div v-else-if="recent.length" class="history fields">
        最近搜索<button v-for="v in recent" :key="v" class="action" @click="selectTerm(v)">
          {{ v }}
        </button>
      </div>
      <div v-else class="hint">
        <Search :size="26" :stroke-width="1.4" />输入关键词，搜索全部知识库文章
      </div>
    </div>
    <footer>↑ ↓　导航　　 ⏎　打开　　 {{ shortcut }} ⏎　新标签页</footer>
  </SurfaceLayer>
</template>
<style scoped>
.query {
  display: flex;
  flex: none;
  align-items: center;
  height: 53px;
  gap: 10px;
  padding: 0 19px;
  border-bottom: 1px solid var(--line);
}
input {
  min-width: 0;
  flex: 1;
  outline: none;
  border: 0;
  font-size: 15px;
}
small,
footer,
.hint,
.history,
.summary {
  color: var(--muted);
}
.hits {
  overflow: auto;
  max-height: 60vh;
  overscroll-behavior: contain;
}
.hint {
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  gap: 10px;
  height: 115px;
  padding: 0 24px;
  text-align: center;
  overflow-wrap: anywhere;
}
.miss {
  height: 156px;
}
.miss b {
  color: var(--ink);
}
.summary {
  font: var(--caption);
  padding: 10px 20px 7px;
}
.hit {
  width: calc(100% - 16px);
  margin: 0 8px 4px;
  display: flex;
  gap: 10px;
  text-align: left;
  min-height: 103px;
  padding: 16px;
  border-radius: 10px;
  align-items: flex-start;
}
.hit[aria-selected='true'],
.hit:hover {
  background: var(--subtle);
}
.hit small {
  margin-left: 12px;
}
.hit span span {
  display: block;
  color: var(--secondary);
  margin-top: 10px;
}
footer {
  height: 41px;
  flex: none;
  display: flex;
  align-items: center;
  padding-left: 20px;
  font-size: 11px;
  border-top: 1px solid var(--line);
}
.history,
.field-error {
  padding: 24px;
}
.history button {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
