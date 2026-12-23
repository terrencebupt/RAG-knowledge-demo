<script setup lang="ts">
import { Copy, Check } from 'lucide-vue-next'
import { ref, watch, onUnmounted } from 'vue'
const props = defineProps<{ name: string; value: string; response?: boolean }>()
const fallback = ref(false),
  copied = ref(false)
let timer: ReturnType<typeof setTimeout>
watch(
  () => props.value,
  () => {
    fallback.value = copied.value = false
  },
)
onUnmounted(() => clearTimeout(timer))
async function copy() {
  const value = props.value
  try {
    await navigator.clipboard.writeText(value)
    if (props.value !== value) return
    copied.value = true
    fallback.value = false
    clearTimeout(timer)
    timer = setTimeout(() => (copied.value = false), 1800)
  } catch {
    if (props.value === value) fallback.value = true
  }
}
</script>
<template>
  <div class="snippet">
    <button type="button" :aria-label="'复制' + name" :title="'复制' + name" @click="copy">
      <Check v-if="copied" :size="16" /><Copy v-else :size="16" />
    </button>
    <pre v-if="response">{{ value }}</pre>
    <code v-else>{{ value }}</code>
    <span v-if="copied" role="status">已复制</span>
    <label v-if="fallback"
      >浏览器未允许复制，请选中后手动复制<textarea
        readonly
        :value="value"
        @focus="($event.target as HTMLTextAreaElement).select()"
      />
    </label>
  </div>
</template>
<style scoped>
.snippet {
  position: relative;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 16px;
  min-width: 0;
}
code,
pre {
  margin: 0;
  padding: 0 40px 0 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font:
    14px/24px ui-monospace,
    Menlo,
    monospace;
  display: block;
  color: #1e293b;
  background: none;
}
button {
  position: absolute;
  right: 8px;
  top: 8px;
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  color: #475569;
  border-radius: 6px;
}
button:hover {
  background: #e2e8f0;
}
span {
  position: absolute;
  right: 40px;
  top: 8px;
  font-size: 12px;
  color: #15803d;
  background: #f8fafc;
}
label {
  font-size: 13px;
  color: #475569;
}
textarea {
  display: block;
  width: 100%;
  height: 94px;
}
</style>
