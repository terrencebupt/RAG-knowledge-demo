<script setup lang="ts">
import { ref, computed } from 'vue'
import { useDirtyGuard } from '../../ui/useDirtyGuard'
import ConfirmBox from '../../ui/ConfirmBox.vue'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
import { usePersonal } from './usePersonal'
const { account, t, time, act } = usePersonal(),
  emit = defineEmits<{ close: [] }>()
const title = ref(''),
  body = ref(''),
  preview = ref(false),
  error = ref('')
const { confirming, decide, requestClose } = useDirtyGuard(
  computed(() => !!(title.value || body.value)),
  () => emit('close'),
)
function review() {
  if (!title.value.trim() || !body.value.trim()) {
    error.value = t('请填写主题和说明', 'Enter a subject and description')
    return
  }
  error.value = ''
  preview.value = true
}
async function save() {
  if (await act({ op: 'feedback', title: title.value, body: body.value })) {
    title.value = body.value = ''
    preview.value = false
  }
}
</script>
<template>
  <SurfaceLayer :title="t('使用反馈')" @close="requestClose"
    ><div class="stack">
      <p class="caption">
        {{ t('仅保存到本机，不会发送给厂商。', 'Saved locally only. Not sent to the vendor.') }}
      </p>
      <input
        class="field"
        :placeholder="t('主题', 'Subject')"
        v-model="title"
        maxlength="100"
        data-first
      /><textarea
        class="field"
        rows="4"
        :placeholder="t('说明', 'Description')"
        v-model="body"
        maxlength="1000"
      />
      <p v-if="error" role="alert" class="field-error">{{ error }}</p>
      <button class="action solid" @click="review">
        {{ t('预览') }}
      </button>
      <strong>{{ t('本地反馈记录', 'Local feedback') }} · {{ account.feedback.length }}</strong>
      <div v-for="f in account.feedback" :key="f.at" style="overflow-wrap: anywhere">
        <small>{{ time(f.at) }}</small>
        <h4>{{ f.title }}</h4>
        {{ f.body }}
      </div>
      <ConfirmBox
        v-if="preview"
        :title="t('预览')"
        :accept="t('保存')"
        @close="preview = false"
        @confirm="save"
        ><div style="overflow-wrap: anywhere">
          <b>{{ title }}</b>
          <p>{{ body }}</p>
        </div></ConfirmBox
      >
      <ConfirmBox
        v-if="confirming"
        title="更改尚未保存"
        accept="放弃更改"
        cancel="继续编辑"
        @close="decide(false)"
        @confirm="decide(true)"
        >关闭后将清除当前输入。</ConfirmBox
      >
    </div></SurfaceLayer
  >
</template>
