<script setup lang="ts">
import { ref, computed, watch, onBeforeUnmount, nextTick } from 'vue'
import { Trash2, Mail, MailOpen, Search, ChevronLeft, ChevronRight } from 'lucide-vue-next'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
import ConfirmBox from '../../ui/ConfirmBox.vue'
import StatePanel from '../../ui/StatePanel.vue'
import { tableHistory } from '../../app/pageHistory'
import { usePersonal } from './usePersonal'
const { s, account, t, time, en, act } = usePersonal()
const { epoch, role, session } = s.data!.context
const key = ['ais.inbox', epoch, role, session, history.state.aisEntry].join('.')
const cache = tableHistory('messages'),
  saved = cache.saved ?? (JSON.parse(sessionStorage.getItem(key) ?? 'null') as typeof cache.saved)
const defaults = () => ({ term: '', from: '', to: '' })
const query = ref(saved ? { term: saved.term, from: saved.from, to: saved.to } : defaults()),
  draft = ref({ ...query.value }),
  page = ref(saved?.page ?? 1),
  size = ref(saved?.size ?? 24),
  category = ref(saved?.task ?? ''),
  state = ref(saved?.sort ?? 0)
const applied = computed(() => ({
  ...query.value,
  page: page.value,
  size: size.value,
  task: category.value,
  sort: state.value,
}))
watch(applied, (v) => sessionStorage.setItem(key, JSON.stringify(v)))
onBeforeUnmount(() => cache.save(applied.value))
const error = ref(''),
  end = ref<HTMLInputElement>(),
  selected = ref<string[]>([]),
  active = ref(''),
  fail = ref(false),
  failed = ref<string[]>([]),
  loadFail = ref(false)
const current = computed(() => account.value.mail.find((n) => n.id === active.value))
const pending = ref<{ ids: string[]; remove?: boolean }>()
const unread = computed(() => s.data?.unread ?? [])
const list = computed(() =>
  account.value.mail
    .filter((n) => {
      const day = new Date(n.sent + 28800000).toISOString().slice(0, 10),
        q = query.value
      return (
        (!state.value || state.value === (n.read ? 2 : 1)) &&
        (!category.value || category.value === n.category) &&
        n.name.includes(q.term.trim()) &&
        (!q.from || day >= q.from) &&
        (!q.to || day <= q.to)
      )
    })
    .sort(
      (a, b) => Number(!!b.pin) - Number(!!a.pin) || b.sent - a.sent || a.id.localeCompare(b.id),
    ),
)
const pages = computed(() => Math.max(1, Math.ceil(list.value.length / size.value))),
  rows = computed(() => list.value.slice((page.value - 1) * size.value, page.value * size.value)),
  available = computed(() => rows.value.filter((n) => !n.read).map((n) => n.id))
