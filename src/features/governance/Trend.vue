<script setup lang="ts">
import { computed } from 'vue'
import { daily, display, type Score } from '../../domain/governance'
const p = defineProps<{ history: Score[][]; start: string; end: string }>()
const rows = computed(() => daily(p.history, p.start, p.end))
const x = (i: number) => (100 * (i + 0.5)) / rows.value.length
const tip = (r: (typeof rows.value)[number]) =>
  r.day + ' · ' + display(r.value) + ' 分 · ' + r.count + ' 库'
</script>
<template>
  <div class="plot">
    <div v-for="n in [100, 75, 50, 25, 0]" :key="n" class="guide" :style="{ bottom: n + '%' }">
      <span>{{ n }}</span>
    </div>
    <svg width="100%" height="100%">
      <template v-for="(r, i) in rows" :key="r.day">
        <line
          v-if="r.value !== null && i && rows[i - 1].value !== null"
          :x1="x(i - 1) + '%'"
          :x2="x(i) + '%'"
          :y1="100 - rows[i - 1].value! + '%'"
          :y2="100 - r.value + '%'"
          stroke="#335bd5"
          stroke-width="2"
        />
      </template>
    </svg>
    <template v-for="(r, i) in rows" :key="r.day"
      ><button
        v-if="r.value !== null"
        :aria-label="tip(r)"
        :style="{ left: x(i) + '%', bottom: r.value + '%' }"
      >
        <span
          :style="{
            transform:
              x(i) > 65 ? 'translateX(-90%)' : x(i) < 35 ? 'translateX(-10%)' : 'translateX(-50%)',
          }"
          >{{ tip(r) }}</span
        >
      </button></template
    >
    <p v-if="!rows.some((r) => r.count)" class="caption">此期间暂无评分快照</p>
  </div>
  <div class="fields caption">
    {{ start }}<span class="push">{{ end }}</span>
  </div>
</template>
<style scoped>
.plot {
  margin: 17px 10px 2px 34px;
  height: 146px;
  position: relative;
}
.guide {
  position: absolute;
  width: 100%;
  border-top: 1px dashed #e4e8f1;
}
.guide span {
  position: absolute;
  right: calc(100% + 9px);
  color: var(--muted);
  font-size: 12px;
  top: -11px;
}
svg {
  position: absolute;
  overflow: visible;
}
button {
  position: absolute;
  border-radius: 50%;
  background: white;
  border: 3px solid #335bd5;
  width: 11px;
  height: 11px;
  transform: translate(-50%, 50%);
  padding: 0;
}
button span {
  display: none;
  position: absolute;
  bottom: 14px;
  white-space: nowrap;
  padding: 5px 9px;
  color: white;
  border-radius: 7px;
  background: #212c45;
  font-size: 12px;
}
button:is(:focus, :hover) span {
  display: block;
}
p {
  position: absolute;
  inset: 40% 0;
  text-align: center;
}
</style>
