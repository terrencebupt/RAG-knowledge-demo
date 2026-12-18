<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { ArrowLeft } from 'lucide-vue-next'
import { week, type Job, type Receipt } from '../../domain/pipeline'
import { useStudio } from './studio'
import SurfaceLayer from '../../ui/SurfaceLayer.vue'
const route = useRoute(),
  { studio, s, act, scope } = useStudio()
const period = ref(!!route.query.week),
  flow = ref(String(route.query.flow ?? '')),
  state = ref('全部结果'),
  id = ref(''),
  fault = ref('正常'),
  error = ref('')
const rows = computed(() =>
  (period.value ? week(studio.value.jobs).rows : studio.value.jobs).filter(
    (j) =>
      (!flow.value || j.flow === flow.value) &&
      (state.value === '全部结果' || j.state === state.value),
  ),
)
const selected = computed(() => studio.value.jobs.find((j) => j.id === id.value))
function name(j: Job) {
  return studio.value.flows.find((f) => f.id === j.flow)?.history.find((h) => h.n === j.n)?.graph
    .name
}
function view(j: Job) {
  id.value = j.id
  fault.value = '正常'
  error.value = ''
}
async function send() {
  error.value = ''
  if (!(await act({ op: 'deliver', job: id.value, fault: fault.value }))) error.value = s.notice
}
function link(r: Receipt) {
  return r &&
    scope.value.libraries.some(
      (l) =>
        l.id === r.library &&
        l.state === '使用中' &&
        l.items.some((i) => i.id === r.item && i.state === '使用中'),
    )
    ? '/knowledge/' + r.library + '/' + r.item + '/preview?v=' + r.version
    : ''
}
</script>
<template>
  <div class="pipeline">
    <div class="panel-page stack">
      <div class="line">
        <RouterLink to="/flow" class="icon-btn" aria-label="返回流程"><ArrowLeft /></RouterLink>
        <h1>运行日志</h1>
        <span class="badge">本地模拟</span>
      </div>
      <div class="line">
        <select class="field" aria-label="选择流程" v-model="flow">
          <option value="">全部流程</option>
          <option v-for="f in studio.flows" :value="f.id" :key="f.id">
            {{ f.draft.name }}
          </option></select
        ><select class="field" aria-label="运行结果" v-model="state">
          <option
            v-for="v in ['全部结果', '运行成功', '运行失败', '等待中', '运行中', '已取消']"
            :key="v"
          >
            {{ v }}
          </option></select
        ><label><input type="checkbox" v-model="period" /> 近 7 日</label>
      </div>
      <div class="fields soft">
        运行 {{ rows.length }} 次　成功
        {{ rows.filter((j) => j.state === '运行成功').length }}　失败
        {{ rows.filter((j) => j.state === '运行失败').length }}
      </div>
      <table>
        <thead>
          <tr>
            <th>运行编号</th>
            <th>流程名称</th>
            <th>发布版本</th>
            <th>创建时间</th>
            <th>运行结果</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="j in rows" :key="j.id">
            <td>{{ j.id }}</td>
            <td>{{ name(j) }}</td>
            <td>p{{ j.n }}</td>
            <td>{{ j.at.replace('T', ' ') }}</td>
            <td>
              <span
                class="badge"
                :class="{ on: j.state === '运行成功', bad: j.state === '运行失败' }"
                >{{ j.state }}</span
              >
            </td>
            <td>
              <button class="text-action" @click="view(j)">
                {{ j.key && j.state === '等待中' ? '交付样例' : '查看详情' }}
              </button>
            </td>
          </tr>
        </tbody>
      </table>
      <p v-if="!rows.length" class="caption">暂无符合条件的记录</p>
      <SurfaceLayer v-if="selected" title="运行详情" @close="id = ''"
        ><div class="pipeline stack">
          <h2>{{ name(selected) }} · p{{ selected.n }}</h2>
          <p>{{ selected.id }}　{{ selected.state }}　{{ selected.at.replace('T', ' ') }}</p>
          <template v-if="selected.receipts?.length"
            ><h3>交付回执</h3>
            <template v-for="r in selected.receipts" :key="r.item">
              <template v-if="link(r)"
                ><div class="soft stack">
                  <span>库 {{ r.library }}　目录 {{ r.folder }}</span
                  ><span>文档 {{ r.item }}</span
                  ><span>v{{ r.version }} · {{ r.count }} 片 · {{ r.at.replace('T', ' ') }}</span>
                </div>
                <RouterLink class="text-action" :to="link(r)">查看文档</RouterLink></template
              >
              <p v-else>目标已不可访问</p></template
            ></template
          >
          <p v-else-if="selected.key && selected.state === '运行成功'">本次没有知识库写入。</p>
          <template v-else-if="selected.key">
            <p>
              确认后执行已接收的样例
              X。若流程含写入动作，将提交至对应本地知识库，并由文档队列继续处理。
            </p>
            <select class="field" v-model="fault" aria-label="交付场景">
              <option>正常</option>
              <option>空间不足</option>
              <option>写入中断</option>
            </select>
            <p v-if="error" class="danger">{{ error }}</p>
            <button class="action primary" :disabled="s.busy" @click="send">
              确认交付
            </button></template
          >
          <p v-else class="caption">预置日志样例，仅供统计与版本核对。</p>
        </div></SurfaceLayer
      >
    </div>
  </div>
</template>
