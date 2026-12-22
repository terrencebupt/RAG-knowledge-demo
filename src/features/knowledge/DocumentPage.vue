<script setup lang="ts">
import {
  onBeforeUnmount,
  computed,
  defineAsyncComponent,
  nextTick,
  ref,
  shallowRef,
  watch,
} from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { ArrowLeft, History, Star, ThumbsUp, Bell, Share2, Download, Layers } from 'lucide-vue-next'
import { useSession } from '../../application/session'
import { loadArticle } from '../../application/articles'
import ConfirmBox from '../../ui/ConfirmBox.vue'
import { useDirtyGuard } from '../../ui/useDirtyGuard'
import { reviewNodes } from '../governance/reviewNodes'
import { saveAdvanced } from './library'
import OnlineEditor from './OnlineEditor.vue'
import { readVersion } from '../../application/service'
import { useSearchHistory } from '../../app/searchHistory'
import { historyOf, periodText, seededParts, type Version } from '../../domain/documents'
import FieldValue from './FieldValue.vue'
import { tags, itemPath, type LibraryView, type ItemView } from '../../domain/knowledge'
import { change, documentAction } from './library'
import TaskControl from './TaskControl.vue'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
import ImportDialog from './ImportDialog.vue'
import PeriodFields from './PeriodFields.vue'
import QaDialog from './QaDialog.vue'
import MoreMenu from './MoreMenu.vue'
import AccessWindow from './AccessWindow.vue'
import Lifecycle from './Lifecycle.vue'
import ChunkPage from './ChunkPage.vue'
const Pdf = defineAsyncComponent(() => import('../PdfPage.vue'))
const props = defineProps<{ library: LibraryView; item: ItemView }>()
const route = useRoute(),
  router = useRouter(),
  s = useSession(),
  search = useSearchHistory()
const root = '/knowledge/' + props.library.id + '/',
  path = route.path
const chunk = path.endsWith('/chunk'),
  records = path.endsWith('/admission-records'),
  qa = props.item.kind === 'qa'
const mode = ref('源文件'),
  dialog = ref(''),
  issue = ref(''),
  expanded = ref(false)
const followPublished = ref(search.fromSearch(path))
const chosen = ref(route.query.v === undefined ? 0 : Number(route.query.v) || -1)
const initial = Math.max(1, Math.floor(Number(route.query.page) || 1))
const versions = computed(() => historyOf(props.item))
const latest = computed(() => versions.value.at(-1)!)
const current = computed(() =>
  chosen.value
    ? versions.value.find((v) => v.n === chosen.value)
    : followPublished.value && props.item.published
      ? versions.value.find((v) => v.n === props.item.published)
      : latest.value,
)
const byline = computed(() => {
  const v = current.value
  return v
    ? ['v' + v.n, props.item.author + ' 创建', v.editor + ' 更新于 ' + v.at.replace('T', ' ')].join(
        '　',
      )
    : ''
})
const historyMode = computed(() => current.value?.n !== latest.value.n)
const editable = computed(() => props.item.access >= 4 && !historyMode.value && !latest.value.due)
const marks = computed(() => props.item.marks?.[s.role])
const heading = ref<HTMLElement>(),
  error = ref(''),
  content = shallowRef<Awaited<ReturnType<typeof readVersion>>>()
const original = computed(() =>
  !props.item.sample && current.value?.source === 0
    ? seededParts(current.value)
        .map((p) => p.text)
        .join('\n\n')
    : raw.value,
)
const raw = ref('')
let request = 0,
  visited = false
