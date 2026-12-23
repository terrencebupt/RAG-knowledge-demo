<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ArrowUp } from 'lucide-vue-next'
import type { LibraryView } from '../../domain/knowledge'
import ApiSnippet from './ApiSnippet.vue'
import {
  businessCodes,
  dify,
  endpoint,
  fields,
  httpCodes,
  origin,
  request,
  response,
  sections,
} from './apiGuide'
defineProps<{ library: LibraryView }>()
const active = ref('intro'),
  reader = ref<HTMLElement>(),
  scenario = ref('成功')
const json = (obj: unknown) => JSON.stringify(obj, null, 2)
const payload = computed(() => json(response(scenario.value)))
const errorSample = json({ code: 401, message: 'AccessDenied', data: null })
const groups = [
  { id: 'http', name: 'HTTP 状态码', rows: httpCodes },
  { id: 'codes', name: '业务编码', rows: businessCodes },
]
function locate(id: string) {
  const el = reader.value?.querySelector<HTMLElement>('#api-' + id)
  if (el && reader.value)
    reader.value.scrollTop +=
      el.getBoundingClientRect().top - reader.value.getBoundingClientRect().top - 24
}
function track() {
  const root = reader.value
  if (!root) return
  const top = root.getBoundingClientRect().top + 26
  const headings = Array.from(root.querySelectorAll<HTMLElement>('[id^="api-"]'))
  const current =
    root.scrollTop + root.clientHeight >= root.scrollHeight - 1
      ? headings.at(-1)
      : headings.findLast((h) => h.getBoundingClientRect().top <= top)
  active.value = current?.id.slice(4) || 'intro'
}
onMounted(track)
</script>
<template>
  <div class="api-page">
    <article ref="reader" tabindex="0" aria-label="开放接口说明" @scroll.passive="track">
      <section>
        <h1 id="api-intro">AIS 开放接口文档</h1>
        <p>第三方应用可通过 HTTP 接口检索知识片段，也可以将 AIS 知识库接入 Dify 作为外部知识库。</p>
        <p>
          调用前准备 API
          Key，在请求头中传入认证信息。此页仅展示本地示例，无需输入密钥，不会发送请求。
        </p>
        <h3>请求 Header</h3>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>参数名</th>
                <th>类型</th>
                <th>必填</th>
                <th>说明</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Content-Type</td>
                <td>string</td>
                <td>是</td>
                <td>请求体格式固定为 application/json。</td>
              </tr>
              <tr>
                <td>Authorization</td>
                <td>string</td>
                <td>是</td>
                <td>认证格式为 <code>Bearer &lt;TOKEN&gt;</code>。</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p>完整请求地址（示例域名）</p>
        <ApiSnippet name="完整请求地址" :value="origin + endpoint" />
      </section>
      <section>
        <h1 id="api-retrieval">知识检索</h1>
        <p>在指定知识库范围内找出与问题相关的切片，返回片段、分值和来源信息。</p>
        <h3>API 地址</h3>
        <ApiSnippet name="检索接口" :value="'POST ' + endpoint" />
        <h3>请求参数</h3>
        <ApiSnippet name="请求参数" :value="json(request)" />
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>字段</th>
                <th>类型</th>
                <th>说明</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(description, key) in fields" :key="key">
                <td>
                  <code>{{ key }}</code>
                </td>
                <td>{{ Array.isArray(request[key]) ? 'string[]' : typeof request[key] }}</td>
                <td>{{ description }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="example">
          <h3>响应示例</h3>
          <div class="chips">
            <button
              v-for="label in ['成功', '无权限', '空结果']"
              :key="label"
              :aria-pressed="scenario === label"
              @click="scenario = label"
            >
              {{ label }}
            </button>
          </div>
        </div>
        <ApiSnippet name="响应示例" :value="payload" response />
        <p v-if="scenario === '无权限'">
          本地模拟 HTTP 403。身份已识别，但没有目标知识库的访问权限。请先确认授权范围。
        </p>
        <p v-else-if="scenario === '空结果'">
          请求成功但未召回切片。请检查文档是否已生效、检索范围和最低分数阈值。
        </p>
        <p v-else>
          用 <code>data.references</code> 查看引用列表，在
          <code>data.paragraphs</code> 中逐条读取召回结果。
        </p>
        <details open>
          <summary>如何阅读召回结果</summary>
          <dl>
            <dt>containerId / containerPkId / containerName</dt>
            <dd>知识库编码、内部编号和名称。对接外部知识库时使用编码。</dd>
            <dt>dataSetId / dataSetPkId / dataSetName</dt>
            <dd>来源文档的编码、内部编号和名称。</dd>
            <dt>page / content / suffix</dt>
            <dd>原文页码、命中内容和文件后缀。</dd>
            <dt>chunkIds / index / score</dt>
            <dd>命中切片的 ID 列表、结果序号和匹配分值。</dd>
            <dt>category / dataSetUrl</dt>
            <dd>知识类型和来源地址。示例中的 NONE 表示未提供地址。</dd>
          </dl>
        </details>
      </section>
      <section>
        <h1 id="api-dify">知识库接入 Dify</h1>
        <h2 id="api-binding">绑定知识库 API</h2>
        <p>
          在 Dify 的外部知识库 API 设置中新建连接。为连接起一个容易识别的名字，例如“企业知识检索”。
        </p>
        <ApiSnippet name="Dify 接口地址" :value="dify" />
        <p>
          将示例域名换成实际 AIS 服务地址，保留 <code>/openapi/paas/dify/v1</code> 路径。只在 Dify
          的 API Key 字段配置凭证。保存后在连接列表核对名称和地址。
        </p>
        <h2 id="api-create">创建知识库</h2>
        <p>在 Dify 新建知识库时选择“连接外部知识库”，选中刚刚保存的连接，再填写下列内容。</p>
        <div class="note">
          <strong>参数内容</strong>
          <ol>
            <li>外部知识库名称用于在 Dify 中识别这组资料。</li>
            <li>知识库描述应写明资料范围和用途。</li>
            <li>
              外部知识库 ID 取自 AIS 的<RouterLink :to="'/knowledge/' + library.id + '/home'"
                >知识库主页</RouterLink
              >。复制知识库编码，不要使用文档 ID 或内部编号。
            </li>
          </ol>
          <ApiSnippet name="本地知识库 ID" :value="library.id" /><small
            >当前为本地演示库 ID，仅用于对照字段。</small
          >
        </div>
        <p>检查所选连接和知识库 ID 后，在 Dify 中选择“连接并创建”。</p>
        <details>
          <summary>核对 Dify 配置示例</summary>
          <dl>
            <dt>外部知识库 API</dt>
            <dd>企业知识检索 · {{ dify }}</dd>
            <dt>外部知识库名称</dt>
            <dd>{{ library.name }}</dd>
            <dt>外部知识库 ID</dt>
            <dd>{{ library.id }}</dd>
            <dt>API Key</dt>
            <dd>&lt;TOKEN&gt;（占位符）</dd>
          </dl>
        </details>
        <h2 id="api-recall">检索召回测试</h2>
        <p>
          在 Dify
          召回测试中输入文档中已有的问题，核对返回文本、来源与相关度，再将外部库用于应用编排。没有结果时，先降低分数阈值或检查知识范围。
        </p>
        <p>
          也可在本地<RouterLink
            :to="'/knowledge/' + library.id + '/debug'"
            aria-label="打开本库调试页"
            >知识调试</RouterLink
          >查看样例命中。此操作不会连接 Dify。
        </p>
      </section>
      <section>
        <h1 id="api-errors">错误编码</h1>
        <p>
          先查看 HTTP 状态码判断请求是否成功，再核对响应体的 code 和
          message。相同编码可能对应不同状态。
        </p>
        <ApiSnippet name="错误示例" :value="errorSample" />
        <template v-for="g in groups" :key="g.id">
          <h2 :id="'api-' + g.id">{{ g.name }}</h2>
          <p v-if="g.id === 'http'">请求层返回的状态及常见原因如下。</p>
          <p v-else class="note">
            业务编码取自响应体的
            <code>code</code> 字段。请同时查看状态名称，区分相同编码的不同原因。
          </p>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>编码</th>
                  <th>状态</th>
                  <th>错误原因与处理</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="[code, status, reason] in g.rows" :key="status">
                  <td>{{ code }}</td>
                  <td>
                    <code>{{ status }}</code>
                  </td>
                  <td>{{ reason }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
        <button class="text-action" @click="locate('intro')">
          <ArrowUp :size="14" /> 回到顶部
        </button>
      </section>
    </article>
    <nav aria-label="接口文档目录">
      <button
        v-for="[id, title, parent] in sections"
        :key="id"
        :class="{ sub: parent }"
        :aria-current="active === id ? 'location' : undefined"
        @click="locate(id)"
      >
        {{ title }}
      </button>
    </nav>
  </div>
</template>
<style scoped>
.api-page {
  height: 100dvh;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 280px;
  container-type: inline-size;
}
article {
  padding: 24px;
  overflow: auto;
  min-width: 0;
  overflow-wrap: anywhere;
  color: #344155;
  font-size: 16px;
  line-height: 24px;
  scrollbar-gutter: auto;
}
section {
  display: flex;
  flex-direction: column;
  gap: 16px;
  margin-bottom: 40px;
}
.api-page :is(h1, h2, h3) {
  color: #0f172a;
  margin: 0;
}
.api-page h1 {
  font-size: 30px;
  line-height: 36px;
  font-weight: 700;
}
.api-page :is(h2, h3) {
  font-size: 20px;
  line-height: 28px;
}
.api-page h3:not(:first-child) {
  margin-top: 8px;
}
.api-page h2:not(:nth-child(2)) {
  margin-top: 16px;
}
.table-wrap {
  overflow: auto;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
}
table {
  width: 100%;
  border-collapse: collapse;
  text-align: left;
  font-size: 14px;
  line-height: 20px;
  color: #1e293b;
}
th,
td {
  padding: 12px 16px;
  vertical-align: top;
}
th {
  background: #f8fafc;
  color: #64748b;
  font-weight: 500;
  font-size: 12px;
  line-height: 16px;
  white-space: nowrap;
}
td {
  border-top: 1px solid #e2e8f0;
  overflow-wrap: normal;
}
td:first-child,
td:nth-child(2) {
  white-space: nowrap;
}
code,
dt {
  font:
    14px/20px ui-monospace,
    Menlo,
    monospace;
  color: #1e293b;
}
dt {
  margin: 14px 0 4px;
  font-weight: 600;
}
dl {
  margin: 0;
}
dd {
  margin: 0;
  color: #475569;
  font-size: 14px;
}
summary {
  cursor: pointer;
  font-weight: 600;
}
.note,
details {
  background: #f2f6fc;
  border-radius: 10px;
  padding: 16px;
  font-size: 14px;
}
ol {
  padding-left: 22px;
  list-style: decimal;
  margin: 10px 0;
}
li {
  margin: 6px 0;
}
.example {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.api-page a {
  color: var(--kb-accent);
  text-decoration: underline;
  text-underline-offset: 4px;
  margin: 0 4px;
}
nav {
  border-left: 1px solid var(--line);
  padding: 37px 37px 24px 12px;
  overflow: auto;
}
nav button {
  display: block;
  text-align: left;
  width: 100%;
  font-size: 14px;
  line-height: 20px;
  font-weight: 500;
  padding: 8px 12px;
  border-radius: 8px;
  color: #334155;
}
nav button:not(.sub) {
  margin-top: 4px;
}
nav button:first-child {
  margin-top: 0;
}
nav button.sub {
  margin-left: 21px;
  width: calc(100% - 21px);
  font-weight: 400;
  padding-block: 6px;
}
nav button:hover {
  background: #f4f6f9;
}
nav button[aria-current] {
  color: var(--kb-accent);
  background: var(--tint);
}
@media (max-width: 1450px) {
  .api-page {
    grid-template-columns: minmax(0, 1fr) 200px;
  }
  nav {
    padding-right: 12px;
  }
}
@container (max-width:960px) {
  article {
    padding: 18px;
  }
  td,
  th {
    padding: 10px;
  }
  section:last-child td:nth-child(2) {
    white-space: normal;
    overflow-wrap: anywhere;
  }
  td:last-child {
    min-width: 140px;
  }
  nav {
    padding-right: 10px;
  }
}
</style>
