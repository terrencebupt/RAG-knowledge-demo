<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import {
  BookOpen,
  CheckCheck,
  ChevronRight,
  Clock3,
  FileText,
  FileSpreadsheet,
  Star,
  History,
  MessageSquareText,
  Blocks,
  Flame,
  FolderOpen,
  Library,
  Inbox,
  Home,
  Database,
  Bot,
  ArrowUpRight,
} from 'lucide-vue-next'
import { usePath } from '../agent/shared'
import { canEnter } from '../../app/navigation'
import { useSession } from '../../application/session'
import { type Tile } from '../../domain/workbench'
import { person, type BoardTools, type Section } from './board'
const props = defineProps<{ tile?: Tile; tools: BoardTools; preview?: boolean }>()
const session = useSession()
const kind = computed<Section>(() => props.tile?.kind ?? '我的待办')
const icons = {
  我的待办: CheckCheck,
  我的关注: Star,
  最近访问: Clock3,
  动态: History,
  我的收藏: BookOpen,
  快捷入口: Blocks,
  推荐知识库: Library,
  热门应用: Bot,
  热门文档: Flame,
}
const category = computed(() => ['我的待办', '我的关注', '最近访问', '动态'].indexOf(kind.value))
const doc = ref(props.tile?.defaultType === 'doc')
watch(
  () => props.tile?.defaultType,
  (v) => (doc.value = v === 'doc'),
)
const limit = computed(() =>
  !props.tile
    ? 4
    : props.preview
      ? Math.min(props.tile.limit, kind.value === '动态' ? 5 : 50)
      : props.tile.shown,
)
const rows = computed(() =>
  props.tools.list(kind.value, doc.value).slice(0, Math.max(0, limit.value)),
)
const shortcut = computed(() =>
  kind.value === '快捷入口'
    ? props.tools.shortcuts.value
    : session.data && canEnter(session.role, '/agent', session.data?.rights)
      ? session.data.agents
          .filter((a) => a.display)
          .sort((a, b) => b.uses - a.uses || a.id.localeCompare(b.id))
          .slice(0, limit.value)
          .map((a) => ({ title: a.display!.name, path: usePath(a.id, a.kind) }))
      : [],
)
const empty = computed(() =>
  kind.value === '我的待办'
    ? '暂无待办任务'
    : kind.value === '我的关注'
      ? doc.value
        ? '暂无关注文档'
        : '暂无关注知识库'
      : kind.value === '我的收藏'
        ? '暂无收藏文档'
        : kind.value === '快捷入口'
          ? '暂无可用入口'
          : '暂无' + kind.value,
)
const isSpace = computed(
  () => kind.value === '推荐知识库' || (kind.value === '我的关注' && !doc.value),
)
</script>
<template>
  <section class="wb-block" :data-kind="kind" :class="{ mini: preview }">
    <header>
      <span class="glyph"><component :is="icons[kind]" :size="17" /></span>
      <h2>
        <RouterLink v-if="!preview && category >= 0" :to="tools.path(category)">{{
          tile?.title ?? kind
        }}</RouterLink><template v-else>{{ tile?.title ?? kind }}</template>
      </h2>
      <div class="switch" v-if="kind === '我的关注'">
        <button :aria-pressed="doc" @click="doc = true">文档</button
        ><button :aria-pressed="!doc" @click="doc = false">知识库</button>
      </div>
      <RouterLink class="all" v-if="!preview && category >= 0" :to="tools.path(category)"
        >全部<ChevronRight :size="14"
      /></RouterLink>
    </header>
    <template v-if="kind === '快捷入口' || kind === '热门应用'">
      <div class="links" v-if="shortcut.length">
        <RouterLink v-for="(it, j) in shortcut" :key="it.path" :to="it.path"
          ><component :is="kind === '热门应用' ? Bot : [Home, Database, Bot][j]" :size="20" />{{
            it.title
          }}<ArrowUpRight :size="15"
        /></RouterLink>
      </div>
      <div class="blank" v-else><FolderOpen />{{ empty }}</div>
    </template>
    <div class="blank" v-else-if="!rows.length">
      <span><Inbox :size="29" :stroke-width="1.45" /></span>{{ empty }}
    </div>
    <template v-else>
      <div
        v-for="r in rows"
        :key="r.event ?? r.key"
        class="wb-row"
        :class="{ event: kind === '动态', space: isSpace }"
      >
        <div v-if="kind === '动态'" class="avatar">{{ r.actor }}</div>
        <span class="book" v-else-if="isSpace"><Library :size="21" /></span>
        <span class="file" v-else
          ><component
            :is="
              r.task
                ? CheckCheck
                : r.item?.kind === 'qa'
                  ? MessageSquareText
                  : r.item?.versions?.at(-1)?.format === 'xlsx'
                    ? FileSpreadsheet
                    : FileText
            "
            :size="16"
            :class="{ pdf: r.pdf }"
        /></span>
        <div class="subject">
          <small v-if="r.event">{{ r.actor }}　{{ r.action }}了文档</small>
          <button class="row-title" :title="r.title" @click="tools.open(r)">{{ r.title }}</button>
          <small v-if="isSpace"
            >创建人　{{ person(r.author)
            }}<template v-if="r.at">　·　关注于 {{ r.at.slice(0, 16) }}</template></small
          >
        </div>
        <template v-if="!isSpace">
          <span class="scope">{{ r.task ? '发起人 · ' + person(r.author) : r.scope }}</span>
          <time>{{ kind === '热门文档' ? r.item?.views + ' 次阅读' : r.at.slice(0, 16) }}</time>
        </template>
        <button
          class="off"
          v-if="!preview && ['我的关注', '我的收藏'].includes(kind)"
          @click="tools.confirm(r, kind === '我的收藏')"
        >
          {{ kind === '我的收藏' ? '取消收藏' : '取消关注' }}
        </button>
      </div>
    </template>
  </section>
