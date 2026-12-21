<script setup lang="ts">
import { person, type BoardTools } from './board'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
import ConfirmBox from '../../ui/ConfirmBox.vue'
const props = defineProps<{ tools: BoardTools }>()
const { task, taskId, removeType, removing, selected, remove, issue } = props.tools
</script>
<template>
  <SurfaceLayer v-if="task?.task" mode="drawer" title="待办详情" :width="430" @close="taskId = ''">
    <div class="stack">
      <div class="fields">
        <span class="tag-small">{{ task.task.status }}</span><strong>{{ task.title }}</strong>
      </div>
      <p>{{ task.task.detail }}</p>
      <dl>
        <dt>发起人</dt>
        <dd>{{ person(task.author) }}</dd>
        <dt>当前处理人</dt>
        <dd>{{ person(task.task.assignee) }}</dd>
        <dt>已处理人</dt>
        <dd>{{ task.task.done.map(person).join('、') || '—' }}</dd>
        <dt>更新时间</dt>
        <dd>{{ task.at }}</dd>
      </dl>
      <RouterLink v-if="task.path" class="action" :to="task.path">{{
        task.task.issuePath ? '处理治理问题' : '查看关联文档'
      }}</RouterLink>
      <p class="caption">任务状态由来源模块更新，查看详情不会完成任务。</p>
    </div>
  </SurfaceLayer>
  <ConfirmBox
    v-if="removing"
    :title="removeType === 'favorite' ? '取消收藏' : '取消关注'"
    accept="确认取消"
    @close="selected = ''"
    @confirm="remove"
  >
    <p>确认取消{{ removeType === 'favorite' ? '收藏' : '关注' }}「{{ removing.title }}」？</p>
    <p role="alert" v-if="issue" class="field-error">{{ issue }}</p>
  </ConfirmBox>
</template>
<style scoped>
dl {
  display: grid;
  grid-template-columns: 105px 1fr;
  row-gap: 18px;
}
dt {
  color: var(--muted);
}
dd {
  margin: 0;
}
</style>
