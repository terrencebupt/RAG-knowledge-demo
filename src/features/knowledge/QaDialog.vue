<script setup lang="ts">
import { ref } from 'vue'
import { qaError, historyOf } from '../../domain/documents'
import type { LibraryView, ItemView } from '../../domain/knowledge'
import { documentAction } from './library'
import { useSession } from '../../application/session'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
const props = defineProps<{
  library: LibraryView
  parent: string
  item?: ItemView
  text?: string
}>()
const emit = defineEmits<{ close: []; done: [id: string] }>()
const s = useSession(),
  revision = props.library.revision
const question = ref(props.item?.name ?? ''),
  similar = ref(props.item ? [...historyOf(props.item).at(-1)!.similar] : []),
  answer = ref(props.text ?? ''),
  error = ref('')
async function submit() {
  error.value = qaError(question.value, answer.value, similar.value)
  if (error.value) return
  const text = answer.value.trim(),
    name = question.value.trim()
  const file = new File([text], 'QA.txt')
  const ok = await documentAction(
    props.library,
    {
      op: 'upload',
      parent: props.parent,
      target: props.item?.id,
      files: [
        {
          name,
          text,
          similar: [...similar.value],
          parts: [{ page: 1, text }],
          path: [],
          file,
          start: props.item?.start ?? '',
          end: props.item?.end ?? '',
          note: 'QA 对',
        },
      ],
    },
    revision,
  )
  if (!ok) {
    error.value = s.notice
    return
  }
  const target = s
    .data!.knowledge.libraries.find((l) => l.id === props.library.id)!
    .items.find((i) => i.name === name && i.parent === props.parent && i.state === '使用中')!
  emit('done', target.id)
}
</script>
<template>
  <SurfaceLayer
    :title="item ? '编辑 QA 对' : '新建 QA 对'"
    locked
    :width="620"
    @close="emit('close')"
  >
    <form class="kb stack" @submit.prevent="submit">
      <label class="label"
        >标准问题<input class="field" data-first v-model="question" placeholder="请输入问题"
      /></label>
      <div class="line">
        <strong>相似问题（{{ similar.length }}）</strong
        ><button type="button" class="text-action" @click="similar.push('')">添加相似问题</button>
      </div>
      <div class="line" v-for="(_, j) in similar" :key="j">
        <input class="field" :aria-label="'相似问题 ' + (j + 1)" v-model="similar[j]" /><button
          class="plain"
          type="button"
          @click="similar.splice(j, 1)"
        >
          移除
        </button>
      </div>
      <label class="label"
        >答案<textarea
          class="field"
          style="height: 150px"
          v-model="answer"
          placeholder="请输入答案"
        />
      </label>
      <p class="field-error" role="alert" v-if="error">{{ error }}</p>
      <div class="actions">
        <button type="button" class="action" @click="emit('close')">取消</button
        ><button class="action solid" :disabled="s.busy">保存并发布</button>
      </div>
    </form></SurfaceLayer
  >
</template>
