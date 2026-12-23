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
  FilePlus2,
  LayoutTemplate,
  Files,
  Sparkles,
  CalendarDays,
} from 'lucide-vue-next'
import PopularDocuments from './PopularDocuments.vue'
import ComposeDialog from './ComposeDialog.vue'
import CreateMenu from './CreateMenu.vue'
import { grids, available, members, type LibraryView } from '../../domain/knowledge'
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
const dialog = ref(''),
  more = ref(0),
  now = new Date()
const docs = computed(() =>
  props.library.items.filter((i) => i.kind !== 'folder' && available(props.library, i)),
)
const showTemplates = ref(false)
function create(label: string) {
  if (label === '模板创建文档') showTemplates.value = true
  else router.push({ path: base.value + '/0/folder', state: { create: label } })
}
const base = computed(() => '/knowledge/' + props.library.id)
const notice = ref('')
const success = computed(() => docs.value.filter((i) => i.process === '处理完成').length)
const failures = computed(() => docs.value.filter((i) => i.process === '处理失败').length)
const metrics = computed(() => [
  docs.value.length,
  ...(s.data?.metrics[props.library.id] ?? ['—', '—', '—', '—']),
])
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
        <span class="tag">{{ library.type }}</span><span class="caption" v-if="library.followed"
          >已关注</span
        >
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
        {{ members[(library.creator ?? library.owner) as keyof typeof members] }}　{{
          library.created
        }}
        创建　{{ library.config?.embedding ?? '本地数据源' }}　<button
          class="plain"
          title="复制知识库 ID"
          @click="copy(library.id)"
        >
          ID {{ library.id }} <Copy :size="14" />
        </button>
      </div>
      <p class="muted" v-if="library.intro">{{ library.intro }}</p>
      <h2>知识库概览</h2>
      <div class="metrics">
        <div v-for="(v, i) in metrics" :key="i">
          <small class="caption">{{
            ['文档数', '累计引用次数', '被引用文档数', '文档引用率', '解析向量化成功率'][i]
          }}</small><strong>{{ v }}</strong>
        </div>
      </div>
      <div class="caption">
        处理成功 {{ success }}　失败 {{ failures }}　其他状态
        {{ docs.length - success - failures }}　 ·　{{ capacity(library) }}　 ·　正式问答与文档统计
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
        v-if="!library.layout.some((row) => row.columns.flat().some((w) => w.kind === '快捷入口'))"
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
        <section
          v-for="(w, i) in column"
          :key="i"
          class="section stack"
          :class="{ shortcuts: w.kind === '快捷入口' }"
        >
          <div class="fields">
            <h2>{{ w.title }}</h2>
            <template v-if="w.kind === '快捷入口'">
              <RouterLink class="plain push" :to="base + '/0/folder'"
                ><Files :size="16" />全部文档</RouterLink
              >
              <button
                v-if="library.level >= 4 && library.type === '通用知识库'"
                class="plain"
                @click="folder"
              >
                <FolderPlus :size="16" />新建文件夹
              </button>
            </template>
          </div>
          <div
            v-if="w.kind === '快捷入口' && library.level >= 4 && library.type === '通用知识库'"
            class="tiles"
          >
            <button aria-label="新建空白文档" @click="create('创建空白文档')">
              <FilePlus2 /><span>新建<small>新建文档开始写作</small></span>
            </button>
            <button
              aria-label="上传文件"
              @click="router.push({ path: base + '/0/folder', state: { upload: true } })"
            >
              <Upload /><span>上传<small>上传本地文件</small></span>
            </button>
            <button aria-label="模板库" @click="create('模板创建文档')">
              <LayoutTemplate /><span>模板库<small>选择模板快速创建</small></span>
            </button>
            <button
              v-if="library.level >= 5"
              aria-label="数据源同步"
              @click="dialog = '数据源同步'"
            >
              <RefreshCw /><span>数据源同步<small>对接第三方数据源</small></span>
            </button>
          </div>
          <template v-else-if="w.kind === '热门文档'">
            <PopularDocuments :docs="docs" :limit="w.limit" :library-id="library.id" />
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
          <StatePanel v-else-if="w.kind === '热门应用'" text="暂无热门应用" />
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
.kb .home {
  overflow-wrap: anywhere;
  gap: 12px;
  padding: 16px;
}
.home .overview {
  padding: 14px 18px;
  gap: 6px;
}
.overview h2 {
  font-size: 15px;
}
.home .shortcuts {
  container-type: inline-size;
  padding: 0;
  border: none;
  gap: 8px;
}
.layout > div {
  min-width: 0;
}
.tiles {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(170px, 100%), 1fr));
  gap: 16px;
}
.tiles button {
  display: flex;
  align-items: center;
  text-align: left;
  gap: 12px;
  padding: 12px;
  min-height: 80px;
  background: #f7f9ff;
  border: 1px solid transparent;
  border-radius: 10px;
  font-weight: 600;
}
.tiles svg {
  color: #345bd1;
}
.tiles button:nth-child(2) svg {
  color: #238563;
}
.tiles button:nth-child(3) svg {
  color: #a4611f;
}
.tiles button:nth-child(4) svg {
  color: #8158d0;
}
.tiles small {
  display: block;
  font-weight: 400;
  margin-top: 5px;
  color: var(--secondary);
}
@container (max-width: 728px) {
  .tiles:has(button:nth-child(4)) {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 142px), 1fr));
    gap: 10px;
  }
  .tiles button {
    padding: 8px;
    gap: 6px;
  }
  .tiles small {
    font-size: 12px;
  }
  .tiles svg {
    flex: none;
    width: 20px;
  }
}
@container (max-width: 597px) {
  .tiles:has(button:nth-child(4)) {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr));
  }
}
.tiles button:hover {
  border-color: #b9cdfa;
  background: var(--tint);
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
  margin-top: 2px;
}
.metrics strong {
  display: block;
  font-size: 21px;
  margin-top: 2px;
  line-height: 26px;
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
