<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import {
  Star,
  Copy,
  Settings2,
  RefreshCw,
  FolderPlus,
  Upload,
  Files,
  Sparkles,
  CalendarDays,
} from 'lucide-vue-next'
import ComposeDialog from './ComposeDialog.vue'
import CreateMenu from './CreateMenu.vue'
import { grids, available, itemPath, members, type LibraryView } from '../../domain/knowledge'
import { calendar, profile } from '../../app/navigation'
import { useSession } from '../../application/session'
import { useCopy, change, capacity, useFollowing } from './library'
import StatePanel from '../../ui/StatePanel.vue'
import ConfirmBox from '../../ui/ConfirmBox.vue'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
const props = defineProps<{ library: LibraryView }>()
const s = useSession(),
  router = useRouter()
const { removing, toggleFollow, unfollow, failure, dismiss } = useFollowing()
const { copy, fallback } = useCopy()
const query = ref(''),
  dialog = ref(''),
  more = ref(0),
  now = new Date()
const docs = computed(() =>
  props.library.items.filter((i) => i.kind !== 'folder' && available(props.library, i)),
)
const ranked = computed(() =>
  docs.value
    .filter((i) => i.views && i.name.toLowerCase().includes(query.value.trim().toLowerCase()))
    .sort((a, b) => b.views - a.views),
)
const showTemplates = ref(false)
function create(label: string) {
  if (label === '模板创建文档') showTemplates.value = true
  else router.push({ path: base.value + '/0/folder', state: { create: label } })
}
const base = computed(() => '/knowledge/' + props.library.id)
const notice = ref('')
const cited = computed(() => docs.value.some((d) => d.id === 'X') && props.library.id === 'A')
const success = computed(() => docs.value.filter((i) => i.process === '处理完成').length)
const failures = computed(() => docs.value.filter((i) => i.process === '处理失败').length)
const parsed = computed(
  () => docs.value.filter((i) => !i.versions || !!i.versions.at(-1)?.count).length,
)
const metrics = computed(() => {
  const total = docs.value.length
  const shown = props.library.id === 'A' && props.library.level >= 5
  return [
    total,
    shown ? (cited.value ? 2 : 0) : '—',
    shown ? Number(cited.value) : '—',
    shown && total ? Math.round((Number(cited.value) * 100) / total) + '%' : '—',
    total ? Math.round((100 * parsed.value) / total) + '%' : '—',
  ]
})
async function task() {
  const ok = await change(props.library, { op: props.library.task ? 'finish' : 'sync' })
  if (ok) dialog.value = ''
  else notice.value = s.notice
}
function folder() {
  router.push({ path: base.value + '/0/folder', state: { newFolder: true } })
}
</script>
<template>
  <div class="inner stack home">
    <ComposeDialog
      v-if="showTemplates && library.level >= 4"
      :library="library"
      parent="0"
      mode="模板创建文档"
      @close="showTemplates = false"
      @done="showTemplates = false"
    />
    <div class="line">
      <div class="fields muted">
        <CalendarDays :size="16" />{{ calendar(now, profile[s.role].name).hello }}　{{
          calendar(now, '').date
        }}
      </div>
      <RouterLink v-if="library.level >= 5" class="action" :to="base + '/home/edit'"
        ><Settings2 />去配置</RouterLink
      >
    </div>
    <section class="section stack overview">
      <div class="fields">
        <h1>{{ library.name }}</h1>
        <button
          class="icon-btn"
          :aria-label="library.followed ? '取消关注' : '关注'"
          @click="toggleFollow(library)"
        >
          <Star :class="{ star: library.followed }" />
        </button>
        <span class="tag">{{ library.type }}</span>
        <template v-if="library.level >= 4"
          ><CreateMenu v-if="library.type === '通用知识库'" @choose="create" /><button
            v-else
            class="action"
            @click="router.push({ path: base + '/0/folder', state: { create: '创建结构表' } })"
          >
            创建结构表
          </button></template
        >
        <button class="action push" @click="dialog = 'AI 生成摘要'"><Sparkles />AI 生成摘要</button>
      </div>
      <div class="fields caption">
        {{ members[library.owner as keyof typeof members] }}　{{ library.created }} 创建　{{
          library.config?.embedding ?? '本地数据源'
        }}　<button class="plain" @click="copy(library.id)">
          ID {{ library.id }} <Copy :size="14" />
        </button>
      </div>
      <p class="muted" v-if="library.intro">{{ library.intro }}</p>
      <div class="metrics">
        <div v-for="(v, i) in metrics" :key="i">
          <small class="caption">{{
            ['文档数', '累计引用次数', '被引用文档数', '文档引用率', '解析成功率'][i]
          }}</small><strong>{{ v }}</strong>
        </div>
      </div>
      <div class="caption">
        处理成功 {{ success }}　失败 {{ failures }}　 ·　{{ capacity(library) }}　 ·　样例统计
      </div>
    </section>
    <div v-if="library.task" class="subtle line">
      <span>{{ library.task }} · 进行中</span
      ><button v-if="library.level >= 5" class="action" @click="dialog = '数据源同步'">
        结束模拟任务
      </button>
    </div>
    <div
      v-if="!docs.length && library.level >= 4 && library.type === '通用知识库'"
      class="subtle line"
    >
      <span>暂无文档，可先创建文件夹或上传资料。</span
      ><button
        class="action"
        @click="router.push({ path: base + '/0/folder', state: { upload: true } })"
      >
        <Upload />上传文件
      </button>
    </div>
    <div
      v-for="(row, index) in library.layout"
      :key="index"
      class="layout"
      :style="{ gridTemplateColumns: grids[row.style] }"
    >
      <div class="stack" v-for="(column, j) in row.columns" :key="j">
        <section v-for="(w, i) in column" :key="i" class="section stack">
          <h2>{{ w.title }}</h2>
          <div v-if="w.kind === '快捷入口'" class="fields">
            <RouterLink class="action" :to="base + '/0/folder'"><Files />全部文档</RouterLink>
            <button
              v-if="library.level >= 4 && library.type === '通用知识库'"
              class="action"
              @click="folder"
            >
              <FolderPlus />新建文件夹
            </button>
            <button
              v-if="docs.length && library.level >= 4 && library.type === '通用知识库'"
              class="action"
              @click="router.push({ path: base + '/0/folder', state: { upload: true } })"
            >
              <Upload />上传文件
            </button>
            <button v-if="library.level >= 5" class="action" @click="dialog = '数据源同步'">
              <RefreshCw />数据源同步
            </button>
          </div>
          <template v-else-if="w.kind === '热门文档'">
            <input
              type="search"
              class="field"
              v-model="query"
              placeholder="搜索热门文档"
              aria-label="搜索热门文档"
            />
            <RouterLink
              class="rank"
              v-for="(item, n) in ranked.slice(0, w.limit)"
              :key="item.id"
              :to="itemPath(library.id, item)"
              ><span class="tag">{{ n + 1 }}</span
              ><span class="cut"
                >{{ item.name
                }}<small class="caption"
                  >{{ item.author }} · 最近查看 {{ item.updated }}</small
                ></span
              ><span class="caption">{{ item.views }} 次</span></RouterLink
            >
            <StatePanel v-if="!ranked.length" :text="query ? '没有匹配的文档' : '暂无热门文档'" />
          </template>
          <template v-else-if="w.kind === '动态'">
            <p v-for="(v, n) in library.events.slice(0, w.limit + more)" :key="n" class="event">
              {{ v }}
            </p>
            <button
              v-if="library.events.length > w.limit + more"
              class="text-action"
              @click="more += 5"
            >
              加载更多
            </button>
            <StatePanel v-if="!library.events.length" text="暂无动态" />
          </template>
          <StatePanel v-else text="暂无热门应用" />
        </section>
      </div>
    </div>
    <SurfaceLayer v-if="dialog" :title="dialog" @close="dialog = ''">
      <div class="stack">
        <template v-if="dialog === '数据源同步'">
          <template v-if="library.source">
            <p>本地样例源 · {{ library.source }}</p>
            <p>
              {{
                library.task
                  ? '确认结束当前模拟任务？'
                  : '待同步对象为差旅标准和出行申请表。确认后生成一条模拟任务，不会访问外部服务。'
              }}
            </p>
            <div class="actions">
              <button class="action" @click="dialog = ''">取消</button
              ><button class="action solid" :disabled="s.busy" @click="task">
                {{ library.task ? '确认结束' : '确认同步' }}
              </button>
            </div>
            <p v-if="notice" class="field-error">{{ notice }}</p></template
          >
          <StatePanel v-else text="暂无可用数据源"
        /></template>
        <template v-else-if="dialog === 'AI 生成摘要'"
          ><template v-if="library.summary"
            ><p>{{ library.summary }}</p>
            <small class="caption">本地样例 · {{ library.created }}</small></template
          ><StatePanel v-else text="暂无摘要样例"
        /></template></div
    ></SurfaceLayer>
    <SurfaceLayer v-if="fallback" title="请手动复制 ID" @close="fallback = ''"
      ><input
        class="field"
        :value="fallback"
        readonly
        data-first
        @focus="($event.target as HTMLInputElement).select()"
    /></SurfaceLayer>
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
.home {
  overflow-wrap: anywhere;
}
.layout {
  display: grid;
  gap: 16px;
}
.overview {
  background: linear-gradient(115deg, #f5f8ff, white 76%);
}
.metrics {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 16px;
  margin-top: 8px;
}
.metrics strong {
  display: block;
  font-size: 21px;
  margin-top: 8px;
  line-height: 26px;
}
.rank {
  display: grid;
  grid-template-columns: 25px minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
}
.rank small {
  display: block;
}
.event {
  padding-left: 12px;
  border-left: 2px solid #b6c9f8;
}
.star {
  fill: #f5b42a;
  color: #f5b42a;
}
</style>
