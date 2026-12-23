<script setup lang="ts">
import { initialConfig } from '../../domain/knowledge'
const length = defineModel<number>('length')
const overlap = defineModel<number>('overlap')
const defaults = initialConfig()
</script>
<template>
  <div class="stack">
    <div class="two">
      <div class="stack">
        <label class="label"
          >分块长度<input id="kb-length" class="field" type="number" v-model.number="length"
        /></label>
        <input
          type="range"
          aria-label="调整每块字符数"
          min="100"
          max="4000"
          v-model.number="length"
        />
      </div>
      <div class="stack">
        <label class="label"
          >重叠长度<input id="kb-overlap" class="field" type="number" v-model.number="overlap"
        /></label>
        <input
          type="range"
          aria-label="调整相邻块重复字符数"
          min="0"
          :max="Math.max(0, Math.min(4000, length || 0) - 1)"
          v-model.number="overlap"
        />
      </div>
    </div>
    <p class="caption">
      每块可设 100–4000 个字符，默认 {{ defaults.length }}。相邻两块默认保留
      {{ defaults.overlap }} 个重复字符，方便读懂跨块的句子。重叠长度应小于每块长度。
    </p>
  </div>
</template>
