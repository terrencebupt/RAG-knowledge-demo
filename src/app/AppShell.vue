<script setup lang="ts">
import { computed, ref, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Bell, Search, ChevronsUpDown, ArrowLeft } from 'lucide-vue-next'
import { usePersonal } from '../features/personal/usePersonal'
import '../features/personal/personal.css'
import { useSession } from '../application/session'
import {
  admin,
  main,
  canEnter,
  groups,
  modules,
  modulePath,
  libraryNav,
  profile,
  docPath,
} from './navigation'
import { instancePath } from '../domain/workbench'
import { allows } from '../domain/flowAccess'
import { useLibrary } from '../features/knowledge/library'
import LibraryTree from '../features/knowledge/LibraryTree.vue'
import StatePanel from '../ui/StatePanel.vue'
import AccountMenu from './AccountMenu.vue'
import GlobalSearch from './GlobalSearch.vue'

import { provideSearchHistory } from './searchHistory'
import { provideTables } from './pageHistory'
provideTables()
const { t, en } = usePersonal()
const session = useSession(),
  route = useRoute(),
  router = useRouter()
provideSearchHistory()
const navigatorPlatform = navigator.platform
const layout = computed(() => route.meta.layout)
const user = computed(() => {
  const item = profile[session.role]
  return { ...item, name: (session.data?.displayName ?? item.name).trim() || '访客' }
})
const menu = computed(() => String(route.meta.menu ?? ''))
const backend = computed(() => layout.value === 'admin')
const sub = computed(() => layout.value === 'modules')
const railKey = 'ais.sidebar.' + session.role
const expanded = ref(route.path !== '/home' && sessionStorage.getItem(railKey) === 'open')
const wide = computed(() => expanded.value || sub.value)
const primary = computed(() =>
  groups(main.filter((i) => canEnter(session.role, i.path, session.data?.rights))),
)
const settings = computed(() =>
  groups(admin.filter((i) => canEnter(session.role, i.path, session.data?.rights))),
)
function moduleLink(index: number) {
  const slug = index < 2 ? modules[index].slug : instancePath(session.data!.board, index)
  return slug ? modulePath(slug) : ''
}
const secondary = computed(() =>
  modules.map((m, index) => ({
    label: m.label,
    items: Object.entries(m.options).map(([key, label]) => ({
      label,
      to: { path: moduleLink(index), query: m.param ? { [m.param]: key } : {} },
      current:
        route.path === moduleLink(index) &&
        (!m.param || (route.query[m.param] ?? Object.keys(m.options)[0]) === key),
    })),
  })),
)
const scope = computed(() => route.params.library)
const libraryDocs = computed(
  () => session.data?.docs.filter((d) => d.libraryId === scope.value) ?? [],
)
const libraryName = computed(() => libraryDocs.value[0]?.scope)
const libraryItems = computed(() =>
  libraryNav.filter(([, part]) => session.role === 'a' || ['home', '0/folder'].includes(part)),
)
const { library, item } = useLibrary()
const editor = computed(
  () =>
    route.path === '/workbench/edit' ||
    (route.path.endsWith('/home/edit') && layout.value === 'library'),
)
const permitted = computed(() => {
  if (menu.value === '/flow') {
    if (!session.data?.rights.includes('flow.查看')) return false
    const role = session.role,
      id = route.params.flowId
    const flows = session.data?.studio.flows ?? []
    if (route.path === '/flow') return role === 'a' || !!flows.length
    if (route.path.endsWith('/runs')) return flows.some((f) => allows(f, role, 'logs'))
    if (!id) return role === 'a'
    if (id === 'new') return role === 'a' && route.path.startsWith('/flow/add/')
    return flows.some(
      (f) => f.id === id && (route.path.startsWith('/flow/view/') || allows(f, role, 'edit')),
    )
  }
  if (!canEnter(session.role, menu.value, session.data?.rights)) return false
  if (route.path === '/knowledge/create') return session.role === 'a'
  if (layout.value !== 'library') return true
  const lib = library.value
  if (!lib)
    return (
      !!libraryName.value &&
      ['finance', 'office'].includes(String(scope.value)) &&
      ((!!route.params.item && route.path.endsWith('/preview')) ||
        libraryItems.value.some(
          ([, part]) => route.path === '/knowledge/' + scope.value + '/' + part,
        ) ||
        (session.role === 'a' && route.path.endsWith('/health/issues')))
    )
  if (route.path.endsWith('/db-home')) return lib.type === '数据库直连'
  if (
    lib.type === '数据库直连' &&
    (route.params.folder || /\/(analyze|map-index|recycle|home\/edit)$/.test(route.path))
  )
    return false
  if (route.path.includes('/health')) {
    const row = session.data?.governance.find((r) => r.id === lib.id)
    if (!row) return false
    if (route.path.endsWith('/issues') || route.path.endsWith('/health')) return true
    if (route.path.endsWith('/admission')) return lib.level >= 4
    return row.manage
  }
  if (item.value?.table || item.value?.versions?.length === 0)
    return route.path.endsWith('/preview')
  if (route.params.item)
    return (
      !!item.value &&
      item.value.kind !== 'folder' &&
      (route.path.endsWith('/admission-records')
        ? item.value.access >= 4
        : (item.value.kind === 'qa') === route.path.endsWith('/qa'))
    )
  if (route.params.folder)
    return (
      route.params.folder === '0' ||
      lib.items.some(
        (i) => i.id === route.params.folder && i.kind === 'folder' && i.state === '使用中',
      )
    )
  if (lib.personal && route.path.endsWith('/permission')) return false
  if (route.path.endsWith('/home')) return true
  return lib.level >= 5
})
const panel = ref<HTMLElement>(),
  global = ref<InstanceType<typeof GlobalSearch>>(),
  account = ref(false)
