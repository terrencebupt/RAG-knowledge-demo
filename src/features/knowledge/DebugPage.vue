<script setup lang="ts">
import { ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { Search, ChevronDown } from 'lucide-vue-next'
import { retrieve } from '../../application/service'
import { useSession } from '../../application/session'
import type { LibraryView } from '../../domain/knowledge'
const props = defineProps<{ library: LibraryView }>()
const api = useRoute().path.endsWith('/open-api')
const s = useSession(),
  tab = ref('检索调试'),
  params = ref(true),
  query = ref(''),
  issue = ref(''),
  busy = ref(false),
  scenario = ref('成功')
const topics = {
  知识检索: 'search',
  'Dify 接入': 'dify/retrieval',
  建库: 'libraries',
  召回示例: 'recall',
  错误说明: 'errors',
}
const topic = ref<keyof typeof topics>('知识检索')
function requestSample() {
  return JSON.stringify(
    topic.value === '建库'
      ? { name: 'sample' }
      : topic.value === 'Dify 接入'
        ? { knowledge_id: 'sample', query: '归档要求', retrieval_setting: { top_k: 3 } }
        : { library: 'sample', question: '归档要求', limit: 3 },
  )
}
const limit = ref(20),
  weight = ref(0.5),
  context = ref(15),
  near = ref(0),
  timeout = ref(false)
const aggregate = ref(false),
  rerank = ref('样例分值'),
  prompt = ref('原文摘录')
function resetCurrent() {
  issue.value = query.value = ''
  busy.value = false
  serial++
  if (tab.value === '问答调试') turns.value = []
  else {
    last.value = undefined
    limit.value = 20
    weight.value = 0.5
  }
}
type Results = Awaited<ReturnType<typeof retrieve>>
const last = ref<Results>(),
  turns = ref<{ q: string; rows: Results; withSource: boolean }[]>([])
let serial = 0
function clear() {
  serial++
  busy.value = false
  last.value = undefined
  turns.value = []
  issue.value = query.value = ''
}
watch(() => [s.data?.knowledge.accessRevision, s.data?.boundary].join('/'), clear)
watch(tab, () => {
  issue.value = query.value = ''
  serial++
  busy.value = false
})
async function run() {
  const qa = tab.value === '问答调试',
    q = query.value.trim()
  issue.value = ''
  if (!qa) last.value = undefined
  if (!q) issue.value = '请输入问题'
  else if (!Number.isInteger(limit.value) || limit.value < 1) issue.value = '召回量须为正整数'
  else if (!Number.isFinite(weight.value) || weight.value < 0 || weight.value > 1)
    issue.value = '混合权重须在 0 到 1 之间'
  else if (
    qa &&
    (!Number.isInteger(context.value) || context.value < 1 || context.value > limit.value)
  )
    issue.value = '上下文须为正整数且不能大于召回量'
  else if (qa && (!Number.isInteger(near.value) || near.value < 0))
    issue.value = '邻近片数须为非负整数'
  else if (qa && timeout.value) issue.value = '模拟超时，请关闭超时后重试'
  else if (qa && near.value !== 0) issue.value = '暂无该参数组合的演示结果'
  if (issue.value) return
  busy.value = true
  const id = ++serial
  try {
    const rows = await retrieve(s.data!.context, props.library.id, q, limit.value, weight.value)
    if (id !== serial) return
    if (qa) {
      if (rerank.value === '页码优先') rows.sort((a, b) => a.page - b.page)
      const ranked = aggregate.value
        ? rows.filter((row, index) => rows.findIndex((r) => r.id === row.id) === index)
        : rows
      turns.value.unshift({
        q,
        rows: ranked.slice(0, context.value),
        withSource: prompt.value === '注明来源',
      })
      query.value = ''
    } else last.value = rows
  } catch (e) {
    if (id === serial) issue.value = (e as Error).message
  } finally {
    if (id === serial) busy.value = false
  }
}
</script>
<template>
  <div class="inner stack">
    <template v-if="api"
      ><h1>API 接口</h1>
      <p class="caption">本地响应样例，仅用于说明字段。无密钥，不会发起请求。</p>
      <div class="chips">
        <button
          v-for="name in ['成功', '无权限', '空结果']"
          :key="name"
          :aria-pressed="scenario === name"
          @click="scenario = name"
        >
          {{ name }}
        </button>
      </div>
      <div class="section stack">
        <div class="chips">
          <button
            v-for="(_, label) in topics"
            :key="label"
            :aria-pressed="topic === label"
            @click="topic = label"
          >
            {{ label }}
          </button>
        </div>
        <strong>POST /example/{{ topics[topic] }}</strong>
        <code>Authorization: Bearer &lt;TOKEN&gt;</code>
        <p v-if="topic === '错误说明'">400 参数错误　403 无访问权限　404 资源不可用</p>
        <code v-else>{{ requestSample() }}</code>
        <pre>{{
          JSON.stringify(
            scenario === '无权限'
              ? { status: 403, message: '无权限' }
              : scenario === '成功' && topic === '建库'
                ? { status: 201, id: 'sample' }
                : topic === 'Dify 接入'
                  ? {
                      records:
                        scenario === '成功'
                          ? [{ title: 'sample', content: '归档要求', score: 0.91 }]
                          : [],
                    }
                  : {
                      status: 200,
                      hits:
                        scenario === '成功'
                          ? [{ id: 'sample', version: 1, page: 3, score: 0.91 }]
                          : [],
                    },
            null,
            2,
          )
        }}</pre>
      </div></template
    >
    <template v-else>
      <h1>知识调试</h1>
      <div class="chips">
        <button
          v-for="label in ['检索调试', '问答调试']"
          :key="label"
          :aria-pressed="tab === label"
          @click="tab = label"
        >
          {{ label }}
        </button>
      </div>
      <form class="section stack" @submit.prevent="run" novalidate>
        <div class="line">
          <button class="plain" type="button" @click="params = !params">
            调试参数<ChevronDown :size="15" /></button
          ><small class="caption">本地样例 · 按标题和切片匹配，分数为模拟值，不写入正式记录</small>
        </div>
        <div class="fields" v-if="params">
          <label class="label"
            >召回量<input class="field" type="number" v-model.number="limit"
          /></label>
          <label class="label"
            >混合权重<input class="field" type="number" step="0.1" v-model.number="weight"
          /></label>
          <template v-if="tab === '问答调试'">
            <label class="label"
              >上下文<input class="field" type="number" v-model.number="context"
            /></label>
            <label class="label"
              >邻近片数<input class="field" type="number" v-model.number="near"
            /></label>
            <label class="label"
              >重排模型<select class="field" v-model="rerank">
                <option>样例分值</option>
                <option>页码优先</option>
              </select></label
            >
            <label class="label"
              >Prompt 模板<select class="field" v-model="prompt">
                <option>原文摘录</option>
                <option>注明来源</option>
              </select></label
            >
            <label><input type="checkbox" v-model="aggregate" /> 聚合排序</label>
            <label><input type="checkbox" v-model="timeout" /> 模拟超时</label>
          </template>
        </div>
        <div class="line">
          <input class="field" placeholder="请输入问题" aria-label="问题" v-model="query" /><button
            class="action primary"
            :disabled="busy"
          >
            <Search />{{ tab === '问答调试' ? '发送' : '检索' }}
          </button>
          <button type="button" class="action" @click="resetCurrent">
            {{ tab === '问答调试' ? '清空对话' : '重置' }}
          </button>
        </div>
        <div class="fields">
          <span class="caption">试一试</span
          ><button type="button" class="text-action" @click="query = '本次归档要交什么？'">
            本次归档要交什么？
          </button>
        </div>
        <p class="field-error" v-if="issue" role="alert">{{ issue }}</p>
      </form>
      <template
        v-for="(result, j) in tab === '问答调试'
          ? turns
          : last
            ? [{ q: '', rows: last, withSource: false }]
            : []"
        :key="j"
      >
        <section class="stack">
          <template v-if="result.q"
            ><strong>{{ result.q }}</strong>
            <p>
              {{
                result.rows.length
                  ? '样例回答　' +
                    (result.withSource ? '《' + result.rows[0].title + '》 · ' : '') +
                    result.rows[0].text
                  : '暂无可用证据，请补充问题。'
              }}
            </p></template
          >
          <span class="caption">命中 {{ result.rows.length }} 条</span>
          <section v-for="r in result.rows" :key="r.id + r.ordinal" class="section stack">
            <div class="fields">
              <strong v-if="library.type === '数据库直连'">模型 · {{ r.title }}　开放字段</strong>
              <RouterLink
                v-else
                class="text-action"
                :to="{
                  path: '/knowledge/' + library.id + '/' + r.id + (r.qa ? '/qa' : '/preview'),
                  query: {
                    v: r.version,
                    page: r.page,
                    row: library.type === '结构化知识库' ? r.ordinal : undefined,
                  },
                }"
                >{{ r.title }}</RouterLink><span class="caption">{{
                library.type === '通用知识库'
                  ? 'v' + r.version + ' · 切片 #' + r.ordinal + ' · 第 ' + r.page + ' 页'
                  : '记录 #' + r.ordinal
              }}</span
              ><span class="tag push">样例分值 {{ r.score.toFixed(2) }}</span>
            </div>
            <p>{{ r.text }}</p>
          </section>
        </section></template
      >
    </template>
  </div>
</template>
<style scoped>
.fields .field {
  width: 130px;
}
.section p {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  line-height: 1.8;
}
</style>
