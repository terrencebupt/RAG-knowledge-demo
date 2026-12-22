<script setup lang="ts">
import { ref, watch, computed } from 'vue'
import { templates, variables } from '../../domain/agents'
import { useSettings, clone } from './shared'
import Edit from './Edit.vue'
const { data, options, save, can, dirty, begin, end, s } = useSettings()
const source = ref<string>()
const latest = computed(() => data.value.prompts.at(-1)!)
const form = ref(clone(latest.value)),
  preview = ref(''),
  history = ref(false)
function reset() {
  form.value = clone(latest.value)
  end()
}
watch(
  form,
  () => {
    if (!dirty.value) begin()
  },
  { deep: true, flush: 'sync' },
)
watch(latest, () => {
  if (!dirty.value) reset()
})
async function commit() {
  if (await save({ op: 'prompt', value: form.value })) reset()
}
</script>
<template>
  <div class="fields">
    <span class="caption"
      >当前版本 v{{ latest.version }} · 新建应用继承全局默认，既有应用与知识库保留各自配置</span
    ><button class="action push" @click="history = true">历史版本</button>
  </div>
  <fieldset class="columns" :disabled="!can('修改')">
    <section class="form-panel stack">
      <div class="fields">
        <h2>Prompt 编写</h2>
        <button
          class="text-action"
          v-for="v in options.prompts"
          :key="v.id"
          @click="
            () => {
              source = v.id
              preview = v.text
            }
          "
        >
          {{ v.title }} · v{{ v.version }}
        </button>
        <button
          v-for="(text, i) in templates"
          :key="text"
          class="text-action"
          @click="
            () => {
              source = undefined
              preview = text
            }
          "
        >
          模板 {{ i + 1 }}
        </button>
      </div>
      <textarea aria-label="Prompt" class="field" v-model="form.prompt" rows="12" />
      <div class="fields">
        插入变量<button
          class="text-action"
          v-for="v in variables"
          :key="v"
          @click="form.prompt += '{{' + v + '}}'"
        >
          {{ v }}
        </button>
      </div>
    </section>
    <section class="form-panel stack">
      <h2>参数设置</h2>
      <label class="stack" v-for="k in ['model', 'vision', 'strategy'] as const" :key="k"
        >{{ { model: '模型', vision: '多模态模型', strategy: '解析策略' }[k]
        }}<select class="field" v-model="form[k]">
          <option value="">请选择</option>
          <option
            v-if="k !== 'strategy' && form[k] && !options.llm.includes(form[k])"
            disabled
            :value="form[k]"
          >
            {{ form[k] }} · 已下架，请重选
          </option>
          <option v-for="v in k === 'strategy' ? options.strategies : options.llm" :key="v">
            {{ v }}
          </option>
        </select></label
      >
      <div class="fields">
        <label v-for="mode in ['默认回复', '自定义回复']" :key="mode"
          ><input type="radio" :value="mode" v-model="form.mode" /> {{ mode }}</label
        >
      </div>
      <textarea
        class="field"
        aria-label="回复内容"
        v-if="form.mode === '自定义回复'"
        v-model="form.reply"
      />
      <label><input type="checkbox" v-model="form.assist" /> LLM 辅助回答</label>
    </section>
  </fieldset>
  <div class="fields" v-if="can('修改')">
    <button class="action push" @click="reset">重置</button
    ><button class="action" @click="reset">取消</button
    ><button class="action solid" :disabled="!dirty || s.busy" @click="commit">保存</button>
  </div>
  <Edit
    v-if="preview"
    title="模板预览"
    accept="替换到草稿"
    @close="preview = ''"
    @save="
      () => {
        form.source = source
        form.prompt = preview
        preview = ''
      }
    "
    >{{ preview }}</Edit
  >
  <Edit v-if="history" title="历史版本" drawer readonly @close="history = false"
    ><div class="tile stack" v-for="p in [...data.prompts].reverse()" :key="p.version">
      <b>v{{ p.version }} · {{ p.model }}</b>
      <p>{{ p.prompt }}</p>
      <button
        v-if="can('修改')"
        class="text-action"
        @click="
          () => {
            form = clone(p)
            history = false
          }
        "
      >
        恢复到草稿
      </button>
    </div></Edit
  >
</template>
<style scoped>
fieldset {
  border: none;
  padding: 0;
  margin: 0;
}
</style>