</template>
<style scoped>
.wb-block {
  --box-bg: var(--paper);
  --box-outline: var(--line);
  --box-gap: 20px;
  min-width: 0;
  padding: 0 var(--box-gap) 12px;
  background: var(--box-bg);
  border: 1px solid var(--box-outline);
  border-radius: 14px;
  container-type: inline-size;
  min-height: 210px;
}
.wb-block[data-kind='我的待办'] {
  min-height: 253px;
}
.wb-block[data-kind='我的关注'],
.wb-block[data-kind='最近访问'] {
  min-height: 288px;
}
.wb-block[data-kind='动态'] {
  min-height: 406px;
  padding-bottom: 0;
}
.wb-block header,
.wb-row,
.all,
.links,
.links a {
  display: flex;
  align-items: center;
  gap: 10px;
}
.wb-block header {
  height: 48px;
}
.glyph {
  display: grid;
  place-items: center;
  color: var(--accent);
}
.wb-block h2 {
  font-size: 16px;
  font-weight: 600;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  margin: 0;
}
.all,
.off {
  color: var(--secondary);
  font-size: 13px;
  white-space: nowrap;
}
.all {
  margin-left: auto;
  gap: 3px;
}
.all:hover,
.row-title:hover,
.off:hover,
h2 a:hover {
  color: var(--accent);
}
.switch {
  display: flex;
  margin-left: 7px;
  border-radius: 8px;
  padding: 3px;
  background: var(--subtle);
  flex: none;
}
.switch button {
  color: var(--muted);
  font-size: 13px;
  padding: 2px 12px;
  border-radius: 6px;
}
.switch [aria-pressed='true'] {
  background: white;
  color: var(--ink);
  font-weight: 500;
  box-shadow: 0 1px 3px #0001;
}
.blank {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  color: var(--muted);
  min-height: 180px;
}
.blank span {
  display: grid;
  place-items: center;
  color: #8596bd;
  background: #f1f5ff;
  width: 54px;
  height: 54px;
  border-radius: 18px;
}
.wb-row {
  min-height: 40px;
  gap: 12px;
}
.wb-row:not(.event, .space):hover {
  background: var(--aside);
  border-radius: 6px;
}
.subject {
  flex: 1;
  min-width: 0;
}
.row-title,
.subject small,
.scope {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  display: block;
}
.row-title {
  width: 100%;
  text-align: left;
  line-height: 20px;
}
.wb-row small,
.wb-row time,
.scope {
  font: var(--caption);
  color: var(--muted);
}
.wb-row time {
  text-align: right;
  width: 126px;
}
.scope {
  width: 89px;
}
.wb-row.space {
  min-height: 76px;
  padding: 12px 16px;
  margin: 12px 0 0;
  background: var(--aside);
  border-radius: 10px;
}
.space .row-title {
  font-weight: 500;
  margin-bottom: 5px;
}
.book,
.avatar {
  flex: none;
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  border-radius: 10px;
  background: #e8efff;
  color: var(--accent);
}
.avatar {
  border-radius: 50%;
  font-size: 13px;
  width: 32px;
  height: 32px;
}
.file {
  color: #6682bd;
}
.pdf {
  color: #d75757;
}
.event {
  min-height: 71px;
}
.event + .event {
  border-top: 1px solid var(--line);
}
.event small {
  margin-bottom: 4px;
}
.links {
  flex-wrap: wrap;
  padding-top: 10px;
}
.links a {
  padding: 14px;
  border-radius: 10px;
  background: var(--aside);
  color: var(--accent);
}
.mini,
.mini[data-kind] {
  min-height: 0;
  padding: 0 14px 8px;
  border-color: transparent;
}
.mini .blank {
  min-height: 90px;
}
.mini .event {
  min-height: 56px;
}
@container (max-width:560px) {
  .scope {
    display: none;
  }
  .wb-row time {
    width: auto;
  }
  .switch button {
    padding-inline: 6px;
  }
}
@container (max-width:380px) {
  .wb-row time,
  .glyph {
    display: none;
  }
  .wb-block header {
    gap: 4px;
  }
  .switch {
    margin-left: 0;
  }
  .space .book {
    display: none;
  }
}
</style>
