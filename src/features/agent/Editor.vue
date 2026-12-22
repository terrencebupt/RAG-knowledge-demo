<script setup lang="ts">
import { computed, ref, watch, nextTick } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { ArrowLeft, ExternalLink, Bot } from 'lucide-vue-next'
import {
  bound,
  copy,
  fields,
  limits,
  mergeConfig,
  pagesFor,
  type Section,
  theme,
  unique,
  validColor,
  validateConfig,
  type Config,
  type Members as Grants,
} from '../../domain/agents'
import { beijing } from '../../domain/documents'
import { charCount } from '../../domain/knowledge'
import { useSession } from '../../application/session'
import { useDirtyGuard } from '../../ui/useDirtyGuard'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
import ConfirmBox from '../../ui/ConfirmBox.vue'
import WritingConfig from './WritingConfig.vue'
import TaskConfig from './TaskConfig.vue'
import Chat from './Chat.vue'
import Params from './Params.vue'
import Sources from './Sources.vue'
import Links from './Links.vue'
import Members from './Members.vue'
import Records from './Records.vue'
import { usePath, clipboard, send } from './shared'
const router = useRouter(),
  route = useRoute(),
  s = useSession(),
  id = String(route.params.appId ?? route.query.mjAppid)
const app = computed(() => s.data?.agents.find((a) => a.id === id && a.edit))
const manage = computed(() => !!app.value && app.value.level >= 3)
const sections = computed(() => pagesFor(app.value?.kind ?? '对话'))
const groups = computed(() => ({
  配置: sections.value,
  发布: ['发布渠道'],
  运营:
    app.value?.kind !== '对话'
      ? manage.value
        ? ['成员管理']
        : []
      : ['对话调试', ...(manage.value ? ['成员管理'] : []), '聊天历史', '反馈历史'],
}))
const page = ref<string>(
    route.query.section === '对话调试' && app.value?.kind === '对话' ? '对话调试' : '基础配置',
  ),
  debug = computed(() => page.value === '对话调试')
const editable = computed(
  () => sections.value.some((x) => x === page.value) || page.value === '成员管理',
)
const c = ref<Config>(),
  saved = ref<Config>(),
  grants = ref<Grants>({}),
  open = ref(false),
  original = ref(''),
  rev = ref(0),
  generation = ref(0)
const dialog = ref(''),
  error = ref(''),
  fail = ref(false),
  publishMode = ref('正常'),
  tag = ref(''),
  question = ref(''),
  color = ref(''),
  body = ref<HTMLElement>()
