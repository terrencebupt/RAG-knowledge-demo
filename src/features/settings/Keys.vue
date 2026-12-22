<script setup lang="ts">
import { ref } from 'vue'
import { useSettings, listing, uid } from './shared'
import Edit from './Edit.vue'
import Pagination from '../admin/Pagination.vue'
import { beijing } from '../../domain/documents'
import type { KeySample } from '../../domain/management'
const { office, can, manage, request, begin, end, s } = useSettings()
const { term, visible, page, size, list, search } = listing(
  () => office.value.keys,
  (x) => x.name,
  true,
)
const form = ref<KeySample>(),
  help = ref(false)
function navigatorCopy() {
  if (!navigator.clipboard) return s.notify('此环境不支持复制', true)
  navigator.clipboard.writeText('DEMO-ONLY-INVALID').then(
    () => s.notify('仅复制无效示例'),
    () => s.notify('浏览器未允许复制', true),
  )
}
function add() {
  begin()
  form.value = {
    id: uid(),
    name: '',
    description: '',
    created: '',
    expires: beijing(Date.now() + 86400000),
    disabled: false,
  }
}
async function save() {
  if (form.value && (await manage({ page: 'apikeys', action: '创建', value: form.value })))
    form.value = undefined
}
</script>
<template>
  <div class="fields">
    <input class="field" placeholder="按名称检索" v-model="term" @keydown.enter="search()" /><button
      class="action"
      @click="search()"
    >
      查询</button
    ><button class="text-action" @click="search(true)">重置</button
    ><button class="text-action push" @click="help = true">接口说明</button
    ><button v-if="can('新增')" class="action solid" @click="add">新建密钥</button>
  </div>
  <p class="hint">无效示例 · 仅创建本地记录，不生成可用密钥，请勿输入凭据。</p>
  <div class="ad-grid pane">
    <table>
      <thead>
        <tr>
          <th
            v-for="h in ['名称', 'API Key', '创建时间', '到期时间', '描述', '状态', '操作']"
            :key="h"
          >
            {{ h }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="x in visible" :key="x.id">
          <td>{{ x.name }}</td>
          <td>•••• · 无效示例</td>
          <td>{{ x.created }}</td>
          <td>{{ x.expires }}</td>
          <td class="wrap-cell">{{ x.description }}</td>
          <td>{{ x.disabled ? '已停用' : x.expires <= beijing() ? '已过期' : '演示中' }}</td>
          <td>
            <div class="fields">
              <button class="text-action" @click="navigatorCopy">复制占位</button
              ><template v-if="can('修改') && !x.disabled && x.expires > beijing()"
                ><button
                  class="text-action"
                  @click="manage({ page: 'apikeys', action: '到期', id: x.id })"
                >
                  模拟到期</button
                ><button
                  class="text-action danger"
                  @click="
                    request('停用无效示例', x.name, { page: 'apikeys', action: '停用', id: x.id })
                  "
                >
                  停用
                </button></template
              >
            </div>
          </td>
        </tr>
      </tbody>
    </table>
    <div class="ad-empty" v-if="!list.length">暂无密钥样例</div>
  </div>
  <Pagination cards v-model="page" v-model:size="size" :count="list.length" />
  <Edit
    v-if="form"
    title="创建无效密钥示例"
    accept="确认创建"
    @save="save"
    @close="
      () => {
        form = undefined
        end()
      }
    "
    ><label class="stack">名称<input class="field" v-model="form.name" /></label
    ><label class="stack"
      >到期时间<input type="datetime-local" class="field" v-model="form.expires" /></label
    ><label class="stack">描述<input class="field" v-model="form.description" /></label
  ></Edit>
  <Edit v-if="help" title="接口说明" readonly @close="help = false"
    >DEMO-ONLY-INVALID · 此占位不可认证，不发起请求。</Edit
  >
</template>
