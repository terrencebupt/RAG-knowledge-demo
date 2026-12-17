<script setup lang="ts">
import { ref, shallowRef, computed, nextTick, watch, onBeforeUnmount } from 'vue'
import { useRoute } from 'vue-router'
import { Search, FileText, X, Clock3, ArrowDown, ArrowUp, CornerDownLeft } from 'lucide-vue-next'
import { StaleSessionError } from '../application/service'
import { useSession } from '../application/session'
import { searchArticles } from '../application/articles'
import { searchInput } from '../domain/search'
import type { ArticleSummary } from '../domain/model'
import { docPath } from './navigation'
import { useSearchHistory, type SearchPosition } from './searchHistory'
import SurfaceLayer from '../ui/SurfaceLayer.vue'
const session = useSession(),
  route = useRoute(),
  history = useSearchHistory()
const { recent } = history
const show = ref(false),
  active = ref(0),
  blocked = ref(false)
const field = ref(searchInput(''))
const term = computed(() => field.value.value)
const state = ref<'idle' | 'loading' | 'done' | 'error'>('idle')
const matches = shallowRef<ArticleSummary[]>([])
const input = ref<HTMLInputElement>(),
  list = ref<HTMLElement>()
const shortcut = /Mac/.test(navigator.platform) ? '⌘' : 'Ctrl'
let timer: number,
  revision = 0,
  composing = false,
  navigating = false
