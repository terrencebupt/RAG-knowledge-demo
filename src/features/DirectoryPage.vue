<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ChevronRight, Database, PanelsTopLeft } from 'lucide-vue-next'
import { useSession } from '../application/session'
import { admin, canEnter, main, modules, modulePath, docPath } from '../app/navigation'
import { notices, roles, type Role } from '../domain/model'
import RecordTable, { type RecordItem } from '../ui/RecordTable.vue'
import SurfaceLayer from '../ui/SurfaceLayer.vue'
import ConfirmBox from '../ui/ConfirmBox.vue'
import samples from '../../docs/reference/02f-samples.json'
const s = useSession(),
  route = useRoute(),
  router = useRouter()
const asked = ref(false)
const active = ref<RecordItem>(),
  confirm = ref<string[]>()
const area = computed(() => String(route.meta.menu)),
  inbox = computed(() => area.value === '/inbox')
const title = computed(() => String(route.meta.title))
const docs = computed(() => s.data?.docs ?? [])
const libraries = computed(() =>
  Array.from(new Map(docs.value.map((d) => [d.libraryId, d.scope])))
    .map(([id, name]) => ({
      name,
      id,
      count: docs.value.filter((d) => d.libraryId === id).length,
    }))
    .concat(
      (s.data?.knowledge.libraries ?? []).map((l) => ({
        name: l.name,
        id: l.id,
        count: l.items.length,
      })),
    ),
)
const name = computed(() =>
  route.params.library ? libraries.value.find((l) => l.id === route.params.library)?.name : '',
)
function row(
  id: string,
  name: string,
  category: string,
  status: string,
  detail: string,
  path?: string,
  date?: string,
): RecordItem {
  return { id, name, category, status, detail, path, date }
}
const rows = computed<RecordItem[]>(() => {
  const page = area.value
  if (inbox.value)
    return notices.map((n) => ({
      ...n,
      date: '2026-12-15',
      status: s.data?.unread.includes(n.id) ? '未读' : '已读',
      disabled: !s.data?.unread.includes(n.id),
    }))
  if (page === '/workbench') {
    if (route.meta.module === 1 && route.query.type !== 'doc')
      return (s.data?.knowledge.libraries ?? [])
        .filter((l) => l.followed && l.state === '使用中')
        .map((l) => row(l.id, l.name, '知识库', '已关注', '', '/knowledge/' + l.id + '/home'))
    if (route.meta.module === 2 || route.meta.module === 3)
      return docs.value
        .filter(
          (_, i) =>
            !['me', 'others'].includes(String(route.query.creator)) ||
            i % 2 === (route.query.creator === 'me' ? 0 : 1),
        )
        .map((d) => row(d.id, d.title, d.scope, '可阅读', d.text, docPath(d)))
    return []
  }
  if (page === '/knowledge') {
    if (route.path.endsWith('/health'))
      return [row('issues', '待处理任务', name.value ?? '', '查看', '', route.path + '/issues')]
    if (route.path.endsWith('/home') || route.path.endsWith('/folder')) {
      return docs.value
        .filter((d) => d.libraryId === route.params.library)
        .map((d) => row(d.id, d.title, d.scope, '可阅读', d.text, docPath(d)))
    }
    if (route.path.endsWith('/setting'))
      return [row('type', '知识库类型', '基础配置', '通用库', name.value ?? '')]
    return []
  }
  if (page === '/flow') {
    const run = s.data?.production?.run
    if (route.path.endsWith('/runs'))
      return run ? [row(run.id, '资料入库', run.id, run.state, '当前尝试 ' + run.attempt)] : []
    return [
      row('P', '资料入库', '文件上传', 'p3', '', '/flow/add/P'),
      row(
        'logs',
        '运行日志',
        '执行记录',
        run?.state ?? '暂无运行',
        '',
        '/knowledge-production/processing/runs',
      ),
    ]
  }
  if (page === '/agent' && s.data?.knowledge.canAsk)
    return ['差旅助手', '办公助手'].map((label, i) =>
      row(
        'GH'[i],
        label,
        '对话',
        '已发布',
        i ? '查询会议室预约与远程办公说明。' : '核对差旅申请与归档材料。',
      ),
    )
  if (page === '/agent') return []
  if (route.meta.layout === 'admin') {
    if (page === '/setting/role') {
      if (!route.params.id)
        return Object.entries(roles).map(([id, label]) =>
          row(id, label, '演示角色', '启用', '', page + '/' + id),
        )
      const role = String(route.params.id) as Role
      if (!Object.hasOwn(roles, role)) return []
      return [...main, ...admin]
        .filter((i) => canEnter(role, i.path))
        .map((i) => row(i.path, i.label, i.group, '可访问', roles[role] + ' · ' + i.path))
    }
    if (page === '/setting/system')
      return [
        row('name', '系统名称', '基础信息', '知识管理平台', '本地知识管理演示'),
        row('admin', '后台导航', '菜单', '27 项', '六组管理入口'),
      ]
    if (page === '/setting/member')
      return Object.entries(roles).map(([id, label]) =>
        row(id, label, '虚构人员', '启用', '本地演示身份'),
      )
    if (page === '/setting/model')
      return samples.models.map((m) => row(m.id, m.name, m.type, '模拟', m.id))
    return []
  }
  if (page === '/knowledge-health/analytics')
    return samples.libraries.map((l) => {
      const score = l.scores.every((n) => n !== null)
        ? l.scores.reduce<number>((total, n, i) => total + (n ?? 0) * samples.weightsPct[i], 0) /
          100
        : null
      return row(
        l.id,
        '知识库 ' + l.id,
        '健康评分',
        score === null ? '未评分' : score.toFixed(1),
        l.scores.map((n) => n ?? '未评分').join(' / '),
      )
    })
  if (page === '/operation/knowledge-assets')
    return samples.documents.map((d) =>
      row(
        d.id,
        '文档 ' + d.id,
        '知识库 ' + d.library,
        'v' + d.version,
        '创建者 ' + d.creator,
        undefined,
        d.created,
      ),
    )
  if (page === '/operation/model-monitor')
    return samples.calls.map((c) =>
      row(
        c.id,
        c.id + ' · ' + samples.models.find((m) => m.id === c.model)?.name,
        c.message,
        c.ok ? '成功' : '失败',
        c.tokens + ' Token · ' + c.ms + ' ms',
        undefined,
        c.day,
      ),
    )
  if (page === '/operation/history')
    return samples.responses.map((r) =>
      row(
        r.id,
        r.id + ' · ' + (r.topic ?? '无主题'),
        r.app,
        r.type,
        '会话 ' + r.session + ' · ' + r.user,
        undefined,
        r.day,
      ),
    )
  if (page === '/operation/feedback')
    return samples.feedback.map((f) =>
      row(
        f.id,
        f.id + ' · ' + f.answer,
        f.vote,
        f.state,
        f.labels.join('、') || '无需处理',
        undefined,
        f.day,
      ),
    )
  return ['赞', '踩'].map((v) =>
    row(
      v,
      v,
      '反馈数量',
      String(samples.feedback.filter((f) => f.vote === v).length),
      '对应回答 ' +
        samples.feedback
          .filter((f) => f.vote === v)
          .map((f) => f.answer)
          .join('、'),
    ),
  )
})
const empty = computed(() =>
  route.meta.layout === 'admin'
    ? '暂无' + admin.find((i) => i.path === area.value)?.label + '记录'
    : title.value === '我的待办'
      ? '暂无待办'
      : '暂无记录',
)
function open(r: RecordItem) {
  if (r.path) {
    router.push(r.path)
    return
  }
  asked.value = false
  active.value = r
  if (inbox.value && !r.disabled) void s.act({ kind: 'read', ids: [r.id] })
}
async function mark() {
  if (confirm.value && (await s.act({ kind: 'read', ids: confirm.value })))
    confirm.value = undefined
}
watch(
  () => [s.data?.authRevision, s.data?.knowledge.accessRevision],
  () => (active.value = undefined),
)
</script>
<template>
  <div class="view stack">
    <div class="fields">
      <h1>{{ inbox ? '站内信' : title }}</h1>
      <RouterLink v-if="route.params.id" class="text-action" to="/setting/role"
        >返回角色管理</RouterLink
      >
      <span
        v-if="area.startsWith('/operation/') || area === '/knowledge-health/analytics'"
        class="tag-small"
        >运营样本 · 12 月 14–15 日</span
      >
      <button
        v-if="inbox"
        class="action right"
        :disabled="!s.data?.unread.length"
        @click="confirm = s.data!.unread"
      >
        全部标为已读
      </button>
    </div>
    <div v-if="route.path === '/workbench'" class="tiles">
      <RouterLink v-if="s.role === 'a'" class="tile pane" to="/knowledge/personal/home"
        ><Database /><b>个人知识库</b><small class="caption">1 GB</small><ChevronRight
      /></RouterLink>
      <RouterLink v-for="m in modules" :key="m.slug" class="tile pane" :to="modulePath(m.slug)"
        ><PanelsTopLeft /><b>{{ m.label }}</b
        ><small class="caption">全部</small><ChevronRight
      /></RouterLink>
    </div>
    <RecordTable
      v-else
      :items="rows"
      :selectable="inbox"
      :empty="empty"
      :label="inbox ? '标题' : '名称'"
      :page-size="inbox || area === '/workbench' ? 24 : 10"
      @open="open"
    >
      <template v-if="inbox" #batch="{ selected }"
        ><button class="action" :disabled="!selected.length" @click="confirm = selected">
          标为已读 ({{ selected.length }})
        </button></template
      >
    </RecordTable>
    <SurfaceLayer v-if="active" mode="drawer" :title="active.name" @close="active = undefined">
      <div class="stack">
        <div class="muted">{{ active.category }} · {{ active.date ?? active.id }}</div>
        <p>{{ active.detail }}</p>
        <template v-if="area === '/agent' && s.data?.knowledge.canAsk">
          <button class="action" @click="asked = true">
            {{ active.id === 'G' ? '出行前要做哪些准备？' : '如何预约会议室？' }}
          </button>
          <p v-if="asked" role="status">
            本地样例答复 ·
            {{
              active.id === 'G'
                ? '请提前申请，核对行程与预算，返程后按流程归档。'
                : '请选择可用时段并确认参会人数。'
            }}
          </p>
        </template>
      </div>
    </SurfaceLayer>
    <ConfirmBox
      v-if="confirm"
      title="标为已读"
      accept="确认"
      @close="confirm = undefined"
      @confirm="mark"
      >将 {{ confirm.length }} 条未读消息标记为已读？</ConfirmBox
    >
  </div>
</template>
<style scoped>
.right {
  margin-left: auto;
}
.tiles {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 16px;
}
.tile {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 24px 18px;
}
.tile:hover {
  border-color: var(--zinc-400);
  background: var(--aside);
}
.tile > svg:first-child {
  color: var(--accent);
}
.tile > svg:last-child {
  width: 16px;
  color: var(--muted);
}
.tile small {
  margin-left: auto;
}
</style>
