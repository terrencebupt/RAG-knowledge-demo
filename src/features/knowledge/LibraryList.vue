<script setup lang="ts">
import { computed, ref, watch, onBeforeUnmount } from 'vue'
import {
  Plus,
  Search,
  Star,
  Archive,
  Trash2,
  Layers,
  Folder,
  Tags,
  Database,
  Table2,
  BookOpen,
  ArrowDown,
  ArrowUp,
  HardDrive,
  Copy,
  RotateCcw,
  LibraryBig,
  UserRound,
} from 'lucide-vue-next'
import { useRouter } from 'vue-router'
import { tableHistory } from '../../app/pageHistory'
import { useSession } from '../../application/session'
import { types, members, type LibraryView } from '../../domain/knowledge'
import { capacity, useCopy, useFollowing } from './library'
import StatePanel from '../../ui/StatePanel.vue'
import ConfirmBox from '../../ui/ConfirmBox.vue'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
import Pager from './Pager.vue'
import MoreMenu from './MoreMenu.vue'
import Lifecycle from './Lifecycle.vue'
const router = useRouter(),
  s = useSession(),
  k = computed(() => s.data!.knowledge)
const scopes = ['全部知识库', '我的知识库', '已归档知识库', '回收站']
const icons = [LibraryBig, UserRound, Archive, Trash2]
const scope = ref(0),
  category = ref(''),
  type = ref(''),
  sort = ref('创建时间'),
  direction = ref(-1),
  name = ref(''),
  term = ref(''),
  page = ref(1)
const selected = ref<string[]>([]),
  draft = ref<string[]>([]),
  filter = ref(''),
  dialog = ref(''),
  newCategory = ref(''),
  issue = ref('')
