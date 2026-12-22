<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { ImagePlus } from 'lucide-vue-next'
import { useSettings, clone } from './shared'
const { s, data, can, save, error, begin, dirty, end } = useSettings()
const form = ref(clone(data.value.brand)),
  saved = ref(clone(form.value)),
  loading = ref(false)
const changed = computed(() => JSON.stringify(form.value) !== JSON.stringify(saved.value))
function reload() {
  form.value = clone(data.value.brand)
  saved.value = clone(form.value)
  end()
}
watch(
  changed,
  (x) => {
    if (x) begin()
    else end()
  },
  { flush: 'sync' },
)
watch(
  () => data.value.rev,
  () => {
    if (!dirty.value) reload()
  },
)
const seq = ref(0)
async function image(e: Event) {
  const input = e.target as HTMLInputElement,
    file = input.files?.[0]
  input.value = ''
  if (!file) return
  const n = ++seq.value
  loading.value = true
  error.value = ''
  try {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 1024 * 1024)
      throw Error()
    const img = await createImageBitmap(file)
    img.close()
    const url = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = reject
      reader.readAsDataURL(file)
    })
    if (seq.value === n) form.value.logo = url
  } catch {
    if (seq.value === n) error.value = '请选择有效的 PNG、JPEG 或 WebP 图片，大小不超过 1 MB'
  } finally {
    if (seq.value === n) loading.value = false
  }
}
async function submit() {
  if (changed.value && (await save({ op: 'brand', value: form.value }))) reload()
}
</script>
<template>
  <section class="form-panel columns brand">
    <form class="fieldset" @submit.prevent="submit">
      <fieldset :disabled="!can('修改') || s.busy" class="fieldset">
        <label class="stack"
          >系统名称 *<input class="field" v-model="form.name" maxlength="100" required
        /></label>
        <label class="stack"
          >系统标语<input
            class="field"
            v-model="form.slogan"
            maxlength="100"
            placeholder="输入系统标语"
        /></label>
        <div class="stack">
          系统 Logo
          <div class="fields">
            <img class="logo" :src="form.logo || '/mark.svg'" alt="Logo 预览" />
            <label class="action"
              ><ImagePlus />上传图片<input
                type="file"
                hidden
                accept="image/png,image/jpeg,image/webp"
                @change="image"
            /></label>
            <button
              class="text-action"
              type="button"
              @click="form.logo = ''"
              :disabled="!form.logo"
            >
              删除
            </button>
            <button
              class="text-action"
              type="button"
              @click="form.logo = saved.logo"
              :disabled="form.logo === saved.logo"
            >
              还原
            </button>
          </div>
          <small>PNG、JPEG 或 WebP，最大 1 MB。移除后使用默认图标。</small>
        </div>
        <label class="stack"
          >版权信息<input class="field" v-model="form.copyright" maxlength="160"
        /></label>
      </fieldset>
      <div class="fields" v-if="can('修改')">
        <button class="action solid" :disabled="loading || s.busy || !changed || !form.name.trim()">
          提交</button
        ><button
          class="action"
          type="button"
          @click="
            () => {
              seq++
              loading = false
              reload()
            }
          "
        >
          取消
        </button>
      </div>
    </form>
    <div class="preview stack">
      <span class="tagline">品牌预览</span>
      <div class="fields">
        <img :src="form.logo || '/mark.svg'" alt="" />
        <h2>{{ form.name }}</h2>
      </div>
      <p>{{ form.slogan || '知识管理平台' }}</p>
      <small>{{ form.copyright }}</small>
    </div>
  </section>
</template>
<style scoped>
.brand {
  gap: 7%;
  grid-template-columns: minmax(350px, 520px) minmax(260px, 1fr);
}
fieldset {
  border: 0;
  padding: 0;
  margin: 0;
}
img {
  width: 50px;
  height: 50px;
  object-fit: contain;
}
.logo {
  padding: 6px;
  border: 1px solid var(--line);
  border-radius: 10px;
}
.preview {
  padding: 32px;
  border-radius: 12px;
  background: linear-gradient(130deg, #f5f8ff, #edf2ff);
  overflow-wrap: anywhere;
  min-height: 235px;
}
.preview h2 {
  font-size: 24px;
  color: #29489a;
}
.preview small {
  margin-top: auto;
}
</style>
