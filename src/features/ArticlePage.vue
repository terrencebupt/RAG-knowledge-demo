<script setup lang="ts">
import { computed, defineAsyncComponent } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useSession } from '../application/session'
import StatePanel from '../ui/StatePanel.vue'
const Pdf = defineAsyncComponent(() => import('./PdfPage.vue'))
const s = useSession(),
  route = useRoute(),
  router = useRouter()
const doc = computed(() =>
  s.data?.docs.find(
    (d) =>
      d.id === route.params.item &&
      (d.scope === '财务指南' ? 'finance' : 'office') === route.params.library,
  ),
)
const body: Record<string, string> = {
  D01: '先核对出发地和目的地，再填写行程日期。确认金额后，在样例表单中提交申请。',
  D02: '请核对三项材料：行程单、费用凭证和申请说明。材料不齐时先补充，再提交。',
  D03: '在帮助中心查看连接状态说明。需要帮助时，记录提示信息并联系支持人员。',
  D04: '选择日期和空闲时段，确认参会人数后检查预约信息。',
}
function back() {
  if (history.state?.back) router.back()
  else router.replace('/knowledge/' + route.params.library + '/0/folder')
}
</script>
<template>
  <div v-if="route.params.library === 'A' && route.params.item === 'X'" class="lab">
    <div class="view"><Pdf /></div>
  </div>
  <article v-else-if="doc" class="view stack">
    <div><button class="text-action" @click="back">← 返回</button></div>
    <h1>{{ doc.title }}</h1>
    <span class="muted">{{ doc.scope }}</span>
    <p>{{ body[doc.id] }}</p>
  </article>
  <StatePanel v-else state="denied" text="资料暂不可访问"
    ><button class="action" @click="back">返回</button></StatePanel
  >
</template>
