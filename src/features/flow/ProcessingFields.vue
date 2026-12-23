<script setup lang="ts">
import { computed } from 'vue'
import { cleaning, dimensions, sensitive, strategies } from '../../domain/flowCatalog'
import { type Graph, type Node } from '../../domain/pipeline'
import { useStudio } from './studio'
import BindingPicker from './BindingPicker.vue'
const n = defineModel<Node>({ required: true })
defineProps<{ graph: Graph }>()
const { scope } = useStudio(),
  o = computed(() => n.value.options)
const masks = computed({
  get: () => o.value.sensitive ?? sensitive,
  set: (v: string[]) => (o.value.sensitive = v),
})
const laws = computed({
  get: () => o.value.compliance ?? ['个人信息保护法（PIPL）', '数据安全法'],
  set: (v: string[]) => (o.value.compliance = v),
})
const strategy = computed({
  get: () => o.value.strategy ?? strategies[0],
  set: (v) => (o.value.strategy = v),
})
const customTerms = computed({
  get: () => o.value.customTerms ?? true,
  set: (v) => (o.value.customTerms = v),
})
const useLimit = computed({
  get: () => o.value.useLimit ?? true,
  set: (v) => {
    if (o.value.useLimit === undefined && o.value.length === 500) o.value.length = 7
    o.value.useLimit = v
  },
})
const customFix = computed({
  get: () => o.value.customFix ?? true,
  set: (v) => (o.value.customFix = v),
})
const sliceLimit = computed({
  get: () => (o.value.length === 500 && o.value.useLimit === undefined ? 7 : o.value.length),
  set: (v) => {
    o.value.useLimit = true
    o.value.length = v
  },
})
function setDimension(k: string, e: Event) {
  o.value.dimensions = { ...o.value.dimensions, [k]: (e.target as HTMLInputElement).value }
}
</script>
<template>
  <template v-if="n.kind === 'clean'">
    <label class="label"
      >清洗模式<select class="field" v-model="o.mode">
        <option>文本预处理</option>
        <option>内容审核</option>
      </select></label
    >
    <h3>AI 模型选择</h3>
    <div class="two">
      <label class="label"
        >对话模型（Chat）<select class="field" data-field="model" v-model="o.model">
          <option v-if="!scope.catalog.llm.includes(o.model)" disabled :value="o.model">
            请重新选择
          </option>
          <option v-for="v in scope.catalog.llm" :key="v">{{ v }}</option>
        </select></label
      >
      <label class="label"
        >Embedding 模型<select class="field" data-field="embedding" v-model="o.embedding">
          <option
            v-if="!scope.catalog.embedding.some((x) => x.split(' · ')[0] === o.embedding)"
            disabled
            :value="o.embedding"
          >
            请重新选择
          </option>
          <option v-for="v in scope.catalog.embedding" :key="v">{{ v.split(' · ')[0] }}</option>
        </select></label
      >
    </div>
    <div v-if="o.mode === '文本预处理'">
      <label class="toggle" v-for="(desc, key) in cleaning" :key="key"
        ><span
          >{{ key === '空白行' ? '去除空段' : key === '重复段落' ? '精确去重' : key
          }}<small>{{ desc }}</small></span
        >
        <input type="checkbox" v-model="o.flags" :value="key"
      /></label>
    </div>
    <template v-else>
      <label class="label"
        >默认处理策略<select class="field" data-field="strategy" v-model="strategy">
          <option v-for="v in strategies" :key="v">{{ v }}</option>
        </select></label
      >
      <div class="line">
        <h3>敏感信息类型</h3>
        <small>{{ masks.length }} / {{ sensitive.length }}</small
        ><button
          class="text-action push"
          @click="masks = masks.length === sensitive.length ? [] : [...sensitive]"
        >
          {{ masks.length === sensitive.length ? '清空类型' : '全选类型' }}
        </button>
      </div>
      <div class="two">
        <label v-for="v in sensitive" :key="v"
          ><input type="checkbox" :value="v" v-model="masks" /> {{ v }}</label
        >
      </div>
      <label class="toggle"
        ><span>启用 AI 检测<small>识别姓名、企业名和地址</small></span
        ><input type="checkbox" v-model="o.auditAI"
      /></label>
      <h3>关键词审核</h3>
      <label class="toggle"
        ><span>启用敏感词库审核<small>使用本地样例演示词库命中</small></span
        ><input type="checkbox" v-model="o.keywords"
      /></label>
    </template>
    <label class="toggle"
      ><span>启用语言质量检测<small>检查用字、语法和标点</small></span
      ><input type="checkbox" v-model="o.language"
    /></label>
  </template>
  <template v-else-if="n.kind === 'verify'">
    <label class="label"
      >字段检查清单<textarea
        class="field"
        :disabled="!!n.checkRef"
        v-model="o.checklist"
        placeholder="每行填写一项要求，或引用上游变量"
      />
    </label>
    <BindingPicker
      v-model="n.checkRef"
      data-field="checkRef"
      :graph="graph"
      :node="n"
      :types="['文本', '文件', 'MD 文件', 'JSON 文件']"
      label="字段检查清单"
    />
    <h3>合规校验</h3>
    <p v-if="!o.flags.includes('合规')" class="caption">
      勾选上方「合规」后，调试将纳入以下规则集。
    </p>
    <div class="fields">
      <label v-for="v in ['个人信息保护法（PIPL）', '数据安全法']" :key="v"
        ><input type="checkbox" :value="v" v-model="laws" /> {{ v }}</label
      >
    </div>
    <label class="label"
      >引用规则集<textarea
        class="field"
        v-model="o.ruleText"
        :disabled="!!n.ruleRef"
        placeholder="填写规则，或引用上游读取的文档内容"
      />
    </label>
    <BindingPicker
      v-model="n.ruleRef"
      data-field="ruleRef"
      :graph="graph"
      :node="n"
      :types="['文本']"
      label="引用规则集"
    />
    <h3>质量评分 · 评分维度</h3>
    <p class="caption">六个维度等权，调试时使用输入的模拟总分。</p>
    <label v-for="(desc, key) in dimensions" :key="key" class="label"
      ><span class="line">{{ desc }} · {{ key }}<small class="push">等权</small></span
      ><input
        class="field"
        :value="o.dimensions?.[key] ?? ''"
        @input="setDimension(key, $event)"
        :placeholder="key + ' 评分说明'"
    /></label>
  </template>
  <template v-else-if="n.kind === 'label'">
    <label class="label"
      >采样温度
      <div class="line">
        <input
          type="range"
          min="0"
          max="2"
          step="0.1"
          v-model.number="o.temperature"
          aria-label="调整随机性"
        /><input
          type="number"
          min="0"
          max="2"
          step="0.1"
          class="field"
          data-field="temperature"
          v-model.number="o.temperature"
          aria-label="采样温度"
        /></div
    ></label>
    <small>0 最稳定，2 最发散。当前使用本地样例。</small>
    <label class="toggle"
      ><span>分片阈值<small>不超过阈值时直接摘要，超过时先逐片标注再汇总。默认 7。</small></span
      ><input type="checkbox" v-model="useLimit"
    /></label>
    <input
      v-if="useLimit"
      type="number"
      class="field"
      min="1"
      max="50"
      data-field="length"
      v-model.number="sliceLimit"
      aria-label="分片阈值数值"
    />
    <label class="toggle">自定义分类词<input type="checkbox" v-model="customTerms" /></label>
    <input
      v-if="customTerms"
      class="field"
      aria-label="分类词列表"
      placeholder="使用逗号分隔"
      v-model="o.terms"
    />
    <small>可填工商信息、行政许可、财务数据、法律文书、技术文档、经营报告、政策法规等。</small>
    <label class="toggle"
      >标题生成<input type="checkbox" v-model="o.flags" value="生成标题"
    /></label>
    <input
      v-if="o.flags.includes('生成标题')"
      class="field"
      aria-label="指定标题"
      v-model="o.manualTitle"
      placeholder="手动标题优先，留空自动生成"
    />
    <h3>规范表述</h3>
    <label><input type="checkbox" v-model="o.flags" value="规范表述" /> 摘要规范化</label>
    <label><input type="checkbox" v-model="o.flags" value="全文规范化" /> 全文规范化</label>
    <label class="toggle">自定义修正<input type="checkbox" v-model="customFix" /></label>
    <template v-if="customFix"
      ><small>每行填写一条，格式为「错误原文 | 修正文本 | 原因说明」。</small>
      <textarea
        class="field"
        aria-label="修正规则"
        data-field="fix"
        placeholder="工作曰 | 工作日 | 错别字"
        v-model="o.fix"
      />
    </template>
  </template>
</template>
<style scoped>
.toggle {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  align-items: center;
  padding: 9px 0;
  border-bottom: 1px solid var(--line);
}
.toggle input {
  appearance: none;
  flex: none;
  width: 32px;
  height: 18px;
  border-radius: 10px;
  cursor: pointer;
  background: #c8cfdb;
  padding: 2px;
}
.toggle input:checked {
  background: var(--blue);
}
.toggle input:before {
  display: block;
  content: '';
  border-radius: 8px;
  width: 14px;
  height: 14px;
  background: white;
  transition: transform 0.15s;
}
.toggle input:checked:before {
  transform: translateX(14px);
}
small {
  display: block;
  font-size: 12px;
  line-height: 18px;
  color: var(--muted);
}
.toggle small {
  margin-top: 4px;
}
input[type='range'] {
  width: 70%;
  accent-color: var(--blue);
}
input[type='number'] {
  min-width: 80px;
}
textarea.field {
  height: 90px;
  resize: vertical;
}
</style>
