<script setup lang="ts">
import { ref, computed } from 'vue'
import { useRouter } from 'vue-router'
import { useSession } from '../../application/session'
import { tags, validateDraft, charCount, type LibraryView } from '../../domain/knowledge'
import { useDirtyGuard } from '../../ui/useDirtyGuard'
import ConfirmBox from '../../ui/ConfirmBox.vue'
import { change } from './library'
const props = defineProps<{ library: LibraryView }>()
const s = useSession(),
  router = useRouter()
function values() {
  const { name, category, intro, tags } = props.library
  return { name, category, intro, tags: [...tags] }
}
const form = ref(values()),
  original = ref(values()),
  revision = ref(props.library.revision)
const issue = ref(''),
  confirm = ref(false)
const categories = computed(() => [
  ...new Set([...s.data!.knowledge.categories, props.library.category].filter(Boolean)),
])
const fields = { name: '名称', category: '分类', intro: '简介', tags: '标签' }
const changed = computed(() =>
  Object.entries(fields)
    .filter(([key]) => {
      const k = key as keyof typeof fields
      return JSON.stringify(form.value[k]) !== JSON.stringify(original.value[k])
    })
    .map(([, name]) => name),
)
let pendingSave: Promise<void> | undefined
const { confirming, decide } = useDirtyGuard(
  computed(() => !!changed.value.length),
  () => {},
  () => pendingSave,
)
function load() {
  form.value = values()
  original.value = values()
  revision.value = props.library.revision
  issue.value = ''
}
function submit() {
  issue.value =
    Object.values(validateDraft({ ...props.library, ...form.value }, categories.value))[0] ?? ''
  if (!issue.value) confirm.value = true
}
function save() {
  pendingSave = write().finally(() => (pendingSave = undefined))
}
async function write() {
  confirm.value = false
  if (await change(props.library, { op: 'describe', ...form.value }, revision.value)) load()
  else issue.value = s.notice
}
</script>
<template>
  <form class="inner stack" @submit.prevent="submit">
    <div class="line">
      <h1>基础配置</h1>
      <div class="fields">
        <button type="button" class="action" @click="router.push('/knowledge')">返回库列表</button>
        <button class="action primary" :disabled="!changed.length || s.busy">保存</button>
      </div>
    </div>
    <div class="section stack">
      <div class="fields">
        <strong>{{ library.type }}</strong><span class="tag-small">{{ library.scope }}</span
        ><small class="caption">ID {{ library.id }}</small>
      </div>
      <div class="two">
        <label class="label">知识库名称<input class="field" v-model="form.name" required /></label>
        <label class="label"
          >分类<select class="field" aria-label="分类" v-model="form.category">
            <option value="">未分类</option>
            <option v-for="c in categories" :key="c">{{ c }}</option>
          </select></label
        >
      </div>
      <label class="label"
        >简介<textarea class="field" v-model="form.intro"></textarea
        ><small class="caption">{{ charCount(form.intro) }}/255</small></label
      >
      <div class="fields">
        标签<label v-for="t in tags" :key="t"
          ><input type="checkbox" v-model="form.tags" :value="t" /> {{ t }}</label
        >
      </div>
      <p role="alert" class="field-error" v-if="issue">{{ issue }}</p>
      <div class="fields" v-if="revision !== library.revision">
        内容已更新，请重新载入后核对<button class="action" type="button" @click="load">
          重新载入
        </button>
      </div>
    </div>
    <div class="section stack" v-if="library.config">
      <h2>当前解析配置</h2>
      <p>
        {{ library.config.embedding }} · {{ library.config.strategy }} · {{ library.config.model }}
      </p>
      <p>
        {{ library.config.chunk }}　{{ library.config.length }}　{{ library.config.overlap }}　{{
          library.config.separator
        }}
      </p>
    </div>
    <ConfirmBox
      v-if="confirm"
      title="更新基础配置"
      accept="确认保存"
      @close="confirm = false"
      @confirm="save"
      >更改{{ changed.join('、') }}后，库列表和搜索将使用新信息，文档版本保持不变。</ConfirmBox
    >
    <ConfirmBox
      v-if="confirming"
      title="更改尚未保存"
      accept="放弃更改"
      cancel="继续编辑"
      @close="decide(false)"
      @confirm="decide(true)"
      >离开将放弃当前修改。</ConfirmBox
    >
  </form>
</template>