watch(pages, (n) => (page.value = Math.min(page.value, n)), { immediate: true })
watch([category, state, size, query], () => {
  page.value = 1
  selected.value = []
})
watch(available, (ids) => (selected.value = selected.value.filter((x) => ids.includes(x))))
watch(unread, (ids) => (failed.value = failed.value.filter((id) => ids.includes(id))))
function search(reset = false) {
  if (reset) {
    draft.value = defaults()
    state.value = 0
    category.value = ''
  }
  if (draft.value.to && draft.value.from > draft.value.to) {
    error.value = t('结束时间不能早于开始时间', 'End date must not precede start date')
    end.value?.focus()
    return
  }
  query.value = { ...draft.value }
  error.value = ''
}
async function mark(ids: string[], remove = false) {
  pending.value = undefined
  const skipped = !remove && fail.value ? ids.at(-1) : undefined
  fail.value = false
  const ok = await act({ op: 'mail', ids, remove, fail: skipped })
  if (!remove)
    failed.value = (ok ? (skipped ? [skipped] : []) : ids).filter((id) => unread.value.includes(id))
}
async function open(id: string) {
  active.value = id
  await nextTick()
  if (current.value && !current.value.read && !loadFail.value) await mark([id])
}
function dismiss() {
  const removed = !rows.value.some((n) => n.id === active.value)
  active.value = ''
  if (removed)
    nextTick(() =>
      (
        document.querySelector<HTMLElement>('.pc tbody button.fields') ??
        document.querySelector<HTMLElement>('.pc select')
      )?.focus(),
    )
}
const linked = computed(() => {
  const source = s.data?.docs.find((d) => d.id === 'D02')
  if (active.value === 'N1' && source)
    return { title: source.title, path: '/knowledge/finance/D02/preview' }
  const q = s.data?.todos.find((v) => v.id === 'Q1')
  if (active.value === 'N2' && q && source && s.data?.rights.includes('workbench.查看'))
    return { title: q.title, path: '/workbench/modules/my-todos?scope=all&task=Q1' }
  return undefined
})
</script>
<template>
  <div class="view stack pc">
    <div class="fields">
      <h1>{{ t('站内信') }}</h1>
      <span class="chip">{{ t('未读') }} {{ unread.length }}</span>
      <button
        class="action push"
        :disabled="!unread.length"
        @click="pending = { ids: [...unread] }"
      >
        <MailOpen />{{ t('全部标为已读') }}
      </button>
    </div>
    <form class="fields" @submit.prevent="search()">
      <select class="field" v-model="state" :aria-label="t('阅读状态')">
        <option :value="0">{{ t('阅读状态') }} · {{ t('全部') }}</option>
        <option :value="1">{{ t('未读') }}</option>
        <option :value="2">{{ t('已读') }}</option>
      </select>
      <select class="field" v-model="category" :aria-label="t('消息类型')">
        <option value="">{{ t('消息类型') }} · {{ t('全部') }}</option>
        <option>业务通知</option>
        <option>系统公告</option>
      </select>
      <input
        class="field grow"
        type="search"
        :placeholder="t('搜索标题', 'Search title')"
        v-model="draft.term"
      />
      <input class="field" type="date" :aria-label="t('开始日期')" v-model="draft.from" /> –
      <input class="field" type="date" ref="end" :aria-label="t('结束日期')" v-model="draft.to" />
      <button class="action solid"><Search />{{ t('查询') }}</button
      ><button type="button" class="action" @click="search(true)">{{ t('重置') }}</button>
    </form>
    <p class="field-error" v-if="error" role="alert">{{ error }}</p>
    <div class="fields">
      <button class="action" :disabled="!selected.length" @click="pending = { ids: [...selected] }">
        {{ t('标为已读') }} ({{ selected.length }})</button
      ><button v-if="failed.length" class="text-action" @click="mark(failed)">
        {{ t('重试') }} ({{ failed.length }})
      </button>
    </div>
    <div class="paper">
      <table>
        <thead>
          <tr>
            <th>
              <input
                type="checkbox"
                :aria-label="t('全选本页', 'Select page')"
                :disabled="!available.length"
                :indeterminate="!!selected.length && selected.length < available.length"
                :checked="!!available.length && selected.length === available.length"
                @change="selected = selected.length === available.length ? [] : [...available]"
              />
            </th>
            <th
              v-for="x in ['标题', '发送人', '消息类型', '发送时间', '阅读时间', '操作']"
              :key="x"
            >
              {{ t(x) }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="n in rows" :key="n.id">
            <td>
              <input
                type="checkbox"
                :aria-label="t('选择', 'Select ') + n.name"
                :value="n.id"
                v-model="selected"
                :disabled="!!n.read"
              />
            </td>
            <td>
              <button class="fields" :class="n.read ? 'muted' : 'new'" @click="open(n.id)">
                <component :is="n.read ? MailOpen : Mail" :size="16" /><span
                  :style="{ fontWeight: n.bold ? 700 : undefined }"
                  >{{ n.pin ? '置顶 · ' : '' }}{{ n.name }}</span
                >
              </button>
            </td>
            <td>{{ n.sender }}</td>
            <td>{{ n.category }}</td>
            <td>{{ time(n.sent) }}</td>
            <td>{{ n.read ? time(n.read) : t('未读') }}</td>
            <td>
              <button
                class="icon-btn"
                :aria-label="t('删除') + n.name"
                @click="pending = { ids: [n.id], remove: true }"
              >
                <Trash2 />
              </button>
            </td>
          </tr>
        </tbody>
      </table>
      <StatePanel
        v-if="!rows.length"
        :text="
          account.mail.length
            ? t('没有匹配结果', 'No matching messages')
            : t('暂无消息', 'No messages')
        "
      />
    </div>
    <div class="actions">
      <span class="caption">{{
        en ? `${list.length} messages` : `共 ${list.length} 条`
      }}</span><select class="field" v-model.number="size" :aria-label="t('每页条数', 'Page size')">
        <option v-for="n in [24, 48, 96]" :key="n" :value="n">
          {{ n }} {{ t('条/页', 'per page') }}
        </option></select
      ><button class="icon-btn" :aria-label="t('上一页')" :disabled="page <= 1" @click="page--">
        <ChevronLeft /></button
      >{{ page }} / {{ pages
      }}<button
        class="icon-btn"
        :aria-label="t('下一页')"
        :disabled="page >= pages"
        @click="page++"
      >
        <ChevronRight />
      </button>
    </div>
    <details class="tools">
      <summary>{{ t('本地投递演示', 'Local delivery samples') }}</summary>
      <div class="fields">
        <button class="action" :disabled="account.expanded" @click="act({ op: 'examples' })">
          {{ t('载入翻页样例', 'Load sample messages') }}</button><button
          class="action"
          @click="act({ op: 'incoming' })"
        >
          {{ t('模拟新信', 'Simulate delivery') }}</button
        ><label
          ><input type="checkbox" v-model="fail" />{{
            t('模拟下次末项写入失败', 'Fail the last write')
          }}</label
        ><label
          ><input type="checkbox" v-model="loadFail" />{{
            t('模拟详情加载失败', 'Simulate read error')
          }}</label
        >
      </div>
    </details>
    <SurfaceLayer v-if="current" :title="current.name" mode="drawer" @close="dismiss">
      <div v-if="loadFail">
        {{ t('消息读取失败', 'Could not load message') }}
        <button
          class="text-action"
          @click="
            () => {
              loadFail = false
              open(active)
            }
          "
        >
          {{ t('重试') }}
        </button>
      </div>
      <div v-else class="stack">
        <p class="caption">
          {{ current.sender }} · {{ current.category }} · {{ time(current.sent) }}
        </p>
        <p>{{ current.detail }}</p>
        <button v-if="!current.read && !s.busy" class="text-action" @click="mark([active])">
          {{ t('重试') }}
        </button>
        <RouterLink v-if="linked" class="text-action" :to="linked.path"
          >{{ linked.title }} →</RouterLink
        ><span v-else-if="['N1', 'N2'].includes(active)" class="muted">{{
          t('关联内容暂不可访问', 'Linked content unavailable')
        }}</span>
      </div>
    </SurfaceLayer>
    <ConfirmBox
      v-if="pending"
      :title="t(pending.remove ? '删除' : '标为已读')"
      :accept="t('确认')"
      :cancel="t('取消')"
      @close="pending = undefined"
      @confirm="mark(pending.ids, pending.remove)"
      >{{
        pending.remove
          ? t('仅删除本人的这条收件记录？', 'Delete this copy from your inbox?')
          : en
            ? `Mark ${pending.ids.length} messages as read? New deliveries are excluded.`
            : `将已选的 ${pending.ids.length} 条未读消息标为已读？全部已读跨页、跨筛选，确认期间的新消息不受影响。`
      }}</ConfirmBox
    >
  </div>
</template>
<style scoped>
.new {
  font-weight: 500;
}
.new svg {
  color: var(--accent);
}
</style>