const controller = new AbortController()
onBeforeUnmount(() => {
  request++
  controller.abort()
})
const mark = ref<'watching' | 'favorite'>()
function toggleMark(key: 'watching' | 'favorite') {
  if (marks.value?.[key]) mark.value = key
  else void documentAction(props.library, { op: 'mark', item: props.item.id, key, value: true })
}
async function unmark() {
  if (
    mark.value &&
    (await documentAction(props.library, {
      op: 'mark',
      item: props.item.id,
      key: mark.value,
      value: false,
    }))
  )
    mark.value = undefined
}
const samplePdf = computed(() => props.item.sample === 'D02' && !current.value?.source)
const sourcePath = computed(() => (samplePdf.value ? '/samples/D02.pdf' : '/samples/X-v1.pdf'))
const pdfReady = ref(false)
function showPdf() {
  if (samplePdf.value) {
    pdfReady.value = true
    void nextTick(rendered)
  } else rendered()
}
function rendered() {
  if (path !== route.path) return
  heading.value?.focus({ preventScroll: true })
  search.rendered(path)
  if (!visited && !historyMode.value && !chunk && !records && !controller.signal.aborted) {
    visited = true
    void s.visit(props.library.id, props.item.id, route.query.assetSample === '1')
  }
}
async function load() {
  pdfReady.value = false
  const id = ++request
  content.value = undefined
  raw.value = ''
  error.value = ''
  const v = current.value
  if (!v || records) return
  try {
    const result = await readVersion(s.data!.context, props.library.id, props.item.id, v.n)
    if (props.item.sample && !v.source) {
      const article = await loadArticle(s.data!, props.library.id, props.item.id, controller.signal)
      if (!article) throw Error('文章暂时无法打开')
      result.snapshot = article.body
      if (!v.attempts.length) result.text = article.body
    }
    if (v.source && !result.blob) throw Error('原件不可用')
    const source = v.format === 'txt' && result.blob ? await result.blob.text() : result.text
    if (id !== request) return
    raw.value = result.snapshot ?? source
    content.value = result
    if (!chunk && v.format !== 'pdf') await nextTick(rendered)
  } catch (e) {
    if (id === request) error.value = props.item.sample ? '文章暂时无法打开' : (e as Error).message
  }
}
watch(
  () => [current.value?.n, current.value?.count, props.item.access, props.item.id].join('/'),
  load,
  { immediate: true },
)
function back() {
  if (history.state?.back) router.back()
  else
    router.replace(
      chunk || records
        ? itemPath(props.library.id, props.item)
        : root + props.item.parent + '/folder',
    )
}
function choose(v: Version) {
  followPublished.value = false
  chosen.value = v.n === latest.value.n ? 0 : v.n
  dialog.value = ''
  mode.value = '源文件'
}
async function download(md = false) {
  const v = current.value!
  try {
    const ctx = s.data!.context
    let local: Blob | undefined
    if (!md && !v.source && v.format === 'pdf') {
      const res = await fetch(sourcePath.value)
      if (!res.ok) throw Error('原件不可用')
      local = await res.blob()
    }
    const result = await readVersion(ctx, props.library.id, props.item.id, v.n, true)
    if (props.item.sample && !v.source && !v.attempts.length && content.value)
      result.text = content.value.text
    if (current.value?.n !== v.n || path !== route.path || s.role !== ctx.role)
      throw Error('版本或身份已变化')
    if (md && (!result.parts.length || !result.text)) throw Error('暂无解析结果')
    const blob = md
      ? new Blob(['# ' + v.title + '\n\n' + result.text], { type: 'text/markdown;charset=utf-8' })
      : v.source
        ? result.blob
        : (local ?? new Blob([props.item.sample ? raw.value : seededParts(v)[0].text]))
    if (!blob) throw Error('原件不可用')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = md ? v.title + '.md' : v.filename
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  } catch (e) {
    s.notify((e as Error).message, true)
  }
}
const name = ref(''),
  period = ref({ start: '', end: '' }),
  labels = ref<string[]>([]),
  attributes = ref<Record<string, string>>({}),
  metadata = ref(''),
  revision = ref(0)
const tagNames = (ids?: string[]) =>
  ids?.map((id) => s.data!.catalog.labels.find((t) => t.id === id)?.name ?? id).join('、')
