<script setup lang="ts">
import { ref, onBeforeUnmount } from 'vue'
import { Bot, Send } from 'lucide-vue-next'
import { usePersonal } from './usePersonal'
const { s, t } = usePersonal(),
  chat = s.assistant
const busy = ref(false),
  retry = ref(false)
let timer: number | undefined
function stop() {
  clearTimeout(timer)
  busy.value = false
  retry.value = true
  chat.answer = t('已停止，可重试。', 'Stopped. Try again.')
}
function clear() {
  stop()
  chat.answer = chat.question = ''
  retry.value = false
}
function ask() {
  const text = chat.question.trim()
  if (!text || busy.value) return
  if (chat.model === 'offline') {
    chat.answer = t('模型暂不可用，请切换后重试。', 'Model unavailable. Switch models and retry.')
    retry.value = true
    return
  }
  busy.value = true
  chat.answer = ''
  retry.value = false
  timer = window.setTimeout(() => {
    busy.value = false
    chat.answer = /下载|导出|download|export/i.test(text)
      ? t(
          '打开左下角用户菜单 → 下载中心，找到已完成的任务，点击领取。',
          'Open Account menu → Downloads and select Download on a completed file.',
        )
      : /通知|消息|inbox/i.test(text)
        ? t(
            '点击侧栏铃铛进入站内信。阅读提醒不会完成待办。',
            'Open the bell to view your inbox. Reading a reminder does not complete a task.',
          )
        : t(
            '本地帮助中没有对应答案，请尝试上方主题。',
            'No matching help article. Try a topic above.',
          )
  }, 700)
}
onBeforeUnmount(() => {
  if (busy.value) stop()
})
</script>
<template>
  <div class="pc stack">
    <div class="fields">
      <Bot /><b>{{ t('本地帮助', 'Local help') }}</b
      ><select class="field push" aria-label="模拟模型" :disabled="busy" v-model="chat.model">
        <option value="local">{{ t('帮助模型 · 模拟', 'Help · simulated') }}</option>
        <option value="offline">{{ t('失效模型', 'Unavailable model') }}</option>
      </select>
    </div>
    <p class="hint">
      {{
        t(
          '仅回答预设问题，不读取底页数据，不计入模型消费。',
          'Preset help only. No page data is read and no usage is billed.',
        )
      }}
    </p>
    <div class="fields">
      <button
        class="action"
        v-for="text in [
          t('导出后在哪里领取？', 'Where are my downloads?'),
          t('如何查看通知？', 'How do I open my inbox?'),
        ]"
        :key="text"
        :disabled="busy"
        @click="chat.question = text"
      >
        {{ text }}
      </button>
    </div>
    <textarea
      class="field"
      rows="4"
      :aria-label="t('输入问题', 'Ask a question')"
      v-model="chat.question"
      data-first
      :disabled="busy"
      @keydown.enter="
        (e) => {
          if (!e.isComposing && !e.shiftKey) {
            e.preventDefault()
            ask()
          }
        }
      "
    />
    <div class="actions">
      <button class="action" @click="clear">{{ t('清空') }}</button><button
        v-if="busy"
        class="action"
        @click="stop"
      >
        {{ t('停止') }}</button
      ><button v-else class="action solid" :disabled="!chat.question.trim()" @click="ask">
        <Send />{{ t(retry ? '重试' : '发送') }}
      </button>
    </div>
    <div class="card" role="status" v-if="busy || chat.answer">
      {{ busy ? t('正在查询…', 'Looking up…') : chat.answer }}
    </div>
  </div>
</template>
