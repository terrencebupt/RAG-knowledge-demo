<script setup lang="ts">
import { useSession } from '../../application/session'
import { ref, nextTick } from 'vue'
import { variables, templates, type Config, type Agent } from '../../domain/agents'
import { roles } from '../../domain/model'
import { beijing } from '../../domain/documents'
import ConfirmBox from '../../ui/ConfirmBox.vue'
const s = useSession()
const c = defineModel<Config>({ required: true })
defineProps<{ prompts: Agent['prompts'] }>()
const source = ref<string>()
const tab = ref('大模型'),
  prompt = ref<HTMLTextAreaElement>(),
  replace = ref(''),
  history = ref(false)
const knobs = { creativity: '创造性', diversity: '多样性' }
const retrieval = {
  recall: '召回数量',
  limit: '上下文数量',
  weight: '混合检索权重',
  near: '邻近片数',
  rounds: '多轮轮次',
}
function insert(name: string) {
  const box = prompt.value!
  const pos = box.selectionStart,
    token = '{{' + name + '}}'
  c.value.prompt = box.value.slice(0, pos) + token + box.value.slice(box.selectionEnd)
  nextTick(() => {
    box.focus()
    box.setSelectionRange(pos + token.length, pos + token.length)
  })
}
</script>
<template>
  <div class="stack">
    <div class="fields ag-tools">
      <button
        v-for="t in ['大模型', '检索配置', 'Prompt']"
        :key="t"
        :class="{ selected: tab === t }"
        @click="tab = t"
      >
        {{ t }}
      </button>
    </div>
    <template v-if="tab === '大模型'"
      ><small v-if="c.global" class="caption"
        >全局默认 v{{ c.global.version }} ·
        {{ c.model === c.global.model ? '继承模型' : '自定义模型' }} ·
        {{ c.prompt === c.global.prompt ? '继承提示词' : '自定义提示词' }}</small
      >
      <label
        >模型编码<select class="field" v-model="c.model">
          <option v-if="!s.data!.catalog.llm.includes(c.model)" disabled :value="c.model">
            {{ c.model }} · 已下架，请重选
          </option>
          <option v-for="name in s.data!.catalog.llm" :key="name">{{ name }}</option>
          <option>已停用模型</option>
        </select></label
      >
      <label v-for="(label, k) in knobs" :key="k"
        >{{ label }}
        <div class="fields">
          <input
            style="flex: 1"
            type="range"
            min="0"
            max="100"
            :aria-label="label + '滑块'"
            v-model.number="c[k]"
          /><input
            class="field"
            type="number"
            :aria-label="label"
            style="width: 84px"
            v-model.number="c[k]"
          /></div
      ></label>
      <p class="caption">本地模拟保留配置快照，模型参数不产生真实推理或费用。</p>
    </template>
    <template v-else-if="tab === '检索配置'">
      <label><input type="checkbox" v-model="c.rag" />启用 RAG</label>
      <div class="ag-pairs">
        <label v-for="(label, k) in retrieval" :key="k"
          >{{ label
          }}<input
            class="field"
            type="number"
            :step="k === 'weight' ? 0.1 : 1"
            v-model.number="c[k]"
        /></label>
        <label>QA 对 qms<input class="field" v-model="c.qms" /></label>
        <label>知识库 kms<input class="field" v-model="c.kms" /></label>
      </div>
      <small>qms 和 kms 留空时使用本地预置样例。</small>
      <label><input type="checkbox" v-model="c.aggregate" />聚合排序</label
      ><label><input type="checkbox" v-model="c.rerank" />启用重排</label>
      <select class="field" v-if="c.rerank" v-model="c.rankModel">
        <option value="">请选择重排模型</option>
        <option
          v-if="c.rankModel && !s.data!.catalog.rank.includes(c.rankModel)"
          disabled
          :value="c.rankModel"
        >
          {{ c.rankModel }} · 已下架，请重选
        </option>
        <option v-for="v in s.data!.catalog.rank" :key="v">{{ v }}</option>
      </select>
    </template>
    <template v-else>
      <div class="fields">
        <button
          class="action"
          v-for="v in s.data!.catalog.prompts"
          :key="v.id"
          @click="
            () => {
              source = v.id
              replace = v.text
            }
          "
        >
          {{ v.title }} · v{{ v.version }}</button
        ><button
          class="action"
          v-for="(text, i) in templates"
          :key="text"
          @click="
            () => {
              source = undefined
              replace = text
            }
          "
        >
          模板 {{ i + 1 }}</button
        ><button class="text-action" @click="history = !history">历史版本</button>
      </div>
      <template v-if="history"
        ><button
          class="ag-cite"
          v-for="(p, i) in prompts"
          :key="i"
          @click="
            () => {
              source = undefined
              replace = p.text
            }
          "
        >
          v{{ i + 1 }} · {{ roles[p.by] }} · {{ beijing(p.at) }}<small>{{ p.text }}</small>
        </button></template
      >
      <textarea aria-label="Prompt" ref="prompt" rows="8" class="field" v-model="c.prompt" />
      <div class="fields">
        插入变量<button
          class="text-action"
          v-for="name in variables"
          :key="name"
          @click="insert(name)"
        >
          {{ name }}
        </button>
      </div>
    </template>
    <ConfirmBox
      v-if="replace"
      title="替换当前 Prompt 草稿？"
      accept="确认替换"
      @close="replace = ''"
      @confirm="
        () => {
          c.promptSource = source
          c.prompt = replace
          replace = ''
        }
      "
      ><div class="stack">
        <p>当前稿 · {{ c.prompt }}</p>
        <p>替换为 · {{ replace }}</p>
      </div></ConfirmBox
    >
  </div>
</template>