const fields = ref<InstanceType<typeof PeriodFields>>()
const propertyForms = ['重命名', '设置生效时间', '标签设置', '元数据设置']
const editing = computed(() => editable.value && propertyForms.includes(dialog.value))
const initialForm = ref('')
function formValue() {
  switch (dialog.value) {
    case '重命名':
      return name.value
    case '设置生效时间':
      return JSON.stringify(period.value)
    case '标签设置':
      return JSON.stringify([...labels.value].sort())
    default:
      return JSON.stringify([metadata.value, attributes.value])
  }
}
const changed = computed(
  () => editing.value && (formValue() !== initialForm.value || !!fields.value?.invalid()),
)
let pendingSave: Promise<void> | undefined
const { confirming, decide, requestClose } = useDirtyGuard(
  changed,
  () => (dialog.value = ''),
  () => pendingSave,
)
function edit(label: string) {
  dialog.value = label
  issue.value = ''
  name.value = props.item.name
  revision.value = props.library.revision
  period.value = { start: props.item.start, end: props.item.end }
  labels.value = [...(props.item.labels ?? [])]
  attributes.value = { ...props.item.attributes }
  metadata.value = props.item.metadata ?? ''
  // PeriodFields 挂载时会将旧版的日期区间换算为等价的起止时刻。
  void nextTick(() => {
    initialForm.value = formValue()
  })
}
function save() {
  if (!pendingSave) pendingSave = writeProperties().finally(() => (pendingSave = undefined))
}
async function writeProperties() {
  if (fields.value?.invalid()) {
    issue.value = '请补全起止时间'
    return
  }
  const ok =
    dialog.value === '元数据设置'
      ? await saveAdvanced(
          props.library,
          {
            op: 'info',
            id: props.item.id,
            values: { ...attributes.value, 来源说明: metadata.value },
          },
          revision.value,
        )
      : dialog.value === '重命名'
        ? await change(
            props.library,
            { op: 'rename', item: props.item.id, name: name.value },
            revision.value,
          )
        : await documentAction(
            props.library,
            {
              op: 'properties',
              item: props.item.id,
              period: { ...period.value },
              metadata: metadata.value,
              labels: [...labels.value],
            },
            revision.value,
          )
  if (ok) dialog.value = ''
  else issue.value = s.notice
}
const link = location.origin + path
async function share() {
  try {
    await navigator.clipboard.writeText(link)
    s.notify('已复制本地地址，接收者仍需访问权限')
  } catch {
    dialog.value = '分享'
  }
}
function subpage(suffix: string) {
  router.push({
    path: root + props.item.id + '/' + suffix,
    query: historyMode.value || chosen.value ? { v: current.value?.n } : {},
  })
}
</script>
<template>
  <div class="doc" :class="{ sample: item.sample && mode === '源文件' && !chunk && !records }">
    <ConfirmBox
      v-if="mark"
      :title="mark === 'watching' ? '取消关注' : '取消收藏'"
      accept="确认取消"
      @close="mark = undefined"
      @confirm="unmark"
      >确认取消{{ mark === 'watching' ? '关注' : '收藏' }}「{{ item.name }}」？</ConfirmBox
    >
    <OnlineEditor
      v-if="dialog === '编辑文档' && item.access >= 4"
      :library="library"
      :item="item"
      :parent="item.parent"
      @close="dialog = ''"
    />
    <header class="fields toolbar">
      <button class="icon-btn" aria-label="← 返回" title="返回" @click="back"><ArrowLeft /></button>
      <div class="title">
        <h2 class="cut" :title="current?.title">
          {{ chunk ? '知识切片 · ' : records ? '审核记录 · ' : ''
          }}{{ current?.title ?? '来源版本暂不可访问' }}
        </h2>
        <small class="caption cut" v-if="current" :title="byline">{{ byline }}</small>
      </div>
      <template v-if="!chunk && !records && current">
        <button
          v-for="[key, label, icon] in [
            ['watching', '关注', Bell],
            ['favorite', '收藏', Star],
          ] as const"
          :key="key"
          class="icon-btn"
          :aria-label="label"
          :title="label"
          :aria-pressed="!!marks?.[key]"
          @click="toggleMark(key)"
        >
          <component :is="icon" />
        </button>
        <button
          class="icon-btn"
          title="文档点赞"
          aria-label="文档点赞"
          :aria-pressed="!!marks?.liked"
          :disabled="s.busy"
          @click="
            documentAction(library, {
              op: 'mark',
              item: item.id,
              key: 'liked',
              value: !marks?.liked,
            })
          "
        >
          <ThumbsUp />
        </button>
        <button class="icon-btn" title="分享" aria-label="分享" @click="share"><Share2 /></button>
        <button
          class="action primary"
          v-if="item.online && item.access >= 4 && !latest.due"
          @click="dialog = '编辑文档'"
        >
          编辑文档
        </button>
        <button
          v-if="!qa && item.access >= 3"
          class="action compact"
          @click="download()"
          :title="current.format === 'txt' ? '下载文本' : '下载源文件'"
        >
          <Download /><span>{{ current.format === 'txt' ? '下载文本' : '下载源文件' }}</span>
        </button>
        <button v-if="qa && editable && content" class="action" @click="dialog = '编辑 QA 对'">
          编辑 QA 对
        </button>
        <button v-if="editable && !qa" class="action" @click="edit('重命名')">重命名</button>
        <button v-if="item.access >= 5 && !historyMode" class="action" @click="dialog = '权限'">
          权限
        </button>
        <button
          class="action compact"
          title="历史版本"
          v-if="item.access >= 4"
          @click="dialog = '历史版本'"
        >
          <History /><span>历史版本</span>
        </button>
        <MoreMenu label="文档">
          <button
            class="action primary"
            v-if="item.online && item.access >= 4 && !latest.due"
            @click="dialog = '编辑文档'"
          >
            编辑文档
          </button>
          <button v-if="!qa && item.access >= 3" @click="download(true)">下载 Markdown</button>
          <template v-if="editable && current.publishedAt">
            <button
              v-for="k in ['设置生效时间', '标签设置', '元数据设置']"
              :key="k"
              @click="edit(k)"
            >
              {{ k }}
            </button></template
          >
          <button v-if="item.access >= 4" @click="subpage('admission-records')">审核记录</button>
          <button v-if="!historyMode && item.access >= 5" class="danger" @click="dialog = '删除'">
            删除
          </button>
          <button @click="dialog = '属性'">文档属性</button>
        </MoreMenu>
      </template>
    </header>
    <section v-if="records" class="inner stack">
      <section class="section stack" v-for="v in versions.slice().reverse()" :key="v.n">
        <div class="fields">
          <span class="tag">v{{ v.n }}</span
          ><strong>{{ v.submission?.title ?? v.title }}</strong
          ><span class="push">{{ v.admission }}</span>
        </div>
        <div v-if="v.review" class="stack">
          <strong>{{ v.policy }}</strong><span
            v-for="line in [...v.review.results, ...reviewNodes(v)]"
            :key="line"
            >{{ line }}</span
          ><span v-if="v.reason">{{ v.reason }}</span>
        </div>
        <span v-else
          >{{ v.policy }}　·　{{
            v.admission === '免准入'
              ? '未配置审核节点'
              : v.reviewed
                ? '节点 1 · 样例审核员通过 · ' + v.reviewed.replace('T', ' ')
                : '复核尚未完成'
          }}</span
        >
        <span class="caption" v-if="v.submission"
          >提交时标签　{{ v.submission.labels.join('、') || '无' }}　·　来源说明　{{
            v.submission.metadata || '无'
          }}</span
        >
        <span class="caption"
          ><span v-for="(value, field) in v.submission?.attributes" :key="field"
            >{{ field }}　{{ value }}　</span
          >提交人 {{ v.editor }}　{{ v.at.replace('T', ' ') }}　{{
            periodText(v.submission ?? v)
          }}　{{ v.stage }}</span
        >
      </section>
    </section>
    <div v-else-if="!current" class="inner">来源版本暂不可访问</div>
    <div v-else-if="error" class="inner">
      {{ error }} <button class="text-action" @click="load">重试</button>
    </div>
    <div v-else-if="!content" class="inner">正在读取文档…</div>
    <ChunkPage
      v-else-if="chunk"
      :key="current.n"
      :library="library"
      :item="item"
      :version="current"
      :parts="content.parts"
      :editable="editable && !!current.publishedAt"
    />
    <template v-else>
      <div
        class="fields status"
        v-if="historyMode || (current.attempts.length && item.access >= 4)"
      >
        <template v-if="historyMode"
          >正在查看历史版本 v{{ current.n }} · 只读
          <button class="text-action" @click="choose(latest)">返回最新版本</button></template
        >
        <TaskControl v-else :library="library" :item="item" detail />
      </div>
      <article v-if="qa" class="stack">
        <span class="caption">标准问题</span>
        <h1 ref="heading" tabindex="-1">{{ current.title }}</h1>
        <button class="plain" :aria-expanded="expanded" @click="expanded = !expanded">
          相似问题（{{ current.similar.length }}） {{ expanded ? '收起' : '展开' }}
        </button>
        <template v-if="expanded"
          ><span v-for="q in current.similar" :key="q">{{ q }}</span></template
        >
        <h3>答案</h3>
        <p>{{ content.text }}</p>
        <small class="caption"
          >{{ periodText(current) }}　{{ tagNames(item.labels) }}　{{ item.metadata }}</small
        >
      </article>
      <template v-else>
        <div class="fields switcher">
          <div class="tabs">
            <button
              v-for="m in ['源文件', 'Markdown', '对比']"
              :key="m"
              :aria-pressed="mode === m"
              @click="mode = m"
            >
              {{ m }}
            </button>
          </div>
          <span v-if="current.format === 'xlsx' || current.format === 'docx'" class="caption"
            >本地解析快照</span
          >
          <button class="plain push" @click="subpage('chunk')">
            <Layers :size="15" />知识切片
          </button>
        </div>
        <div class="panels" :class="{ split: mode === '对比' }">
          <div v-show="mode !== 'Markdown'" class="pane">
            <article class="stack sample-heading" v-if="samplePdf && pdfReady">
              <h1 ref="heading" tabindex="-1">{{ current.title }}</h1>
              <p>{{ original }}</p>
            </article>
            <Pdf
              :sample-url="sourcePath"
              v-if="current.format === 'pdf'"
              :key="current.n"
              embedded
              :source="content.blob"
              :initial="initial"
              @ready="showPdf"
            />
            <article v-else class="stack">
              <h1 ref="heading" tabindex="-1">{{ current.title }}</h1>
              <p>{{ original }}</p>
            </article>
          </div>
          <div class="pane markdown" v-if="mode !== '源文件'">
            <span class="caption">Markdown · v{{ current.n }}</span>
            <pre v-if="content.parts.length && content.text">