const unread = computed(() => session.data?.unread.length ?? 0)
const tip = ref<{ label: string; x: number; y: number }>()
function showTip(e: Event, label: string) {
  if (wide.value || document.querySelector('dialog[open]')) return
  const control = (e.target as HTMLElement).closest('a,button')
  if (!control || control.classList.contains('rail-toggle')) return
  const box = control.getBoundingClientRect()
  if (box) tip.value = { label, x: box.right + 12, y: box.top + box.height / 2 }
}
function toggle() {
  expanded.value = !expanded.value
  sessionStorage.setItem(railKey, expanded.value ? 'open' : 'closed')
  tip.value = undefined
}
function home() {
  if (route.path === '/home') panel.value?.scrollTo(0, 0)
}
function shortcut(e: KeyboardEvent) {
  if (
    editor.value ||
    (route.meta.searchMode === 'off' && permitted.value) ||
    e.isComposing ||
    e.defaultPrevented ||
    e.key.toLowerCase() !== 'k' ||
    !(e.ctrlKey || e.metaKey)
  )
    return
  e.preventDefault()
  if (!document.querySelector('dialog[open]:not(.search)')) global.value?.open()
}
function openSearch() {
  tip.value = undefined
  global.value?.open()
}
function openAccount() {
  tip.value = undefined
  account.value = true
}
const positions = new Map<string, number>()
let entry = history.state.aisEntry
const off = router.beforeEach(() => {
  positions.set(entry, panel.value?.scrollTop ?? 0)
})
watch(
  () => route.fullPath,
  async () => {
    account.value = false
    tip.value = undefined
    entry = history.state.aisEntry
    if (sub.value) {
      const m = modules[Number(route.meta.module)]
      if (
        m.param &&
        route.query[m.param] !== undefined &&
        !Object.hasOwn(m.options, String(route.query[m.param]))
      ) {
        await router.replace({ path: route.path, query: { [m.param]: Object.keys(m.options)[0] } })
        return
      }
    }
    await nextTick()
    tip.value = undefined
    panel.value?.scrollTo(0, positions.get(entry) ?? 0)
    revealMenu()
  },
  { immediate: true },
)
function revealMenu() {
  document.querySelector('.rail nav .active')?.scrollIntoView({ block: 'nearest' })
}
watch(wide, revealMenu, { flush: 'post' })
onMounted(() => window.addEventListener('keydown', shortcut))
onBeforeUnmount(() => {
  window.removeEventListener('keydown', shortcut)
  off()
})
</script>
<template>
  <div class="shell" :class="{ wide }" :data-layout="layout" @focusout="tip = undefined">
    <aside
      v-if="!editor || !permitted"
      class="rail"
      @focusin="showTip($event, ($event.target as HTMLElement).getAttribute('aria-label') || '')"
      @mouseleave="tip = undefined"
    >
      <div class="rail-head">
        <RouterLink
          class="brand-link"
          to="/home"
          :aria-label="
            session.data?.settings.brand.name === 'AIS'
              ? '知识管理平台'
              : session.data?.settings.brand.name
          "
          @click="home"
          @mousemove="
            showTip(
              $event,
              session.data?.settings.brand.name === 'AIS'
                ? '知识管理平台'
                : session.data?.settings.brand.name || '知识管理平台',
            )
          "
          @mouseleave="tip = undefined"
        >
          <span class="brand-block"
            ><img
              alt=""
              :src="session.data?.settings.brand.logo || '/mark.svg'"
              :title="session.data?.settings.brand.name"
            /><b v-if="wide">{{ session.data?.settings.brand.name }}</b></span
          ><span v-if="wide" class="brand-slogan">{{
            session.data?.settings.brand.slogan || '知识管理平台'
          }}</span>
        </RouterLink>
        <RouterLink
          class="rail-link bell"
          to="/inbox"
          :aria-label="en ? 'Notifications, ' + unread + ' unread' : '通知，' + unread + ' 条未读'"
          :aria-current="route.path === '/inbox' ? 'page' : undefined"
          @mousemove="showTip($event, t('通知'))"
          @mouseleave="tip = undefined"
          ><Bell /><i v-if="unread"
        /></RouterLink>
      </div>
      <RouterLink
        v-if="(backend && permitted) || sub"
        class="search-box rail-link"
        :to="backend ? '/home' : '/workbench'"
        :aria-label="t(backend ? '返回首页' : '返回工作台')"
        @mousemove="showTip($event, t(backend ? '返回首页' : '返回工作台'))"
        @mouseleave="tip = undefined"
        ><ArrowLeft /><span v-if="wide">{{
          t(backend ? '返回首页' : '返回工作台')
        }}</span></RouterLink
      >
      <button
        v-else
        class="search-box rail-link"
        :aria-label="t('搜索知识')"
        @click="openSearch"
        @mousemove="showTip($event, t('搜索知识'))"
        @mouseleave="tip = undefined"
      >
        <Search v-if="!wide" /><template v-else
          ><span>搜索知识</span
          ><kbd>{{ /Mac/.test(navigatorPlatform) ? '⌘' : 'Ctrl+' }}K</kbd></template
        >
      </button>
      <nav aria-label="侧栏导航" @scroll="tip = undefined">
        <template v-if="sub">
          <div v-for="group in secondary" :key="group.label" class="nav-group">
            <h3>{{ t(group.label) }}</h3>
            <template v-for="i in group.items" :key="i.label"
              ><RouterLink
                v-if="i.to.path"
                :key="i.label"
                :to="i.to"
                :aria-current="i.current ? 'page' : undefined"
                class="rail-link"
                :class="{ active: i.current }"
                >{{ t(i.label) }}</RouterLink
              ><span v-else class="rail-link muted" aria-disabled="true">{{
                i.label
              }}</span></template
            >
          </div>
        </template>
        <template v-else-if="backend && permitted">
          <div v-for="group in settings" :key="group.label" class="nav-group">
            <h3 v-if="wide">{{ t(group.label) }}</h3>
            <RouterLink
              v-for="i in group.items"
              :key="i.path"
              :to="i.path"
              :aria-label="t(i.label)"
              class="rail-link"
              :class="{ active: menu === i.path }"
              :aria-current="menu === i.path ? 'page' : undefined"
              @mousemove="showTip($event, t(i.label))"
              @mouseleave="tip = undefined"
              ><component :is="i.icon" /><span v-if="wide">{{ t(i.label) }}</span></RouterLink
            >
          </div>
        </template>
        <template v-else>
          <div v-for="group in primary" :key="group.label" class="nav-group">
            <h3 v-if="wide">{{ t(group.label) }}</h3>
            <RouterLink
              v-for="i in group.items"
              :key="i.path"
              :to="i.path"
              :aria-label="t(i.label)"
              class="rail-link"
              :class="{ active: menu === i.path }"
              :aria-current="menu === i.path ? 'page' : undefined"
              @click="i.path === '/home' && home()"
              @mousemove="showTip($event, t(i.label))"
              @mouseleave="tip = undefined"
              ><component :is="i.icon" /><span v-if="wide">{{ t(i.label) }}</span></RouterLink
            >
          </div>
        </template>
      </nav>
      <div class="account-box">
        <button
          :aria-label="t('用户菜单')"
          aria-haspopup="menu"
          :aria-expanded="account"
          class="account"
          @click="openAccount"
          @mousemove="showTip($event, user.name)"
          @mouseleave="tip = undefined"
        >
          <span class="avatar">{{ user.name[0] }}</span><template v-if="wide"
            ><span class="account-name" :title="user.name"
              >{{ user.name }}<small>{{ user.code }}</small></span
            ><ChevronsUpDown
          /></template>
        </button>
      </div>
      <button
        v-if="!sub"
        class="rail-toggle"
        :aria-label="t(wide ? '收起' : '展开')"
        :aria-expanded="wide"
        @click="toggle"
      >
        <span />
      </button>
    </aside>
    <LibraryTree
      v-if="
        library &&
        permitted &&
        !editor &&
        !route.path.includes('/analysis/') &&
        !route.path.includes('/health')
      "
      :library="library"
      :key="library.id"
    />
    <div v-else-if="!library && layout === 'library' && permitted && !editor" class="tree">
      <RouterLink to="/knowledge" class="fields"><ArrowLeft :size="16" />知识库</RouterLink>
      <h2>{{ libraryName }}</h2>
      <RouterLink
        v-for="[label, path] in libraryItems"
        :key="path"
        :to="'/knowledge/' + scope + '/' + path"
        class="tree-item"
        >{{ label }}</RouterLink
      >
      <hr />
      <RouterLink v-for="d in libraryDocs" :key="d.id" class="tree-item" :to="docPath(d)">{{
        d.title
      }}</RouterLink>
    </div>
    <main ref="panel" class="shell-body" tabindex="-1">
      <StatePanel
        v-if="!permitted || !layout"
        :text="!layout ? '页面未找到' : '资料暂不可访问'"
        state="denied"
        ><RouterLink class="text-action" to="/home">返回首页</RouterLink></StatePanel
      >

      <RouterView
        v-else
        :key="
          (route.path === '/setting/strategy' ? route.path : route.fullPath) +
          '-' +
          ($route.meta.layout === 'admin'
            ? session.data?.rights.join(',')
            : session.data?.authRevision) +
          '-' +
          (route.path.startsWith('/flow/view/')
            ? (session.data?.studio.flows.find((f) => f.id === route.params.flowId)
                ?.memberRevision ?? 0)
            : 0)
        "
      />
    </main>
    <AccountMenu v-if="account" @close="account = false" />
    <GlobalSearch v-if="!backend || !permitted" ref="global" />
    <div
      v-if="tip?.label"
      class="rail-tip"
      role="tooltip"
      :style="{ top: tip.y + 'px', left: tip.x + 'px' }"
    >
      {{ tip.label }}
    </div>
  </div>
