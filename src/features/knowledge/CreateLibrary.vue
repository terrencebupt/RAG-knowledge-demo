<script setup lang="ts">
import { computed, ref, nextTick } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowLeft, BookOpen, Database, Table2, CheckCircle2, Info } from 'lucide-vue-next'
import { draft, validateDraft, types, scopes, chunks, charCount } from '../../domain/knowledge'
import { useSession } from '../../application/session'
import { useDirtyGuard } from '../../ui/useDirtyGuard'
import ConfirmBox from '../../ui/ConfirmBox.vue'
import GrantEditor from './GrantEditor.vue'
import './library.css'
const s = useSession(),
  router = useRouter()
const d = ref(draft()),
  config = computed(() => d.value.config!)
config.value.strategy = s.data!.catalog.defaultStrategy
const baseline = JSON.stringify(d.value)
const id = crypto.randomUUID(),
  done = ref(false),
  submitted = ref(false),
  error = ref('')
const categories = computed(() => s.data!.knowledge.categories)
const issues = computed(() => validateDraft(d.value, categories.value, s.data!.catalog))
const steps = computed(() => [
  !issues.value.name && !issues.value.intro && !issues.value.category,
  true,
  !Object.keys(issues.value).some((key) => !['name', 'intro', 'category'].includes(key)),
])
const dirty = computed(() => !done.value && baseline !== JSON.stringify(d.value))
const { confirming, decide } = useDirtyGuard(dirty, () => {})
const duplicate = computed(() =>
  s.data!.knowledge.libraries.some((l) => l.name === d.value.name.trim()),
)
function toggle(t: string) {
  const list = d.value.tags
  const i = list.indexOf(t)
  if (i < 0) list.push(t)
  else list.splice(i, 1)
}
async function submit() {
  if (s.busy || done.value) return
  submitted.value = true
  const first = Object.keys(issues.value)[0]
  if (first) {
    await nextTick()
    const field = document.getElementById('kb-' + first)
    field?.focus()
    field?.scrollIntoView({ block: 'center' })
    return
  }
  const ok = await s.act({ kind: 'knowledge', command: { op: 'create', id, draft: d.value } })
  if (!ok) {
    error.value = s.notice
    return
  }
  done.value = true
  await router.replace('/knowledge/' + id + '/home')
}
</script>
<template>
  <div class="kb create">
    <header class="line">
      <div class="fields">
        <button class="icon-btn" aria-label="返回知识库" @click="router.push('/knowledge')">
          <ArrowLeft />
        </button>
        <h1>创建知识库</h1>
      </div>
      <button class="action primary" :disabled="s.busy || done" @click="submit">
        {{ s.busy ? '提交中…' : '提交' }}
      </button>
    </header>
    <div class="builder">
      <div class="stack">
        <section class="section stack">
          <h2>基础配置</h2>
          <h3>知识库类型 <i>*</i></h3>
          <div class="choices">
            <button
              v-for="(t, i) in types"
              :key="t"
              :aria-pressed="d.type === t"
              @click="d.type = t"
            >
              <component :is="[BookOpen, Database, Table2][i]" :size="20" /><strong>{{ t }}</strong
              ><small>{{
                ['管理文档、图片与问答', '连接关系型数据源', '管理结构化表格数据'][i]
              }}</small>
            </button>
          </div>
          <div class="two">
            <label class="label"
              ><span class="line"
                ><span>知识库名称 <i>*</i></span
                ><small class="caption">{{ charCount(d.name) }}/100</small></span
              >
              <input
                class="field"
                id="kb-name"
                v-model="d.name"
                placeholder="请输入知识库名称"
                aria-label="知识库名称"
                :aria-invalid="submitted && !!issues.name"
              />
              <small class="field-error" v-if="submitted && issues.name">{{
                issues.name
              }}</small><small v-if="duplicate" class="caption"
                >已有同名知识库，将按 ID 区分。</small
              ></label
            >
            <label class="label"
              >分类<select class="field" aria-label="分类" id="kb-category" v-model="d.category">
                <option value="">请选择分类</option>
                <option v-for="c in categories" :key="c">{{ c }}</option>
              </select></label
            >
          </div>
          <label class="label"
            ><span class="line"
              >简介<small class="caption">{{ charCount(d.intro) }}/255</small></span
            ><textarea
              class="field"
              id="kb-intro"
              v-model="d.intro"
              aria-label="简介"
              placeholder="介绍知识库的内容与用途"
              :aria-invalid="submitted && !!issues.intro"
            ></textarea
            ><small class="field-error" v-if="submitted && issues.intro">{{
              issues.intro
            }}</small></label
          >
          <div class="chips">
            标签<button
              v-for="t in s.data!.catalog.tags.filter((v) => v.enabled)"
              :key="t.value"
              :aria-pressed="d.tags.includes(t.value)"
              @click="toggle(t.value)"
            >
              {{ t.name }}
            </button>
          </div>
        </section>
        <section class="section stack">
          <h2>权限配置</h2>
          <div class="fields">
            <label v-for="v in scopes" :key="v"
              ><input type="radio" v-model="d.scope" :value="v" /> {{ v }}</label
            >
          </div>
          <label><input type="checkbox" v-model="d.external" /> 支持企业外部人员查看</label>
          <GrantEditor owner="a" :external="d.external" v-model="d.grants" />
        </section>
        <section class="section stack">
          <h2>解析配置</h2>
          <p class="muted" v-if="d.type === types[1]">
            直连库创建后再选择模拟数据源，本次不保存文档分块和解析配置。
          </p>
          <template v-else>
            <div class="two">
              <label class="label"
                >Embedding 模型 *<select class="field" v-model="config.embedding" id="kb-embedding">
                  <option value="">请选择模型</option>
                  <option v-for="m in s.data!.catalog.embedding" :key="m">{{ m }}</option>
                </select></label
              >
              <label class="label"
                >解析策略 *<select class="field" v-model="config.strategy" id="kb-strategy">
                  <option value="">请选择策略</option>
                  <option v-for="m in s.data!.catalog.strategies" :key="m">{{ m }}</option>
                </select></label
              >
            </div>
            <p class="caption">
              PDF、Word、PPT、OFD、EPUB、XMind、TXT 提取文本，Excel 按表格解析。配置仅供本地模拟。
            </p>
            <h3>数据处理</h3>
            <label class="label"
              >模型<select id="kb-model" class="field" v-model="config.model">
                <option v-for="v in s.data!.catalog.llm" :key="v">{{ v }}</option>
              </select></label
            >
            <div v-for="key in ['creativity', 'diversity'] as const" :key="key" class="fields">
              {{ key === 'creativity' ? '创造性' : '多样性'
              }}<input
                style="flex: 1"
                type="range"
                v-model.number="config[key]"
                min="0"
                max="100"
              /><input
                class="field"
                style="width: 90px"
                type="number"
                :id="'kb-' + key"
                v-model.number="config[key]"
                min="0"
                max="100"
              />
            </div>
            <label class="label"
              >摘要生成文本<textarea
                v-model="config.summary"
                class="field"
                placeholder="留空使用默认摘要提示"
              ></textarea>
            </label>
            <h3>分块策略</h3>
            <div class="chips">
              <button
                v-for="v in chunks"
                :key="v"
                :aria-pressed="config.chunk === v"
                @click="config.chunk = v"
              >
                {{ v }}
              </button>
            </div>
            <div v-if="chunks.slice(0, 2).includes(config.chunk)" class="two">
              <label class="label"
                >分块长度<input
                  class="field"
                  id="kb-length"
                  type="number"
                  v-model.number="config.length"
              /></label>
              <label class="label"
                >重叠长度<input
                  class="field"
                  id="kb-overlap"
                  type="number"
                  v-model.number="config.overlap"
              /></label>
            </div>
            <label v-else-if="config.chunk === chunks[2]" class="label"
              >分隔符<input class="field" id="kb-separator" v-model="config.separator"
            /></label>
            <p v-else class="caption">使用所选数据处理模型分块。</p>
          </template>
        </section>
      </div>
      <aside class="section stack">
        <h2>创建进度</h2>
        <progress :value="steps.filter(Boolean).length" max="3"></progress>
        <div v-for="(label, i) in ['基础配置', '权限配置', '解析配置']" :key="label" class="line">
          {{ label }}<CheckCircle2 v-if="steps[i]" color="#24805b" :size="17" /><small
            v-else
            class="caption"
            >待完善</small
          >
        </div>
        <p role="alert" class="field-error" v-if="error">{{ error }}</p>
        <p class="caption" :class="{ 'field-error': submitted }" v-for="v in issues" :key="v">
          {{ !submitted && !d.name ? '请填写知识库名称' : v }}
        </p>
        <div class="subtle stack">
          <h3><Info :size="16" /> 创建建议</h3>
          <p class="muted">类型创建后不可更改。成员可见适合限定资料使用范围。</p>
          <p class="muted">选择与检索场景匹配的向量模型，模型维度变更后需重新处理资料。</p>
          <p v-if="d.type !== types[1]" class="caption">
            {{ config.chunk }} · {{ config.length }} / {{ config.overlap }}
          </p>
        </div>
      </aside>
    </div>
    <ConfirmBox
      v-if="confirming"
      title="更改尚未保存"
      accept="放弃更改"
      cancel="继续编辑"
      @close="decide(false)"
      @confirm="decide(true)"
      >离开将清除当前建库草稿。</ConfirmBox
    >
  </div>
</template>
<style scoped>
.create {
  width: min(calc(100% - 48px), 1248px);
  margin: auto;
  padding-bottom: 40px;
}
header {
  height: 89px;
  position: sticky;
  top: 0;
  z-index: 1;
  background: white;
}
.builder {
  display: grid;
  grid-template-columns: minmax(0, 821fr) minmax(260px, 395fr);
  gap: 32px;
  align-items: start;
}
aside {
  position: sticky;
  top: 89px;
}
.choices {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
}
.choices button {
  display: grid;
  text-align: left;
  gap: 7px;
  background: var(--aside);
  border: 1px solid var(--line);
  padding: 16px;
  border-radius: 12px;
}
.choices button[aria-pressed='true'] {
  border-color: var(--kb-accent);
  background: var(--tint);
  color: var(--kb-accent);
}
.choices small {
  color: var(--muted);
}
progress {
  width: 100%;
  height: 9px;
  accent-color: var(--kb-accent);
}
i {
  color: var(--danger);
}
</style>
