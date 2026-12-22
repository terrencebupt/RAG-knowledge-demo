<script setup lang="ts">
import { ref } from 'vue'
import { useRoute } from 'vue-router'
import { init } from './shared'
import ConfirmBox from '../../ui/ConfirmBox.vue'
import Brand from './Brand.vue'
import Admission from './Admission.vue'
import Models from './Models.vue'
import Strategies from './Strategies.vue'
import Limits from './Limits.vue'
import Global from './Global.vue'
import Words from './Words.vue'
import Dictionary from './Dictionary.vue'
import Glossary from './Glossary.vue'
import Audit from './Audit.vue'
import Configuration from './Configuration.vue'
import Keys from './Keys.vue'
import Finance from './Finance.vue'
import Notices from './Notices.vue'
import Resources from './Resources.vue'
import Definitions from './Definitions.vue'
import './settings.css'
const route = useRoute()
const { section, guard, instance, error, conflict, rev, data, confirm, save, end, reset } = init()
const pages = {
  system: Brand,
  admission: Admission,
  model: Models,
  strategy: Strategies,
  'kl-space': Limits,
  'global-prompt': Global,
  sensitive: Words,
  dictionary: Dictionary,
  termBase: Glossary,
  'sys-log': Audit,
  'device-analysis': Audit,
  'device-config': Configuration,
  watermark: Configuration,
  account: Configuration,
  apikeys: Keys,
  metadata: Definitions,
  tag: Definitions,
  notice: Notices,
  prompt: Resources,
  template: Resources,
  overview: Finance,
  fee: Finance,
  package: Finance,
}
const fail = ref(route.query.sample === '读取失败')
async function commit() {
  if (confirm.value && (await save(confirm.value.change))) confirm.value = undefined
}
</script>
<template>
  <div class="view ad stack sys">
    <div class="fields">
      <h1>{{ route.meta.title }}</h1>
      <span class="caption push">本地演示 · 配置 v{{ data.rev }}</span>
    </div>
    <div v-if="fail" class="ad-empty">
      配置读取失败 <button class="text-action" @click="fail = false">重试</button>
    </div>
    <component v-else :is="pages[section as keyof typeof pages]" :key="instance" />
    <p v-if="error" role="alert" class="field-error">{{ error }}</p>
    <p v-if="conflict" class="hint">
      当前草稿基于 v{{ rev }}，最新版本 v{{ data.rev }}。<button class="text-action" @click="reset">
        放弃草稿并重载
      </button>
    </p>
    <ConfirmBox
      v-if="confirm"
      :title="confirm.title"
      accept="确认"
      @close="
        () => {
          confirm = undefined
          end()
        }
      "
      @confirm="commit"
      >{{ confirm.message }}
      <p v-if="error" class="field-error" role="alert">{{ error }}</p></ConfirmBox
    >
    <ConfirmBox
      v-if="guard.confirming.value"
      title="更改尚未保存"
      accept="放弃更改"
      cancel="继续编辑"
      @confirm="guard.decide(true)"
      @close="guard.decide(false)"
      >离开将放弃当前编辑内容。</ConfirmBox
    >
  </div>
</template>
