<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { Search, Download, FileText } from 'lucide-vue-next'
import { collect } from '../application/service'
import { roles } from '../domain/model'
import { useSession } from '../application/session'
import { editPath } from './agent/shared'
const s = useSession()
const term = ref(''),
  selection = ref(0)
const rows = computed(
  () =>
    s.data?.docs.filter((d) =>
      (d.title + d.text).toLowerCase().includes(term.value.trim().toLowerCase()),
    ) ?? [],
)
watch(
  () => s.data?.authRevision,
  () => {
    term.value = ''
    selection.value = 0
  },
)
function path(i: number) {
  const d = rows.value[i]
  return '/demo/knowledge/' + d.libraryId + '/' + d.id + '/preview'
}
function popup() {
  if (!rows.value[selection.value]) return
  const w = window.open('about:blank', '_blank')
  if (!w) {
    s.notify('未能打开新标签页，请按回车在当前页打开', true)
    return
  }
  w.sessionStorage.setItem('ais.role', s.role)
  w.opener = null
  w.location.replace(path(selection.value))
}
async function download(index: number) {
  try {
    const file = await collect(s.data!.context, index === 0)
    const a = document.createElement('a')
    a.href = URL.createObjectURL(file)
    a.download = index ? 'office.txt' : 'finance.txt'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  } catch {
    s.notify('领取资格已失效', true)
    await s.refresh()
  }
}
</script>
<template>
  <div class="heading">
    <div>
      <h1>权限与会话</h1>
      <p>
        切换右上角的演示身份，验证授权变化和共享会话。{{
          s.data?.office.login
        }}（仅演示，不改变权限）
      </p>
    </div>
    <span class="badge">{{ roles[s.role] }}</span>
  </div>
  <section
    v-if="
      s.data?.agents.some((x) => x.edit) || s.data?.knowledge.libraries.some((l) => l.level === 6)
    "
    class="fields"
  >
    <h2>授权与交接结果</h2>
    <RouterLink
      v-for="a in s.data.agents.filter((x) => x.edit)"
      :key="a.id"
      :to="editPath(a.id, a.kind)"
      class="action"
      >{{ a.edit!.draft.name }} · {{ a.display ? '编辑' : '未发布' }}</RouterLink
    >
    <RouterLink
      v-for="l in s.data.knowledge.libraries.filter((l) => l.level === 6)"
      :key="l.id"
      :to="'/knowledge/' + l.id + (l.type === '数据库直连' ? '/db-home' : '/home')"
      class="action"
      >{{ l.name }}</RouterLink
    >
    <RouterLink
      v-for="f in s.data.studio.flows.filter((f) => f.owner === s.role)"
      :key="f.id"
      :to="'/flow/view/' + f.id"
      class="action"
      >{{ f.draft.name }}</RouterLink
    >
  </section>
  <div v-if="s.role === 'c'" class="grid">
    <section>
      <h2>乙的资料范围</h2>
      <p>办公支持始终可用。撤销财务指南后，原下载资格永久失效。</p>
      <button class="primary" @click="s.act({ kind: 'grant', value: !s.data!.finance })">
        {{ s.data!.finance ? '撤销财务范围' : '恢复财务范围' }}
      </button>
    </section>
    <section>
      <h2>演示方式</h2>
      <p>在另一个标签中选择乙，保留当前管理员页面。两页共享本地业务数据，身份分别绑定。</p>
    </section>
  </div>
  <div v-else class="grid">
    <section>
      <h2>可见文档 · {{ rows.length }}</h2>
      <div class="search row">
        <Search /><input
          v-model="term"
          aria-label="搜索资料"
          placeholder="按标题或摘要搜索"
          @input="selection = 0"
          @keydown.down.prevent="selection = Math.max(0, Math.min(selection + 1, rows.length - 1))"
          @keydown.up.prevent="selection = Math.max(0, selection - 1)"
          @keydown.enter.prevent="
            $event.metaKey || $event.ctrlKey
              ? popup()
              : rows[selection] && $router.push(path(selection))
          "
        />
      </div>
      <RouterLink
        v-for="(d, i) in rows"
        :key="d.id"
        class="result"
        :class="{ highlight: selection === i }"
        :to="path(i)"
        ><FileText />{{ d.title }}<small>{{ d.scope }}</small></RouterLink
      >
      <p>↑ ↓ 选择　回车打开　⌘ / Ctrl + 回车新开标签</p>
    </section>
    <section>
      <template v-if="s.role === 'a'"
        ><h2>工作台待办</h2>
        <p>可载入四条虚构任务，体验分类、条件查询和关联文档。</p>
        <button
          @click="
            s.act({ kind: 'board', command: { op: 'tasks', enabled: !s.data?.todos.length } })
          "
        >
          {{ s.data?.todos.length ? '关闭待办样例' : '载入待办样例' }}
        </button>
        <div class="row">
          <label><input type="checkbox" v-model="s.boardFaults.capacity" /> 模拟容量读取失败</label>
          <label><input type="checkbox" v-model="s.boardFaults.feed" /> 模拟动态加载失败</label>
        </div>
        <RouterLink class="result" to="/workbench">查看工作台</RouterLink></template
      >
      <h2>下载中心</h2>
      <template v-if="s.role === 'b'"
        ><div v-for="(v, i) in s.data!.downloads" :key="i" class="result">
          {{ i ? '办公支持' : s.data!.finance ? '财务指南' : '受限资料'
          }}<button :disabled="!v" @click="download(i)">
            <Download />{{ v ? '领取' : '已作废' }}
          </button>
        </div></template
      >
      <p v-else>切换为乙可查看两份预置文件。</p>
    </section>
  </div>
</template>