</template>
<style scoped>
.shell {
  display: flex;
  width: 100%;
  height: 100dvh;
  --rail-width: var(--rail);
}
.wide {
  --rail-width: var(--side);
}
.rail {
  display: flex;
  flex-direction: column;
  position: relative;
  width: var(--rail-width);
  flex: none;
  background: var(--aside);
  border-right: 1px solid var(--line);
  color: var(--secondary);
  z-index: 2;
}
.rail-head {
  display: flex;
  flex-direction: column;
  gap: 8px;
  height: 97px;
  flex: none;
  padding: 12px 8px;
  border-bottom: 1px solid var(--line);
}
.wide .rail-head {
  height: 57px;
  flex-direction: row;
  justify-content: space-between;
}
.brand-link,
.brand-block,
.rail-link,
.account {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 32px;
  flex: none;
}
.brand-link {
  font-weight: 500;
  color: var(--ink);
  white-space: nowrap;
}
.brand-block img {
  width: 32px;
  height: 32px;
}
.brand-block b,
.brand-slogan {
  overflow: hidden;
  text-overflow: ellipsis;
}
.brand-block b {
  font-size: 24px;
  color: var(--accent);
  letter-spacing: 1px;
}
.wide .brand-block {
  width: 96px;
}
.rail-link {
  width: 32px;
  justify-content: center;
  border-radius: var(--row-radius);
  height: var(--row-height);
}
.rail-link svg,
.account svg {
  width: 16px;
  height: 16px;
  stroke-width: 1.75;
}
.rail-link.active,
.bell[aria-current='page'] {
  background: var(--subtle);
  font-weight: 500;
  color: var(--ink);
}
.rail-link:hover,
.account:hover {
  color: var(--ink);
  background: var(--line);
}
.bell {
  position: relative;
}
.bell i {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 8px;
  height: 8px;
  background: var(--danger);
  border-radius: 50%;
}
.search-box {
  margin: 4px 8px 20px;
}
.wide .search-box {
  margin: 12px 8px 28px;
  width: calc(100% - 16px);
  justify-content: flex-start;
  padding: 0 11px;
  border: 1px solid var(--line);
  color: var(--muted);
}
kbd {
  margin-left: auto;
  font: var(--caption);
}
nav {
  min-height: 0;
  overflow: auto;
  flex: 1;
  padding: 0 8px 8px;
  scrollbar-width: none;
}
.nav-group {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.nav-group + .nav-group {
  margin-top: 4px;
}
.wide nav {
  padding-inline: 12px;
}
.wide nav .rail-link {
  width: 100%;
  justify-content: flex-start;
  padding: 0 8px;
}
.wide .nav-group + .nav-group {
  margin-top: 20px;
}
h3 {
  font: var(--caption);
  color: var(--muted);
  margin-bottom: 4px;
}
.account-box {
  height: 48px;
  border-top: 1px solid var(--line);
  padding: 0 8px;
  display: flex;
  align-items: center;
  flex: none;
}
.account {
  width: 100%;
  text-align: left;
  border-radius: 9px;
  padding: 2px;
  line-height: 18px;
}
.wide .account {
  height: 40px;
  padding: 2px 6px;
}
.account-name {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.account svg {
  margin-left: auto;
}
.avatar {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 100%;
  font: var(--caption);
  background: var(--subtle);
  border: 1px solid var(--line);
}
small {
  display: block;
  font: var(--caption);
  color: var(--muted);
}
.rail-toggle {
  position: absolute;
  left: var(--rail-width);
  top: calc(50% - 24px);
  height: 48px;
  width: 28px;
  text-align: left;
  padding-left: 8px;
}
.rail-toggle span {
  display: block;
  background: var(--zinc-400);
  width: 2px;
  height: 16px;
  border-radius: 2px;
}
.rail-toggle:hover span {
  background: var(--ink);
  height: 24px;
}
.rail-tip {
  position: fixed;
  transform: translateY(-50%);
  color: var(--paper);
  background: var(--ink);
  padding: 6px 10px;
  font: var(--caption);
  border-radius: 7px;
  pointer-events: none;
  z-index: 3;
}
.shell-body {
  flex: 1;
  min-width: 0;
  overflow: auto;
  outline: none;
  overscroll-behavior: contain;
}
.tree {
  width: var(--tree);
  flex: none;
  overflow: auto;
  margin-right: 4px;
  border-right: 1px solid var(--line);
  padding: 24px;
}
.tree h2 {
  font-size: 18px;
  margin: 26px 0 16px;
}
.tree hr {
  border: none;
  border-top: 1px solid var(--line);
  margin: 16px 0;
}
.tree-item {
  display: block;
  padding: 9px 12px;
  border-radius: 9px;
  overflow-wrap: anywhere;
}
.tree-item:hover,
.tree-item.router-link-active {
  background: var(--subtle);
}
</style>
