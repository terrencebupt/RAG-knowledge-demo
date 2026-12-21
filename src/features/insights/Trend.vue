<script setup lang="ts">
import { computed, ref, watch } from 'vue'
const p = defineProps<{
  labels: string[]
  rows: { key: string; values: (number | null)[]; tip?: string }[]
}>()
const selected = ref(0)
watch(
  () => p.rows,
  () => (selected.value = p.rows.length - 1),
  { immediate: true },
)
const peak = computed(
  () =>
    Math.max(1, Math.ceil(Math.max(0, ...p.rows.flatMap((r) => r.values.map((v) => v ?? 0))) / 2)) *
    2,
)
const colors = ['#3467db', '#16a793']
const x = (i: number) => ((i + 0.5) / p.rows.length) * 100 + '%'
const y = (v: number) => 100 - (v / peak.value) * 100 + '%'
const describe = (i: number) => {
  const r = p.rows[i]
  return r ? r.key + '　' + p.labels.map((l, k) => l + ' ' + (r.values[k] ?? '—')).join('　') : ''
}
</script>
<template>
  <div class="fields caption">
    <span v-for="(label, k) in labels" :key="label"
      ><i :style="{ background: colors[k] }" />{{ label }}</span
    ><span class="push">{{ describe(selected) }}</span>
  </div>
  <div class="plot">
    <div class="guide" v-for="n in [0, 0.5, 1]" :key="n" :style="{ bottom: n * 100 + '%' }">
      <span>{{ n * peak }}</span>
    </div>
    <svg width="100%" height="100%" aria-hidden="true">
      <template v-for="(row, i) in rows" :key="row.key">
        <template v-for="(v, k) in row.values" :key="k">
          <template v-if="v !== null">
            <line
              v-if="i && rows[i - 1].values[k] !== null"
              :x1="x(i - 1)"
              :y1="y(rows[i - 1].values[k]!)"
              :x2="x(i)"
              :y2="y(v)"
              :stroke="colors[k]"
              stroke-width="2.4"
            />
            <circle
              v-if="rows.length <= 32 || selected === i || !i || rows[i - 1].values[k] === null"
              :cx="x(i)"
              :cy="y(v)"
              :r="selected === i ? 5 : 3"
              fill="white"
              :stroke="colors[k]"
              stroke-width="2"
            />
          </template>
        </template>
      </template>
    </svg>
    <button
      v-for="(row, i) in rows"
      :key="row.key"
      :class="{ active: i === selected }"
      :aria-label="describe(i)"
      @focus="selected = i"
      @click="selected = i"
      @mouseenter="selected = i"
    >
      <small v-if="rows.length <= 12 || i % Math.ceil(rows.length / 7) === 0">{{
        row.key.slice(row.key.length === 7 ? 5 : row.key.length === 13 ? 11 : 5)
      }}</small>
    </button>
  </div>
  <p v-if="rows[selected]?.tip" class="caption">{{ rows[selected].tip }}</p>
  <details>
    <summary class="text-action">趋势明细</summary>
    <div class="grid-scroll panel">
      <table>
        <thead>
          <tr>
            <th>时间</th>
            <th v-for="label in labels" :key="label">{{ label }}</th>
            <th v-if="rows[0]?.tip">变化明细</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in rows" :key="r.key">
            <td>{{ r.key }}</td>
            <td v-for="(v, k) in r.values" :key="k">{{ v ?? '—' }}</td>
            <td v-if="r.tip" class="changes">{{ r.tip }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </details>
</template>
<style scoped>
.plot {
  position: relative;
  height: 156px;
  display: flex;
  margin: 12px 12px 20px 28px;
}
.plot svg {
  position: absolute;
  inset: 0;
  overflow: visible;
  pointer-events: none;
}
.plot button {
  flex: 1;
  min-width: 0;
  padding: 0;
  position: relative;
}
.plot button.active {
  background: #335bd50a;
}
.plot small {
  position: absolute;
  left: 50%;
  top: calc(100% + 9px);
  color: var(--muted);
  white-space: nowrap;
  transform: translateX(-50%);
}
.guide {
  position: absolute;
  width: 100%;
  border-top: 1px dashed #dce3ee;
}
.guide span {
  font-size: 12px;
  position: absolute;
  right: calc(100% + 10px);
  top: -9px;
  color: var(--muted);
}
i {
  display: inline-block;
  width: 9px;
  height: 9px;
  border-radius: 4px;
  margin-right: 6px;
}
.gov td.changes {
  white-space: normal;
  max-width: none;
  min-width: 340px;
}
</style>
