<script setup lang="ts">
import { actions, taskError, type TaskConfig } from '../../domain/agentTasks'
const c = defineModel<TaskConfig>({ required: true })
function add() {
  c.value.steps.push({
    id: crypto.randomUUID(),
    action: '汇总',
    input: '全部',
    dependency: c.value.steps.at(-1)?.id ?? '',
    output: '',
  })
}
</script>
<template>
  <label>任务目标模板<input class="field" v-model="c.target" /></label>
  <div class="ag-pairs">
    <label
      >必需材料<select class="field" v-model="c.requireList">
        <option :value="true">制度 X 和提交材料清单 M</option>
        <option :value="false">制度 X，清单可选</option>
      </select></label
    >
    <label
      >结果格式<select class="field" v-model="c.format">
        <option>检查表</option>
        <option>分项清单</option>
      </select></label
    >
  </div>
  <label>可选规则<input class="field" placeholder="补充人工复核要求" v-model="c.rule" /></label>
  <div class="fields">
    <b>执行步骤</b><button class="action ag-push" @click="add">添加步骤</button>
  </div>
  <div v-for="(step, i) in c.steps" :key="step.id" class="stack ag-row">
    <div class="fields">
      <b>第 {{ i + 1 }} 步</b
      ><button
        class="text-action ag-push"
        :disabled="!i"
        @click="c.steps.splice(i - 1, 0, ...c.steps.splice(i, 1))"
      >
        上移</button
      ><button class="text-action" @click="c.steps.splice(i, 1)">删除步骤</button>
    </div>
    <div class="ag-pairs">
      <label
        >动作<select v-model="step.action" class="field">
          <option v-for="v in actions" :key="v">{{ v }}</option>
        </select></label
      >
      <label
        >输入<select class="field" v-model="step.input">
          <option>制度</option>
          <option>清单</option>
          <option>全部</option>
        </select></label
      >
      <label
        >依赖<select class="field" v-model="step.dependency">
          <option value="">无依赖</option>
          <option v-for="(v, n) in c.steps.slice(0, i)" :key="v.id" :value="v.id">
            {{ n + 1 }} · {{ v.output }}
          </option>
        </select></label
      >
      <label>输出<input class="field" v-model="step.output" /></label>
    </div>
  </div>
  <p v-if="taskError(c)" class="ag-warning">{{ taskError(c) }}</p>
</template>