const action = ref<{ lib: LibraryView; op: 'archive' | 'restore' | 'delete' }>()
const { removing, toggleFollow, unfollow, failure, dismiss } = useFollowing()
const { copy, fallback } = useCopy()
const cards = computed(() =>
  k.value.libraries
    .filter(
      (l) =>
        !l.personal &&
        !l.sample &&
        l.state === (scope.value === 3 ? '已删除' : scope.value === 2 ? '已归档' : '使用中') &&
        (scope.value !== 1 || l.owner === s.role) &&
        (!category.value || category.value === l.category) &&
        (!type.value || l.type === type.value) &&
        (!selected.value.length || l.tags.some((t) => selected.value.includes(t))) &&
        l.name.toLowerCase().includes(term.value.toLowerCase()),
    )
    .sort(
      (a, b) =>
        direction.value *
          (sort.value === '名称'
            ? a.name.localeCompare(b.name, 'zh-CN')
            : a.created.localeCompare(b.created)) || a.id.localeCompare(b.id),
    ),
)
const samples = computed(() => Array.from(new Map(s.data!.docs.map((d) => [d.libraryId, d.scope]))))
watch([scope, category, type, sort, direction, term, selected], () => (page.value = 1), {
  flush: 'sync',
})
function order(v: string) {
  direction.value = v === sort.value ? -direction.value : -1
  sort.value = v
}
function search() {
  term.value = name.value.trim()
  page.value = 1
}
function newGroup() {
  issue.value = ''
  newCategory.value = ''
  dialog.value = '新增一级分类'
}
function openTags() {
  draft.value = [...selected.value]
  filter.value = ''
  dialog.value = '标签'
}
function applyTags() {
  selected.value = draft.value
  dialog.value = ''
}
function clear() {
  name.value = term.value = category.value = type.value = ''
  selected.value = []
}
async function add() {
  if (await s.act({ kind: 'knowledge', command: { op: 'category', name: newCategory.value } })) {
    newCategory.value = ''
    dialog.value = ''
    issue.value = ''
  } else issue.value = s.notice
}
const space = ref<LibraryView>()
const cache = tableHistory('library-list')
if (cache.saved) {
  const prev = JSON.parse(cache.saved.term)
  scope.value = prev.scope
  category.value = prev.category
  type.value = prev.type
  sort.value = prev.sort
  direction.value = cache.saved.sort
  term.value = name.value = prev.term
  selected.value = prev.selected
  page.value = cache.saved.page
}
onBeforeUnmount(() =>
  cache.save({
    term: JSON.stringify({
      scope: scope.value,
      category: category.value,
      type: type.value,
      sort: sort.value,
      term: term.value,
      selected: selected.value,
    }),
    sort: direction.value,
    page: page.value,
    from: '',
    to: '',
    size: 24,
  }),
)
watch(
  () => k.value.accessRevision,
  () => {
    space.value = undefined
    action.value = undefined
  },
)
</script>
<template>
  <div class="kb view list">
    <header>
      <h1>知识库</h1>
      <p class="muted">在这里组织文档、问答和表格，让团队成员与数字员工可以检索和使用这些知识。</p>
    </header>
    <div class="columns">
      <aside>
        <div class="caption group-name">范围</div>
        <button
          v-for="(label, i) in scopes"
          :key="label"
          class="side"
          :class="{ on: i === scope }"
          @click="scope = i"
        >
          <component :is="icons[i]" :size="17" />{{ label }}
        </button>
        <div class="toolbar">
          <div class="divider">排序</div>
          <button
            v-for="key in ['创建时间', '名称']"
            :key="key"
            class="side"
            :class="{ on: sort === key }"
            :aria-label="key"
            :aria-pressed="sort === key"
            @click="order(key)"
          >
            <component :is="key === sort && direction === 1 ? ArrowUp : ArrowDown" :size="16" />
            {{ key === '名称' ? '名称排序' : key
            }}<small v-if="sort === key" class="push">{{
              direction === 1 ? '正序' : '倒序'
            }}</small>
          </button>
        </div>
        <div class="divider">类型</div>
        <div role="group" aria-label="知识库类型">
          <button
            v-for="(t, i) in ['', ...types]"
            :key="t"
            class="side"
            :class="{ on: type === t }"
            :aria-pressed="type === t"
            @click="type = t"
          >
            <component :is="[Layers, BookOpen, Database, Table2][i]" :size="16" />{{
              t || '全部类型'
            }}
          </button>
        </div>
        <div class="line divider">
          <span>分类</span
          ><button
            v-if="s.role === 'a'"
            class="icon-btn"
            aria-label="新增一级分类"
            title="新增一级分类"
            @click="newGroup"
          >
            <Plus />
          </button>
        </div>
        <button class="side" :class="{ on: !category }" @click="category = ''">
          <Layers :size="16" />全部分类
        </button>
        <button
          v-for="c in k.categories"
          :key="c"
          class="side"
          :class="{ on: category === c }"
          @click="category = c"
        >
          <Folder :size="16" /><span class="cut">{{ c }}</span>
        </button>
        <p v-if="!k.categories.length" class="empty caption">暂无分类</p>
        <template v-if="samples.length"
          ><div class="divider">首页样例</div>
          <RouterLink
            v-for="[id, label] in samples"
            :key="id"
            class="side"
            :to="'/knowledge/' + id + '/home'"
            ><BookOpen :size="16" />{{ label }}</RouterLink
          ></template
        >
      </aside>
      <section class="resources">
        <div class="fields toolbar">
          <form class="query" @submit.prevent="search">
            <button class="icon-btn" aria-label="查询知识库"><Search /></button
            ><input
              type="search"
              v-model="name"
              placeholder="搜索知识库名称"
              aria-label="搜索知识库名称"
              @search="search"
            />
          </form>
          <button class="action push" @click="openTags">
            <Tags />标签{{ selected.length ? ' (' + selected.length + ')' : '' }}
          </button>
          <RouterLink v-if="s.role === 'a'" class="action primary" to="/knowledge/create"
            ><Plus />创建知识库</RouterLink
          >
        </div>
        <div class="grid">
          <div class="card" v-for="l in cards.slice((page - 1) * 24, page * 24)" :key="l.id">
            <div class="fields head">
              <span class="badge" :class="'tone' + types.indexOf(l.type)"
                ><component :is="[BookOpen, Database, Table2][types.indexOf(l.type)]" :size="20"
              /></span>
              <RouterLink
                v-if="l.state === '使用中'"
                :to="'/knowledge/' + l.id + '/home'"
                class="title cut"
                :title="l.name"
                >{{ l.name }}</RouterLink><strong v-else class="title cut">{{ l.name }}</strong>
              <button
                v-if="l.state === '使用中'"
                class="icon-btn"
                :aria-label="(l.followed ? '取消关注 ' : '关注 ') + l.name"
                @click="toggleFollow(l)"
              >
                <Star :class="{ star: l.followed }" />
              </button>
              <MoreMenu :label="l.name">
                <button v-if="l.state === '使用中'" @click="toggleFollow(l)">
                  {{ l.followed ? '取消关注' : '关注' }}
                </button>
                <button @click="copy(l.id)"><Copy :size="15" />复制 ID</button>
                <template v-if="l.level >= 5">
                  <template v-if="l.state === '使用中'"
                    ><button @click="router.push('/knowledge/' + l.id + '/setting')">
                      编辑资料</button
                    ><button @click="action = { lib: l, op: 'archive' }">归档</button
                    ><button class="danger" @click="action = { lib: l, op: 'delete' }">
                      删除
                    </button></template
                  >
                  <button v-else @click="action = { lib: l, op: 'restore' }">
                    <RotateCcw :size="15" />恢复
                  </button>
                </template>
              </MoreMenu>
            </div>
            <div class="fields">
              <span v-if="l.followed" class="followed">已关注</span
              ><span class="tag-small">{{ l.type }}</span
              ><span class="caption cut">{{ l.config?.embedding ?? '本地数据源' }}</span>
            </div>
            <div class="caption cut">
              {{ members[(l.creator ?? l.owner) as keyof typeof members] }} 创建于
              {{ l.created.slice(0, 10) }}
            </div>
            <div class="line foot">
              <span class="caption cut">{{
                l.task
                  ? '同步中'
                  : l.tags
                      .map((t) => s.data!.catalog.tags.find((x) => x.value === t)?.name ?? t)
                      .join(' · ') ||
                    l.category ||
                    '未分类'
              }}</span><button class="plain" @click="space = l">
                <HardDrive :size="14" />{{ capacity(l) }}
              </button>
            </div>
          </div>
        </div>
        <StatePanel v-if="!cards.length" text="没有匹配的知识库"
          ><button class="text-action" @click="clear">清空筛选</button></StatePanel
        >
        <Pager v-model="page" :total="cards.length" :size="24" />
      </section>
    </div>
    <SurfaceLayer v-if="dialog === '标签'" title="标签" @close="dialog = ''"
      ><div class="stack">
        <input class="field" data-first placeholder="查找标签" v-model="filter" /><label
          v-for="t in s.data!.catalog.tags.filter(
            (t) => t.enabled && (t.name + t.value).includes(filter.trim()),
          )"
          :key="t.value"
          ><input type="checkbox" v-model="draft" :value="t.value" /> {{ t.name }}</label
        >
      </div>
      <template #actions
        ><button class="action" @click="draft = []">清空</button
        ><button class="action" @click="dialog = ''">取消</button
        ><button class="action solid" @click="applyTags">查询</button></template
      >
    </SurfaceLayer>
    <SurfaceLayer v-else-if="dialog" :title="dialog" @close="dialog = ''">
      <form class="stack" @submit.prevent="add">
        <input
          class="field"
          data-first
          aria-label="分类名称"
          placeholder="分类名称"
          v-model="newCategory"
          @input="issue = ''"
        />
        <p role="alert" v-if="issue" class="field-error">{{ issue }}</p>
        <div class="actions">
          <button type="button" class="action" @click="dialog = ''">取消</button
          ><button class="action solid" :disabled="s.busy">保存</button>
        </div>
      </form>
    </SurfaceLayer>
    <SurfaceLayer v-if="space" title="知识库容量" @close="space = undefined"
      ><div class="stack">
        <b>{{ space.name }}</b>
        <p>本地样例用量　{{ capacity(space) }}</p>
        <p class="muted">归档和回收区中的文件仍占用容量。</p>
      </div></SurfaceLayer
    >
    <SurfaceLayer v-if="fallback" title="请手动复制 ID" @close="fallback = ''"
      ><input
        class="field"
        :value="fallback"
        readonly
        @focus="($event.target as HTMLInputElement).select()"
        data-first
    /></SurfaceLayer>
    <Lifecycle v-if="action" :library="action.lib" :op="action.op" @close="action = undefined" />
  </div>
  <ConfirmBox
    v-if="removing"
    title="取消关注"
    accept="确认取消"
    @close="dismiss"
    @confirm="unfollow"
  >
    <p>确认取消关注「{{ removing.name }}」？</p>
    <p class="field-error" role="alert" v-if="failure">{{ failure }}</p>
  </ConfirmBox>
