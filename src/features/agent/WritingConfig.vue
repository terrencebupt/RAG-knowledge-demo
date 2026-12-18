<script setup lang="ts">
import { writingError, type WritingConfig } from '../../domain/agentWriting'
const c = defineModel<WritingConfig>({ required: true })
</script>
<template>
  <div class="ag-pairs">
    <label>模板标题<input class="field" v-model="c.title" /></label>
    <label>用途<input class="field" v-model="c.purpose" /></label>
    <label>目标读者<input class="field" v-model="c.audience" /></label>
    <label
      >语气<select class="field" v-model="c.tone">
        <option>正式</option>
        <option>亲切</option>
      </select></label
    >
    <label
      >篇幅<select class="field" v-model="c.length">
        <option>标准</option>
        <option>精简</option>
      </select></label
    >
  </div>
  <div class="fields">
    <label><input type="checkbox" v-model="c.cite" />要求引用</label
    ><label><input type="checkbox" v-model="c.allowEmpty" />允许无资料写作</label>
  </div>
  <div class="fields">
    <b>章节顺序</b><button class="action ag-push" @click="c.sections.push('')">添加章节</button>
  </div>
  <div class="fields" v-for="(_, i) in c.sections" :key="i">
    {{ i + 1
    }}<input
      style="flex: 1"
      class="field"
      :aria-label="'章节 ' + (i + 1)"
      v-model="c.sections[i]"
    /><button :disabled="!i" @click="c.sections.splice(i - 1, 0, ...c.sections.splice(i, 1))">
      上移</button
    ><button @click="c.sections.splice(i, 1)">删除章节</button>
  </div>
  <p v-if="writingError(c)" class="ag-warning">{{ writingError(c) }}</p>
  <div v-else class="ag-row stack">
    <b>大纲预览 · {{ c.title }}</b>
    <p v-for="(v, i) in c.sections" :key="i">{{ i + 1 }}. {{ v }}</p>
  </div>
</template>
