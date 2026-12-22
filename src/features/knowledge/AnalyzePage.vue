<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  chunks,
  validateDraft,
  initialConfig,
  type Config,
  type LibraryView,
} from '../../domain/knowledge'
import { saveAdvanced, useLibrary } from './library'
import ConfirmBox from '../../ui/ConfirmBox.vue'
import { useDirtyGuard } from '../../ui/useDirtyGuard'
const props = defineProps<{ library: LibraryView }>()
const { s } = useLibrary(),
  revision = ref(props.library.revision),
  confirm = ref(false)
const form = ref({ ...initialConfig(), ...props.library.config! })
const original = ref({ ...form.value })
const names = {
  embedding: 'Embedding 模型',
  strategy: '解析策略',
  model: '数据处理模型',
  creativity: '创造性',
  diversity: '多样性',
  summary: '摘要文本',
  chunk: '分块策略',
  length: '分块长度',
  overlap: '重叠长度',
  separator: '分隔符',
}
const changes = computed(() =>
  (Object.keys(names) as (keyof Config)[]).filter(
    (k) =>
      original.value[k] !== form.value[k] &&
      (!['length', 'overlap'].includes(k) || numeric.value) &&
      (k !== 'separator' || form.value.chunk === '分隔符'),
  ),
)
const numeric = computed(() => chunks.slice(0, 2).includes(form.value.chunk))
const dirty = computed(() => changes.value.length > 0)
const { confirming, decide } = useDirtyGuard(dirty, () => {})
const errors = computed(() =>
  Object.values(
    validateDraft(
      { ...props.library, config: form.value },
      s.data!.knowledge.categories,
      s.data!.catalog,
    ),
  ),
)
function reset() {
  form.value = { ...initialConfig(), ...props.library.config! }
  original.value = { ...form.value }
  revision.value = props.library.revision
}
async function save() {
  confirm.value = false
  if (await saveAdvanced(props.library, { op: 'config', config: form.value }, revision.value))
    reset()
}
</script>
<template>
  <div class="inner stack">
    <div class="line">
      <h1>
        解析配置 <small class="caption">v{{ (library.configHistory?.length ?? 0) + 1 }}</small>
      </h1>
      <div class="fields">
        <button class="action" @click="reset">取消更改</button
        ><button
          class="action primary"
          :disabled="!!errors.length || !dirty || s.busy"
          @click="confirm = true"
        >
          保存配置
        </button>
      </div>
    </div>
    <section class="section stack">
      <h2>检索与解析</h2>
      <div class="two">
        <label class="label"
          >Embedding 模型<select class="field" v-model="form.embedding">
            <option
              v-if="!s.data!.catalog.embedding.includes(form.embedding)"
              disabled
              :value="form.embedding"
            >
              {{ form.embedding }} · 已下架，请重选
            </option>
            <option v-for="v in s.data!.catalog.embedding" :key="v">{{ v }}</option>
          </select></label
        ><label class="label"
          >解析策略<select class="field" v-model="form.strategy">
            <option v-for="v in s.data!.catalog.strategies" :key="v">{{ v }}</option>
          </select></label
        >
      </div>
      <small class="caption"
        >PDF 按页提取文字，TXT 使用 UTF-8，DOCX 和 XLSX
        读取内置样例快照。模型调用由本地规则模拟。</small
      >
    </section>
    <section class="section stack">
      <h2>数据处理</h2>
      <div class="two">
        <label class="label"
          >数据处理模型<select v-model="form.model" class="field">
            <option value="">请选择模型</option>
            <option
              v-if="form.model && !s.data!.catalog.llm.includes(form.model)"
              disabled
              :value="form.model"
            >
              {{ form.model }} · 已下架，请重选
            </option>
            <option v-for="v in s.data!.catalog.llm" :key="v">{{ v }}</option>
            <option disabled>旧版模型 · 已停用</option>
          </select></label
        ><label class="label"
          >摘要生成文本<input class="field" placeholder="留空使用样例默认值" v-model="form.summary"
        /></label>
      </div>
      <div class="two">
        <div class="line" v-for="key in ['creativity', 'diversity'] as const" :key="key">
          {{ names[key]
          }}<input
            style="flex: 1; min-width: 60px"
            type="range"
            min="0"
            max="100"
            :aria-label="names[key] + '滑块'"
            v-model.number="form[key]"
          /><input
            style="width: 88px"
            class="field"
            type="number"
            :aria-label="names[key]"
            v-model.number="form[key]"
          />
        </div>
      </div>
    </section>
    <section class="section stack">
      <h2>分块策略</h2>
      <div class="chips">
        <button
          v-for="v in chunks"
          :key="v"
          :aria-pressed="form.chunk === v"
          @click="form.chunk = v"
        >
          {{ v }}
        </button>
      </div>
      <div class="two" v-if="numeric">
        <label class="label"
          >分块长度<input class="field" type="number" v-model.number="form.length" /></label
        ><label class="label"
          >重叠长度<input class="field" type="number" v-model.number="form.overlap"
        /></label>
      </div>
      <label v-else-if="form.chunk === '分隔符'" class="label"
        >分隔符<input class="field" v-model="form.separator" placeholder="输入分隔符，支持 \n"
      /></label>
      <small v-else class="caption">使用所选数据处理模型模拟分块</small>
    </section>
    <p v-for="e in errors" :key="e" class="field-error">{{ e }}</p>
    <ConfirmBox
      v-if="confirm"
      title="更新解析配置"
      accept="确认保存"
      @close="confirm = false"
      @confirm="save"
      ><div class="stack">
        <p v-for="k in changes" :key="k">
          {{ names[k] }}　{{ original[k] ?? '默认' }} → {{ form[k] ?? '默认' }}
        </p>
        <p>仅影响新提交，历史结果保留。更换维度后旧资料需手动重新处理才能参与当前调试。</p>
      </div></ConfirmBox
    >
    <ConfirmBox
      v-if="confirming"
      title="更改尚未保存"
      accept="放弃更改"
      @close="decide(false)"
      @confirm="decide(true)"
      >离开将放弃当前修改。</ConfirmBox
    >
  </div>
</template>