</template>
<style scoped>
.list {
  padding: 18px 0 30px;
}
header {
  height: 74px;
}
header p {
  margin-top: 4px;
  font-size: 13px;
}
.columns {
  display: grid;
  grid-template-columns: 220px minmax(0, 1fr);
  gap: 24px;
}
aside {
  padding-right: 12px;
  border-right: 1px solid var(--line);
}
.side {
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 0 13px;
  width: 100%;
  height: 32px;
  border-radius: 9px;
  color: var(--secondary);
  margin-bottom: 3px;
}
.side:hover {
  background: var(--aside);
}
.side.on {
  background: var(--tint);
  color: var(--kb-accent);
  font-weight: 500;
}
.divider {
  margin: 10px 0 6px;
  border-top: 1px solid var(--line);
  padding: 9px 9px 0;
  color: var(--muted);
  font-size: 13px;
}
.empty {
  text-align: center;
  padding: 16px;
}
.group-name {
  padding: 0 9px 6px;
}
.followed {
  color: #885709;
  background: #fff6dd;
  padding: 2px 5px;
  border-radius: 5px;
  font-size: 12px;
  white-space: nowrap;
}
.resources .toolbar {
  min-height: 37px;
  margin-bottom: 24px;
}
.query {
  display: flex;
  align-items: center;
  border: 1px solid var(--line);
  border-radius: 9px;
  padding: 1px 5px;
  width: 234px;
}
.query input {
  font-size: 13px;
  min-width: 0;
  flex: 1;
  border: 0;
  outline: none;
}
.query:focus-within {
  border-color: var(--focus);
}
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(285px, 100%), 1fr));
  gap: 16px;
  margin-bottom: 24px;
}
.card {
  border: 1px solid var(--line);
  border-radius: 14px;
  padding: 18px;
  min-width: 0;
  height: 187px;
  display: flex;
  flex-direction: column;
  gap: 13px;
}
.card:hover {
  box-shadow: 0 4px 15px #1529580b;
  border-color: #cdd6eb;
}
.title {
  font-size: 16px;
  font-weight: 600;
  flex: 1;
}
.title:hover {
  color: var(--kb-accent);
}
.head {
  flex-wrap: nowrap !important;
  gap: 4px !important;
}
.head .icon-btn {
  width: 26px;
}
.badge {
  display: grid;
  place-items: center;
  flex: none;
  width: 35px;
  height: 35px;
  border-radius: 10px;
  color: #345bd1;
  background: #ecf2ff;
  margin-right: 6px;
}
.tone1 {
  background: #fff1e4;
  color: #ae6521;
}
.tone2 {
  background: #e3f7ef;
  color: #108060;
}
.star {
  color: #e5a329;
  fill: currentColor;
}
.foot {
  margin-top: auto;
  border-top: 1px solid var(--line);
  padding-top: 11px;
}
.foot button {
  font-size: 12px;
  white-space: nowrap;
}
</style>