const labels: Partial<Record<keyof Config, string>> = {
  libraries: '关联知识库',
  space: '业务知识空间',
  model: '模型编码',
  creativity: '创造性',
  diversity: '多样性',
  rag: '启用 RAG',
  recall: '召回数量',
  limit: '上下文数量',
  weight: '混合检索权重',
  near: '邻近片数',
  rounds: '多轮轮次',
  aggregate: '聚合排序',
  rerank: '启用重排',
  rankModel: '重排模型',
  prompt: 'Prompt',
  name: '应用名称',
  description: '应用描述',
  tags: '应用标签',
  avatar: '头像',
  ...theme,
}
function describe(config: Config, k: keyof Config) {
  if (k === 'libraries')
    return (
      config.libraries
        .map((id) => s.data?.knowledge.libraries.find((l) => l.id === id)?.name ?? '失效来源')
        .join('、') || '未选择'
    )
  if (k === 'avatar') return config.avatar ? '自定义头像' : '默认头像'
  const value = config[k]
  return typeof value === 'boolean'
    ? value
      ? '开启'
      : '关闭'
    : String(value).slice(0, 120) || '未设置'
}
const previewText = ref('')
const sdk = computed(() => location.origin + usePath(id, app.value?.kind, 'sdk'))
const capture = () => JSON.stringify([c.value, grants.value, open.value])
const dirty = computed(() => !!app.value && !!c.value && original.value !== capture())
const changes = computed(() =>
  c.value && saved.value
    ? (Object.keys(c.value) as (keyof Config)[]).filter(
        (k) => JSON.stringify(c.value![k]) !== JSON.stringify(saved.value![k]),
      )
    : [],
)
const chosen = ref<(keyof Config)[]>([])
const lastDebug = computed(() =>
  app.value?.turns.findLast((t) => t.channel === '调试' && t.state === '已完成'),
)
const changedPages = computed(() =>
  sections.value.filter((section) =>
    fields[section].some(
      (k) =>
        JSON.stringify(app.value?.edit?.draft[k]) !== JSON.stringify(app.value?.edit?.live?.[k]),
    ),
  ),
)
function load() {
  const a = app.value
  if (!a?.edit) {
    c.value = undefined
    dialog.value = ''
    return
  }
  rev.value = a.revision
  c.value = copy(a.edit.draft)
  saved.value = copy(c.value)
  grants.value = copy(a.edit.members)
  open.value = a.edit.open
  color.value = c.value.color
  tag.value = question.value = error.value = ''
  original.value = capture()
  generation.value++
}
load()
watch(
  () => app.value?.level,
  () => {
    page.value = '基础配置'
    load()
  },
)
watch(
  () => app.value?.revision,
  () => {
    if (!dirty.value && !dialog.value) load()
  },
)
watch(
  () => JSON.stringify(app.value?.edit?.draft.links),
  () => {
    const latest = app.value?.edit
    if (!latest || !saved.value || !c.value || app.value?.revision !== rev.value) return
    // 只更新授权变化影响的导航，不丢弃其他页未保存的输入。
    const clean = !dirty.value
    if (clean || page.value !== '导航配置') {
      saved.value.links = copy(latest.draft.links)
      c.value.links = copy(latest.draft.links)
      if (clean) original.value = capture()
    }
  },
)
watch(
  () => c.value?.color,
  (value) => {
    if (value && validColor(value)) color.value = value
  },
)
function switchPage(next: string) {
  page.value = next
  load()
  body.value?.scrollTo(0, 0)
}
let pending = ''
const { confirming, requestClose, decide } = useDirtyGuard(dirty, () => {
  switchPage(pending)
  pending = ''
})
function go(next: string) {
  if (next === page.value) return
  pending = next
  requestClose()
}
function leave(ok: boolean) {
  if (ok) load()
  decide(ok)
  if (ok && pending) switchPage(pending)
  pending = ''
}
function issue(message: string) {
  error.value = message
  nextTick(() => body.value?.querySelector<HTMLElement>('[role=alert]')?.focus())
  return false
}
async function save(include?: (keyof Config)[]) {
  if (!c.value || !saved.value || !app.value || s.busy) return false
  if (fail.value) {
    fail.value = false
    return issue('模拟保存失败，输入已保留')
  }
  const config = include ? mergeConfig(saved.value, c.value, include) : c.value
  const section = page.value as Section | '对话调试'
  const invalid = validateConfig(config, debug.value ? '参数配置' : page.value, s.data!.catalog)
  if (invalid) return issue(invalid)
  const revision = rev.value
  const ok = await send(
    page.value === '成员管理'
      ? { id, op: 'members', members: grants.value, open: open.value, revision }
      : { id, op: 'save', page: section, config, revision },
  )
  if (!ok) return issue(s.notice)
  load()
  return true
}
async function act(op: 'delete' | 'sdk' | 'publish') {
  dialog.value = ''
  if (op === 'publish' && publishMode.value === '模拟发布失败')
    return issue('发布失败，上一发布版继续服务')
  if (!(await send({ op, id, revision: rev.value }))) return issue(s.notice)
  if (op === 'delete') await router.replace('/agent')
  else {
    load()
    if (op === 'publish' && publishMode.value === '模拟响应丢失')
      s.notify('已核对发布记录，当前 a' + app.value?.version)
  }
}
async function avatar(e: Event) {
  const el = e.target as HTMLInputElement,
    file = el.files?.[0]
  el.value = ''
  if (!file) return
  if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 1048576)
    return issue('头像仅支持不超过 1 MB 的 JPG、PNG')
  const state = c.value!
  const reader = new FileReader()
  reader.onload = () => {
    state.avatar = String(reader.result)
    error.value = ''
  }
  reader.readAsDataURL(file)
}
function add(key: 'tags' | 'questions') {
  const value = key === 'tags' ? tag : question
  c.value![key] = unique([...c.value![key], value.value])
  value.value = ''
}
function back() {
  if (history.state.back === '/agent') router.back()
  else router.push('/agent')
}
</script>
<template>
  <div v-if="app && c" class="ag ag-editor">
    <header class="fields">
      <button class="icon-btn" aria-label="返回智能体" @click="back"><ArrowLeft /></button
      ><b>{{ c.name }}</b
      ><span class="ag-tag">{{ app.version ? '已发布 a' + app.version : '未发布' }}</span
      ><small v-if="dirty">未保存</small>
      <RouterLink v-if="app.display" class="text-action ag-push" :to="usePath(id, app.kind)"
        >应用首页 <ExternalLink :size="14"
      /></RouterLink>
    </header>
    <div class="ag-layout">
      <aside class="ag-side">
        <template v-for="(items, label) in groups" :key="label"
          ><h4>{{ label }}</h4>
          <button
            v-for="v in items"
            :key="v"
            :disabled="s.busy"
            @click="go(v)"
            :class="{ selected: page === v }"
          >
            {{ v }}
          </button></template
        >
      </aside>
      <main ref="body" :class="{ testing: debug }">
        <div class="fields ag-heading">
          <h2>{{ page }}</h2>
          <template v-if="editable"
            ><button class="action ag-push" @click="load">重置</button
            ><button class="action solid" @click="save()" :disabled="s.busy">保存</button></template
          >
          <template v-if="debug"
            ><small>本地模拟 · {{ beijing(app.updated) }}</small
            ><button class="action ag-push" @click="dirty ? (dialog = 'reload') : load()">
              刷新配置</button
            ><button
              v-if="manage"
              class="action solid"
              @click="
                () => {
                  chosen = [...changes]
                  dialog = 'include'
                }
              "
            >
              发布配置
            </button></template
          >
        </div>
        <div v-if="rev !== app.revision" class="ag-warning">
          版本冲突，当前已保存 r{{ app.revision }}。<button
            class="text-action"
            @click="dialog = 'compare'"
          >
            对照并重载
          </button>
        </div>
        <p v-if="error" class="ag-warning" role="alert" tabindex="-1">{{ error }}</p>
        <div class="stack" :class="{ 'ag-form': editable }">
          <template v-if="page === '基础配置'">
            <div class="fields">
              <img v-if="c.avatar" class="ag-glyph" :src="c.avatar" alt="" /><span
                v-else
                class="ag-glyph"
                ><Bot
              /></span>
              <label class="action"
                >上传头像<input
                  type="file"
                  hidden
                  accept="image/png,image/jpeg"
                  @change="avatar" /></label
              ><small>建议 JPG 或 PNG，1 MB 以内</small>
            </div>
            <label
              >应用名称 * <small>{{ charCount(c.name) }}/100</small
              ><input class="field" v-model="c.name" placeholder="应用名称"
            /></label>
            <label
              >应用描述 * <small>{{ charCount(c.description) }}/200</small
              ><textarea
                class="field"
                style="height: 64px"
                v-model="c.description"
                placeholder="请介绍应用的能力与适用场景"
              />
            </label>
            <div
              class="fields"
              v-if="s.data!.catalog.labels.some((t) => t.enabled && t.scopes.includes('应用'))"
            >
              可用标签<button
                class="text-action"
                v-for="v in s.data!.catalog.labels.filter(
                  (t) => t.enabled && t.scopes.includes('应用') && !c!.tags.includes(t.id),
                )"
                :key="v.id"
                @click="c.tags.push(v.id)"
              >
                {{ v.name }}
              </button>
            </div>
            <form class="fields" @submit.prevent="add('tags')">
              应用标签<button
                v-for="(x, i) in c.tags"
                :key="x"
                type="button"
                class="ag-tag"
                @click="c.tags.splice(i, 1)"
              >
                {{ s.data!.catalog.labels.find((t) => t.id === x)?.name ?? x
                }}{{
                  s.data!.catalog.labels.some(
                    (t) => t.id === x && (!t.enabled || !t.scopes.includes('应用')),
                  )
                    ? ' · 已失效，请重选'
                    : ''
                }}
                ×</button
              ><input
                style="width: 160px"
                class="field"
                placeholder="输入标签"
                v-model="tag"
              /><button class="text-action">添加标签</button>
            </form>

            <div v-if="manage" class="ag-row fields">
              开发信息 <code>DEMO-••••-INVALID</code
              ><button class="text-action" @click="clipboard('DEMO-ONLY-INVALID')">
                复制演示文本
              </button>
            </div>
            <div v-if="app.level === 4" class="ag-row fields">
              删除应用<small>删除后所有分享链接将失效</small
              ><button
                class="action ag-push"
                style="color: var(--danger)"
                @click="dialog = 'delete'"
              >
                删除
              </button>
            </div>
          </template>
          <Sources v-else-if="page === '知识配置'" v-model="c" :key="generation" />
          <Params v-else-if="page === '参数配置'" v-model="c" :prompts="app.edit!.prompts" />
          <template v-else-if="page === '界面配置'">
            <button class="action ag-push" @click="dialog = 'preview'">预览界面</button>
            <div class="ag-pairs">
              <label v-for="(label, k) in theme" :key="k"
                >{{ label }} <small>{{ charCount(c[k]) }}/{{ limits(k) }}</small
                ><input class="field" v-model="c[k]" /></label
              ><label>主题颜色<input class="field" v-model="c.color" /></label>
            </div>
            <div class="fields">
              <input
                type="color"
                :value="color"
                aria-label="选择颜色"
                @input="c.color = ($event.target as HTMLInputElement).value"
              /><button class="text-action" @click="c.color = saved!.color">恢复颜色</button>
            </div>
            <form class="fields" @submit.prevent="add('questions')">
              <input
                class="field"
                style="flex: 1"
                placeholder="开场提问"
                v-model="question"
              /><button class="action">添加开场问题</button>
            </form>
            <div class="fields" v-for="(q, i) in c.questions" :key="q">
              {{ q
              }}<button
                class="text-action ag-push"
                :disabled="!i"
                @click="c.questions.splice(i - 1, 0, ...c.questions.splice(i, 1))"
              >
                上移</button
              ><button @click="c.questions.splice(i, 1)">移除</button>
            </div>
          </template>
          <WritingConfig v-else-if="page === '写作配置' && c.writing" v-model="c.writing" />
          <TaskConfig v-else-if="page === '任务配置' && c.task" v-model="c.task" />
          <Links v-else-if="page === '导航配置'" v-model="c.links" />
          <Members
            v-else-if="page === '成员管理'"
            v-model="grants"
            v-model:open="open"
            :owner="app.owner"
          />
          <template v-else-if="page === '发布渠道'">
            <div class="ag-row fields">
              <b>{{ app.version ? '站内版本 a' + app.version : '尚未发布' }}</b>
              <select v-if="manage" class="field ag-push" style="width: auto" v-model="publishMode">
                <option>正常</option>
                <option>模拟发布失败</option>
                <option>模拟响应丢失</option>
              </select>
              <button
                class="action solid"
                v-if="manage"
                :disabled="s.busy"
                @click="dialog = 'publish'"
              >
                发布配置
              </button>
            </div>
            <div class="ag-row stack">
              <div class="fields">
                <b>SDK 分享链接</b><span class="ag-tag">{{ app.sdk ? '已启用' : '已停用' }}</span
                ><button v-if="manage" class="action ag-push" @click="act('sdk')">
                  {{ app.sdk ? '停用' : '启用' }}渠道
                </button>
              </div>
              <div v-if="app.sdk && app.version" class="fields">
                <code>{{ sdk }}</code><button class="text-action" @click="clipboard(sdk)">
                  复制链接</button
                ><RouterLink class="text-action" :to="usePath(id, app.kind, 'preview')"
                  >预览</RouterLink
                >
              </div>
              <p v-else>{{ app.version ? '渠道已停用' : '发布后可用' }}</p>
              <button
                v-if="app.kind === '对话'"
                class="text-action ag-push"
                @click="go('界面配置')"
              >
                界面配置
              </button>
              <RouterLink v-else class="text-action" :to="usePath(id, app.kind, 'debug')"
                >调试保存稿</RouterLink
              >
            </div>
          </template>
          <div v-else-if="debug" class="ag-debug">
            <div class="stack">
              <Params v-model="c" :prompts="app.edit!.prompts" /><Sources
                v-model="c"
                :key="generation"
              />
            </div>
            <Chat :app="app" channel="调试" :debug="c" />
          </div>
          <Records v-else :key="page" :app="app" :feedback="page === '反馈历史'" />
          <label class="caption" v-if="editable"
            ><input type="checkbox" v-model="fail" />模拟本次保存失败</label
          >
        </div>
      </main>
    </div>
    <SurfaceLayer v-if="confirming" title="有未保存的修改" locked @close="leave(false)">
      {{ error || '离开前要保存当前页吗？'
      }}<template #actions
        ><button class="action" @click="leave(false)">继续编辑</button
        ><button class="action" @click="leave(true)">放弃更改</button
        ><button class="action solid" @click="save().then((ok) => ok && leave(true))">
          保存后继续
        </button></template
      >
    </SurfaceLayer>
    <ConfirmBox
      v-if="dialog === 'delete'"
      title="删除应用？"
      accept="确认删除"
      @close="dialog = ''"
      @confirm="act('delete')"
      >{{ app.edit!.draft.name }} · SDK {{ app.sdk ? '开启' : '关闭' }} ·
      {{ app.turns.length }} 条关联记录。知识库与文档不受影响。</ConfirmBox
    >
    <ConfirmBox
      v-if="dialog === 'publish'"
      title="发布配置？"
      accept="确认发布"
      @close="dialog = ''"
      @confirm="act('publish')"
      ><div class="stack">
        <b>{{ app.edit!.draft.name }} · 站内{{ app.sdk ? '与 SDK' : '' }}</b>
        <p>{{ changedPages.join('、') || '没有配置变化' }}</p>
        <p v-if="app.kind === '对话'">
          上次调试 · {{ lastDebug ? beijing(lastDebug.time) : '尚未调试' }}
        </p>
        <p v-if="c.rag">关联 {{ bound(c).length }} 个来源，空库或未生效文档不会产生引用。</p>
      </div></ConfirmBox
    >
    <ConfirmBox
      v-if="dialog === 'reload'"
      title="放弃临时调整？"
      accept="刷新配置"
      @close="dialog = ''"
      @confirm="
        () => {
          load()
          dialog = ''
        }
      "
    />
    <ConfirmBox
      v-if="dialog === 'compare'"
      title="最新保存稿"
      accept="重载"
      @close="dialog = ''"
      @confirm="
        () => {
          load()
          dialog = ''
        }
      "
      ><p v-for="k in changes" :key="k">
        {{ labels[k] ?? k }} · {{ describe(c, k) }} → {{ describe(app.edit!.draft, k) }}
      </p></ConfirmBox
    >
    <ConfirmBox
      v-if="dialog === 'include'"
      title="选择纳入保存稿的修改"
      accept="保存并检查"
      @close="dialog = ''"
      @confirm="
        () => {
          dialog = ''
          save(chosen).then((ok) => {
            if (ok) dialog = 'publish'
          })
        }
      "
    >
      <div class="stack">
        <label v-for="k in changes" :key="k"
          ><input type="checkbox" v-model="chosen" :value="k" />{{ labels[k] ?? k }} ·
          {{ describe(saved!, k) }} → {{ describe(c, k) }}</label
        >
        <p v-if="!changes.length">当前调试配置与保存稿一致。</p>
      </div></ConfirmBox
    >
    <SurfaceLayer v-if="dialog === 'preview'" title="界面预览" @close="dialog = ''"
      ><div class="stack" :style="{ color }">
        <b>{{ c.title || c.name }}</b>{{ c.welcome
        }}<button v-for="q in c.questions" :key="q" @click="previewText = q">{{ q }}</button
        ><input class="field" v-model="previewText" :placeholder="c.first" /><small
          >{{ c.hint }} {{ c.signature }}</small
        >
      </div></SurfaceLayer
    >
  </div>
  <div v-else class="ag-empty">
    应用不存在或无权编辑。<RouterLink class="text-action" to="/agent">返回智能体</RouterLink>
  </div>
</template>