# {{ current.title }}{{ '\n\n' + content.text }}</pre>
            <p v-else>暂无解析结果，源文件仍可阅读。</p>
          </div>
        </div>
      </template>
    </template>
    <SurfaceLayer
      v-if="dialog === '历史版本' && item.access >= 4"
      title="历史版本"
      mode="drawer"
      :width="384"
      @close="dialog = ''"
    >
      <div class="kb stack">
        <div class="line">
          <strong>共 {{ versions.length }} 个版本</strong
          ><button
            v-if="!qa && !item.online && !latest.due"
            class="action primary"
            @click="dialog = '更新文件'"
          >
            更新文件
          </button>
        </div>
        <section class="section stack" v-for="v in versions.slice().reverse()" :key="v.n">
          <div class="line">
            <button class="text-action" @click="choose(v)">查看 v{{ v.n }}</button
            ><span class="tag" v-if="v.n === (item.published ?? (!item.versions ? 1 : 0))"
              >当前版本</span
            >
          </div>
          <p v-if="v.strategyVersion" class="caption">解析策略 · {{ v.strategyVersion }}</p>
          <p>{{ v.note || '暂无版本描述' }}</p>
          <span class="caption">{{ v.editor }} · {{ v.at.replace('T', ' ') }} · {{ v.stage }}</span>
          <span class="caption" v-for="(run, index) in v.attempts" :key="run.id"
            >第 {{ index + 1 }} 次 · {{ run.result ?? v.stage }}</span
          >
          <TaskControl
            v-if="v.n === latest.n && v.stage !== '处理完成'"
            :library="library"
            :item="item"
          />
        </section></div
    ></SurfaceLayer>
    <ImportDialog
      v-if="dialog === '更新文件' && item.access >= 4"
      :target="item"
      :library="library"
      :parent="item.parent"
      @close="dialog = '历史版本'"
      @done="choose(latest)"
    />
    <QaDialog
      v-if="dialog === '编辑 QA 对' && editable"
      :library="library"
      :parent="item.parent"
      :item="item"
      :text="content?.text"
      @close="dialog = ''"
      @done="dialog = ''"
    />
    <AccessWindow
      v-if="dialog === '权限' && item.access >= 5"
      :library="library"
      :target="item"
      @close="dialog = ''"
    />
    <Lifecycle
      :return-to="root + item.parent + '/folder'"
      v-if="dialog === '删除' && item.access >= 5"
      :library="library"
      :item="item"
      op="delete"
      @close="dialog = ''"
    />
    <SurfaceLayer
      v-if="['属性', '分享'].includes(dialog) && current"
      :title="dialog"
      @close="dialog = ''"
      ><input class="field" v-if="dialog === '分享'" :value="link" readonly />
      <div class="stack" v-else>
        <strong>{{ current.filename }}</strong><span>{{ periodText(current) }}</span
        ><span>标签　{{ tagNames(item.labels) || '无' }}</span
        ><span>元数据　{{ item.metadata || '无' }}</span
        ><span v-for="(v, k) in item.attributes" :key="k">{{ k }}　{{ v || '无' }}</span>
      </div></SurfaceLayer
    >
    <SurfaceLayer v-if="editing" :title="dialog" locked @close="requestClose">
      <form class="kb stack" @submit.prevent="save">
        <input v-if="dialog === '重命名'" class="field" aria-label="名称" v-model="name" />
        <PeriodFields v-else-if="dialog === '设置生效时间'" ref="fields" v-model="period" />
        <div class="fields" v-else-if="dialog === '标签设置'">
          <label
            v-for="x in s.data!.catalog.labels.filter(
              (x) => labels.includes(x.id) || (x.enabled && x.scopes.includes('文档')),
            )"
            :key="x.id"
            ><input type="checkbox" :value="x.id" v-model="labels" /> {{ x.name
            }}{{ !x.enabled || !x.scopes.includes('文档') ? ' · 已失效，请重选' : '' }}</label
          ><label v-for="tag in tags" :key="tag"
            ><input type="checkbox" :value="tag" v-model="labels" /> {{ tag }}</label
          >
        </div>
        <template v-else
          ><label class="label"
            >来源说明<textarea class="field" maxlength="200" v-model="metadata" /></label
          ><label
            class="label"
            v-for="f in library.fields?.filter((f) => f !== '来源说明')"
            :key="f"
            >{{ f
            }}{{ s.data!.catalog.fields.some((x) => x.name === f && x.enabled) ? '' : ' · 已停用'
            }}<FieldValue :name="f" v-model="attributes[f]" /></label
        ></template>
        <p class="field-error" v-if="issue">{{ issue }}</p>
        <div class="actions">
          <button type="button" class="action" @click="requestClose">取消</button
          ><button class="action solid" :disabled="s.busy">保存</button>
        </div>
      </form></SurfaceLayer
    >
    <ConfirmBox
      v-if="confirming"
      title="更改尚未保存"
      cancel="继续编辑"
      accept="放弃更改"
      @close="decide(false)"
      @confirm="decide(true)"
      >放弃后将丢失本次{{ dialog }}的修改。</ConfirmBox
    >
  </div>
