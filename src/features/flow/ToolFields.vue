<script setup lang="ts">
import { computed } from 'vue'
import { librariesFor, sourcesFor } from '../../domain/flowTools'
import {
  libraryTools,
  notices,
  optionValue,
  spec,
  toolMode,
  usesModel,
  writing,
} from '../../domain/flowCatalog'
import type { Graph, Node } from '../../domain/pipeline'
import { useStudio } from './studio'
import BindingPicker from './BindingPicker.vue'
const n = defineModel<Node>({ required: true })
defineProps<{ graph: Graph }>()
const { scope } = useStudio()
const o = computed(() => n.value.options),
  k = computed(() => n.value.kind),
  definition = computed(() => spec(k.value)!)
const libs = computed(() => librariesFor(n.value, scope.value.libraries))
const lib = computed(() => libs.value.find((l) => l.id === n.value.target))
const config = computed({ get: () => optionValue(n.value), set: (v) => (o.value.setting = v) })
const mode = computed({ get: () => toolMode(n.value), set: (v) => (o.value.method = v) })
const limit = computed({ get: () => o.value.limit ?? 10, set: (v) => (o.value.limit = v) })
function resetTarget() {
  n.value.document = ''
  o.value.destination = ''
}
</script>
<template>
  <template v-if="definition">
    <p class="soft caption">
      {{ definition.help }}。{{
        writing.includes(k)
          ? '仅生成写入预览。实际演示入库请使用切片写入。'
          : '使用本地样例，不访问外部服务。'
      }}
    </p>
    <label v-if="definition.modes" class="label"
      >{{ k === 'route' ? '命中文件格式' : k === 'http' ? '请求方式' : '处理方式'
      }}<select class="field" v-model="mode">
        <option v-for="item in definition.modes" :key="item">{{ item }}</option>
      </select></label
    >
    <label v-if="usesModel(k)" class="label"
      >模型名称 *<select class="field" data-field="model" v-model="o.model">
        <option value="">请选择模型</option>
        <option v-for="model in scope.catalog.llm" :key="model">{{ model }}</option>
      </select></label
    >
    <template v-if="libraryTools.includes(k)">
      <label class="label"
        >所属知识库 *<select
          class="field"
          data-field="target"
          v-model="n.target"
          @change="resetTarget"
        >
          <option value="">请选择知识库</option>
          <option v-for="l in libs" :key="l.id" :value="l.id">{{ l.name }}</option>
        </select></label
      >
      <label v-if="['readDoc', 'writeDoc', 'metadata'].includes(k)" class="label"
        >选择文档 *<select class="field" data-field="document" v-model="n.document">
          <option value="">请选择文档</option>
          <option v-for="d in sourcesFor(n, lib)" :value="d.id" :key="d.id">{{ d.name }}</option>
        </select></label
      >
      <label v-if="k === 'metadata'" class="label"
        >元数据字段 *<select class="field" data-field="destination" v-model="o.destination">
          <option v-for="field in lib?.fields" :key="field">{{ field }}</option>
        </select></label
      >
    </template>
    <label v-if="k === 'updateVar'" class="label"
      >目标流程变量 *<select class="field" data-field="destination" v-model="o.destination">
        <option v-for="v in graph.variables" :value="v.id" :key="v.id">{{ v.name }}</option></select
      ><small>从顶部「流程变量」添加。更新只影响本次运行的后续节点。</small></label
    >
    <label v-if="notices.includes(k)" class="label"
      >模拟接收方 *<select class="field" data-field="destination" v-model="o.destination">
        <option
          v-for="v in k === 'mail' ? ['演示成员甲', '演示成员乙'] : ['项目群', '运营群']"
          :key="v"
        >
          {{ v }}
        </option>
      </select></label
    >
    <label v-if="k === 'mail'" class="label"
      >邮件主题 *<input class="field" data-field="extra" v-model="o.extra"
    /></label>
    <template v-if="definition.label">
      <label class="label"
        >{{ definition.label }} *<textarea
          data-field="setting"
          :aria-label="definition.label"
          class="field"
          rows="3"
          v-model="config"
          :disabled="!!n.parameter"
          maxlength="1000"
          placeholder="填写虚构样例，或从下方插入变量"
        />
      </label>
      <BindingPicker
        v-model="n.parameter"
        :graph="graph"
        :node="n"
        :label="definition.label"
        :types="['文本']"
      />
    </template>
    <label v-if="k === 'convert' && mode === '替换文本'" class="label"
      >待替换文本<input class="field" data-field="setting" v-model="o.setting"
    /></label>
    <label
      v-if="k === 'defineVar' || k === 'http' || (k === 'convert' && mode === '替换文本')"
      class="label"
      >{{ k === 'defineVar' ? '变量初始值' : k === 'http' ? '请求体示例' : '替换为'
      }}<input class="field" data-field="extra" maxlength="500" v-model="o.extra"
    /></label>
    <label v-if="['retrieve', 'loop', 'exportFile', 'qa'].includes(k)" class="label"
      >{{
        k === 'retrieve'
          ? '召回数量'
          : k === 'loop'
            ? '循环上限'
            : k === 'qa'
              ? '问答对上限'
              : '链接有效期（分钟）'
      }}<input
        class="field"
        type="number"
        min="1"
        max="100"
        data-field="limit"
        v-model.number="limit"
    /></label>
    <p v-if="k === 'loop'" class="caption">使用 {index} 插入序号，用 {item} 插入本轮内容。</p>
    <p v-if="k === 'parallel'" class="caption">
      两条路径按拓扑顺序在本地模拟。使用「合并汇聚」汇总结果。
    </p>
  </template>
</template>
<style scoped>
textarea.field {
  height: auto;
  resize: vertical;
}
</style>