function invalidate() {
  revision++
  clearTimeout(timer)
  blocked.value = false
  matches.value = []
  active.value = 0
  state.value = 'idle'
}
function close() {
  invalidate()
  composing = false
  show.value = false
  field.value = searchInput('')
}
watch(
  [
    () => route.fullPath,
    () => session.data?.knowledge.accessRevision + '-' + session.data?.boundary,
  ],
  close,
)
onBeforeUnmount(invalidate)
function highlight(index: number) {
  active.value = Math.max(0, Math.min(index, matches.value.length - 1))
  void nextTick(() =>
    list.value?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }),
  )
}
function change(value: string, delay = 200, restore?: SearchPosition) {
  invalidate()
  field.value = searchInput(value)
  if (input.value && input.value.value !== term.value) input.value.value = term.value
  if (list.value) list.value.scrollTop = 0
  const query = term.value.trim()
  if (!query) return
  const request = revision,
    snapshot = session.data!
  state.value = 'loading'
  timer = window.setTimeout(async () => {
    try {
      const rows = await searchArticles(snapshot, query)
      if (request !== revision) return
      matches.value = rows
      state.value = 'done'
      await nextTick()
      if (request !== revision) return
      const index = restore ? rows.findIndex((d) => docPath(d) === restore.path) : 0
      if (list.value && restore && index >= 0) list.value.scrollTop = restore.scroll
      highlight(index)
    } catch (error) {
      if (request !== revision) return
      state.value = 'error'
      if (error instanceof StaleSessionError) void session.refresh(true)
    }
  }, delay)
}
function open() {
  if (!show.value) {
    show.value = true
    const restore = history.take()
    if (restore) change(restore.term, 0, restore)
  }
  void nextTick(() => input.value?.focus())
}
defineExpose({ open })
async function choose(i: number, newTab = false) {
  const item = matches.value[i]
  if (!item || composing || navigating) return
  highlight(i)
  const position = { path: docPath(item), term: term.value, scroll: list.value?.scrollTop ?? 0 }
  if (newTab) {
    blocked.value = !history.newTab(position)
    return
  }
  navigating = true
  try {
    await history.navigate(position)
    close()
  } finally {
    navigating = false
  }
}
function selectTerm(v: string) {
  change(v, 0)
  input.value?.focus()
}
function startComposition() {
  composing = true
  invalidate()
}
function finishComposition() {
  composing = false
  change(input.value!.value)
}
function keys(e: KeyboardEvent) {
  if (composing || e.isComposing || e.keyCode === 229) {
    e.stopPropagation()
    return
  }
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
        aria-autocomplete="list"
        autocomplete="off"
        spellcheck="false"
        aria-controls="hits"
        :aria-expanded="!!matches.length"
        :aria-activedescendant="matches.length ? 'hit' + active : undefined"
        placeholder="搜索知识库文章…"
        aria-label="搜索知识库文章"
        :value="term"
        @compositionstart="startComposition"
        @compositionend="finishComposition"
        @input="!composing && change(input!.value)"
        @keydown="keys"
      />
      <button v-if="term" aria-label="清空搜索" class="icon-btn" @click="selectTerm('')">
        <X />
      </button>
      <small>{{ field.count }}/100</small>
    </div>
    <p v-if="field.limited || blocked" role="alert" class="field-error">
      {{ blocked ? '未能打开新标签页，请按回车在当前页打开' : '最多输入 100 个字符' }}
    </p>
    <div ref="list" class="hits">
      <div v-if="state === 'error'" class="hint" role="alert">
        暂时无法读取演示文章<button class="action" @click="selectTerm(term)">重试</button>
      </div>
      <div v-else-if="state === 'loading'" class="hint" role="status">搜索中</div>
      <p v-else-if="matches.length" class="summary" role="status">
        文章 · {{ matches.length }} 条匹配
      </p>
      <div v-else-if="state === 'done'" class="hint miss" role="status">
        <b>未找到相关文章</b><span>没有与「{{ term.trim() }}」匹配的结果，换个关键词试试</span>
      </div>
      <div v-else-if="recent.length" class="history fields">
        <Clock3 :size="15" />最近搜索
        <button v-for="word in recent" :key="word" class="action" @click="selectTerm(word)">
          {{ word }}
        </button>
      </div>
      <div v-else class="hint">输入关键词，搜索全部知识库文章</div>
      <div id="hits" role="listbox" aria-label="搜索结果" v-show="matches.length">
        <button
          v-for="(doc, i) in matches"
          :id="'hit' + i"
          :key="docPath(doc)"
          role="option"
          tabindex="-1"
          class="hit"
          :aria-selected="active === i"
          @mousedown.prevent
          @click="choose(i)"
        >
          <b>{{ doc.title }}</b>
          <small><FileText :size="14" />{{ doc.scope }}</small>
          <span>{{ doc.text }}</span>
        </button>
      </div>
    </div>
    <footer>
      <span><ArrowUp /><ArrowDown />导航</span><span><CornerDownLeft />打开</span
      ><span>{{ shortcut }} <CornerDownLeft />新标签页</span>
    </footer>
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
  color: var(--muted);
}
input {
  min-width: 0;
  flex: 1;
  outline: none;
  border: 0;
  color: var(--ink);
  font: var(--normal);
  padding: 0;
  background: transparent;
}
input::placeholder {
  color: var(--muted);
}
small,
footer,
.hint,
.history,
.summary {
  color: var(--muted);
}
.query small,
.summary {
  font: var(--caption);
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
  min-height: 114.6px;
  padding: 16px 24px;
  text-align: center;
  overflow-wrap: anywhere;
}
.miss {
  min-height: 156px;
}
.miss b {
  color: var(--ink);
  font-weight: 500;
}
.summary {
  padding: 8px 18px;
  border-bottom: 1px solid var(--line);
}
.hit {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
  padding: 22px 24px;
  width: 100%;
  text-align: left;
  overflow-wrap: anywhere;
  border-bottom: 1px solid var(--line);
}
.hit b {
  font-size: 15px;
  line-height: 22px;
  font-weight: 500;
}
.hit small {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
}
.hit span {
  color: var(--secondary);
  line-height: 22px;
  margin-top: 4px;
}
.hit:hover {
  background: var(--aside);
}
.hit[aria-selected='true'] {
  background: var(--subtle);
}
footer,
footer span {
  display: flex;
  align-items: center;
  gap: 5px;
}
footer {
  flex: none;
  height: 41px;
  gap: 24px;
  padding: 0 18px;
  font-size: 11px;
  border-top: 1px solid var(--line);
}
footer svg {
  width: 13px;
  height: 13px;
}
.history {
  padding: 26px 18px;
}
.history button {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  display: block;
}
.field-error {
  padding: 8px 19px;
}
</style>