</template>
<style scoped>
.doc {
  container: document-reader / inline-size;
  height: 100dvh;
  display: flex;
  flex-direction: column;
  overflow: auto;
}
.doc.sample {
  height: auto;
  min-height: 100dvh;
  overflow: visible;
}
.sample .panels,
.sample .pane {
  overflow: visible;
}
.sample-heading {
  padding-block: 18px;
}
.sample-heading p {
  font-size: 14px;
}
.toolbar,
.switcher,
.status {
  border-bottom: 1px solid var(--line);
  padding: 10px 22px;
  flex: none;
}
.toolbar {
  min-height: 77px;
}
.title {
  flex: 1;
  min-width: 135px;
}
.title small {
  display: block;
}
@container document-reader (max-width: 880px) {
  .doc .toolbar {
    gap: 4px;
    padding-inline: 12px;
  }
  .toolbar .action {
    padding-inline: 8px;
  }
  .toolbar .compact span {
    position: absolute;
    clip-path: inset(50%);
    width: 1px;
    height: 1px;
    overflow: hidden;
  }
}
.title h2 {
  margin-bottom: 4px;
}
.status {
  background: var(--soft);
  font-size: 13px;
}
.switcher {
  height: 44px;
  padding-block: 4px;
}
.tabs {
  padding: 3px;
  border-radius: 8px;
  background: var(--subtle);
}
.tabs button {
  padding: 5px 14px;
  color: var(--secondary);
  border-radius: 6px;
  font-size: 13px;
}
.tabs button[aria-pressed='true'] {
  background: white;
  color: var(--ink);
  box-shadow: 0 1px 4px #10182818;
}
.icon-btn[aria-pressed='true'] {
  color: var(--kb-accent);
  background: var(--tint);
}
.panels {
  display: flex;
  flex: 1;
  min-height: 0;
}
.pane {
  border-radius: 0;
  border: 0;
  flex: 0 0 100%;
  width: 100%;
  overflow: auto;
  min-width: 0;
}
.split .pane {
  flex: 0 0 50%;
  width: 50%;
}
.markdown {
  padding: 30px;
  background: #fafbfc;
  border-left: 1px solid var(--line);
}
article {
  max-width: 820px;
  overflow-wrap: anywhere;
  padding: 46px clamp(22px, 5vw, 78px);
  margin: 0 auto;
  width: 100%;
}
article h1 {
  outline: none;
}
article p,
pre {
  font-size: 16px;
  line-height: 1.9;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
pre {
  font-size: 14px;
  margin-top: 20px;
}
</style>
