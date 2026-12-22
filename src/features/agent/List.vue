<script setup lang="ts">
import { computed, reactive, ref, watch, onMounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import {
  Bot,
  MessagesSquare,
  ListChecks,
  PenLine,
  Plus,
  Search,
  LayoutGrid,
  ArrowUpDown,
  SquarePen,
} from 'lucide-vue-next'
import { kinds, type Kind } from '../../domain/agents'
import { roles } from '../../domain/model'
import { beijing } from '../../domain/documents'
import { useSession } from '../../application/session'
import Pager from '../knowledge/Pager.vue'
import { send, editPath, usePath } from './shared'
const s = useSession(),
  router = useRouter()
const legacy = useRoute().query.app
onMounted(() => {
  if (typeof legacy === 'string' && /^[a-zA-Z0-9-]+$/.test(legacy))
    void router.replace(usePath(legacy, s.data?.agents.find((x) => x.id === legacy)?.kind))
})
const icons = [MessagesSquare, ListChecks, PenLine]
const hints = ['基于知识库回答问题', '分步骤核对材料', '起草与修订文稿']
const key = 'agents.' + s.data!.context.epoch + s.role + history.state.aisEntry
const initial = () => ({
  mine: false,
  type: '',
  term: '',
  tags: [] as string[],
  sort: '最近更新',
  desc: true,
  page: 1,
})
const f = reactive<ReturnType<typeof initial>>(
  JSON.parse(sessionStorage.getItem(key) ?? 'null') ?? initial(),
)
const search = ref(f.term)
watch(f, () => sessionStorage.setItem(key, JSON.stringify(f)))
const apps = computed(() => s.data!.agents)
const scope = computed(() =>
  apps.value
    .filter((a) => (f.mine ? a.creator === s.role && !!a.edit : a.display))
    .map((a) => ({ ...a, info: f.mine ? a.edit!.draft : a.display! })),
)
const tagName = (id: string) => s.data!.catalog.labels.find((t) => t.id === id)?.name ?? id
const tags = computed(() => [...new Set(scope.value.flatMap((a) => a.info.tags))])
const list = computed(() =>
  scope.value
    .filter(
      (a) =>
        (!f.type || a.kind === f.type) &&
        a.info.name.toLowerCase().includes(f.term.toLowerCase()) &&
        (!f.tags.length || a.info.tags.some((t) => f.tags.includes(t))),
    )
    .sort(
      (a, b) =>
        (f.desc ? -1 : 1) *
          (f.sort === '名称'
            ? a.info.name.localeCompare(b.info.name, 'zh')
            : f.sort === '创建时间'
              ? a.created - b.created
              : a.updated - b.updated) || a.id.localeCompare(b.id),
    ),
)
function reset() {
  Object.assign(f, initial(), { mine: f.mine })
  search.value = ''
}
const creating = ref(false)
async function create(kind: Kind) {
  if (creating.value) return
  creating.value = true
  const id = crypto.randomUUID()
  if (await send({ op: 'create', id, kind })) await router.push(editPath(id, kind))
  creating.value = false
}
</script>
<template>
  <div class="ag ag-list">
    <aside class="ag-side">
      <h1>智能体</h1>
      <button
        v-for="(v, i) in ['', ...kinds]"
        :key="v"
        :class="{ selected: f.type === v }"
        @click="
          () => {
            f.type = v
            f.page = 1
          }
        "
      >
        <component :is="i ? icons[i - 1] : LayoutGrid" :size="17" />{{
          v ? v + '智能体' : '全部应用'
        }}
      </button>
      <template v-if="tags.length"
        ><h4>标签</h4>
        <label v-for="tag in tags" :key="tag" class="fields"
          ><input type="checkbox" v-model="f.tags" :value="tag" @change="f.page = 1" />{{
            tagName(tag)
          }}</label
        ></template
      >
    </aside>
    <section class="stack">
      <div class="ag-grid" v-if="['a', 'b', 'editor'].includes(s.role)">
        <button
          v-for="(kind, i) in kinds"
          :key="kind"
          class="ag-create"
          :disabled="creating || s.busy"
          @click="create(kind)"
        >
          <span class="ag-glyph"><component :is="icons[i]" /></span
          ><span
            ><strong>创建{{ kind }}智能体</strong><small>{{ hints[i] }}</small></span
          ><Plus :size="16" />
        </button>
      </div>
      <div class="fields ag-tools">
        <button
          v-for="(v, i) in ['全部应用', '我创建的']"
          :key="v"
          :class="{ selected: f.mine === !!i }"
          @click="
            () => {
              f.mine = !!i
              f.page = 1
            }
          "
        >
          {{ v }} ·
          {{ apps.filter((a) => (i ? a.creator === s.role && !!a.edit : a.display)).length }}
        </button>
        <form
          class="fields ag-push"
          @submit.prevent="
            () => {
              f.term = search.trim()
              f.page = 1
            }
          "
        >
          <input v-model="search" class="field" placeholder="搜索智能体" /><button
            class="icon-btn"
            aria-label="搜索应用"
          >
            <Search />
          </button>
        </form>
        <select aria-label="排序" class="field" v-model="f.sort" @change="f.page = 1">
          <option>最近更新</option>
          <option>名称</option>
          <option>创建时间</option></select
        ><button
          class="icon-btn"
          :aria-label="f.desc ? '降序' : '升序'"
          @click="
            () => {
              f.desc = !f.desc
              f.page = 1
            }
          "
        >
          <ArrowUpDown />
        </button>
      </div>
      <div class="ag-grid">
        <article
          v-for="a in list.slice((f.page - 1) * 24, f.page * 24)"
          :key="a.id"
          class="ag-card stack"
        >
          <div class="fields">
            <img v-if="a.info.avatar" :src="a.info.avatar" class="ag-glyph" alt="" /><span
              v-else
              class="ag-glyph"
              ><Bot
            /></span>
            <RouterLink
              class="ag-name"
              :to="a.display ? usePath(a.id, a.kind) : editPath(a.id, a.kind)"
              >{{ a.info.name }}</RouterLink
            >
            <RouterLink
              v-if="a.edit"
              class="icon-btn ag-push"
              :aria-label="'编辑' + a.info.name"
              :to="editPath(a.id, a.kind)"
              ><SquarePen
            /></RouterLink>
          </div>
          <p>{{ a.info.description || '暂未填写描述' }}</p>
          <div class="fields">
            <span class="ag-tag">{{ a.kind }}</span><span
              v-for="tag in a.info.tags"
              :key="tag"
              class="ag-tag"
              >{{ tagName(tag) }}</span
            ><small v-if="!a.version">未发布</small>
          </div>
          <footer class="fields caption">
            {{ roles[a.owner] }}<span class="ag-push">{{ beijing(a.updated).slice(0, 10) }}</span>
          </footer>
        </article>
      </div>
      <div v-if="!list.length" class="ag-empty">
        <Bot :size="38" />
        <p>暂无智能体</p>
        <button class="text-action" @click="reset">清空筛选</button>
      </div>
      <Pager v-model="f.page" :total="list.length" :size="24" />
    </section>
  </div>
</template>
