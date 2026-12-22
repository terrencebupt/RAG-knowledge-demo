<script setup lang="ts">
import { computed, ref } from 'vue'
import { listing, useSettings, clone } from './shared'
import { roles } from '../../domain/model'
import { newNotice, type Announcement } from '../../domain/announcements'
import { beijing } from '../../domain/documents'
import Edit from './Edit.vue'
import Pagination from '../admin/Pagination.vue'
const { office, manage, begin, end, can, request, s } = useSettings()
const status = ref(''),
  scope = ref(''),
  form = ref<Announcement>(),
  minutes = ref(60)
const choices = computed(() => s.data!.audience)
const selected = computed(
  () =>
    new Set(
      choices.value.filter((v) => form.value?.targets.includes(v.id)).flatMap((x) => x.users),
    ),
)
const { list, term, page, size, visible, search } = listing(
  () =>
    office.value.notices.filter(
      (n) =>
        (!status.value || status.value === n.state) &&
        (!scope.value || n.targets.includes(scope.value)),
    ),
  (n) => n.title,
)
function edit(row?: Announcement) {
  begin()
  form.value = row ? clone(row) : newNotice(Date.now() + office.value.offset)
}
async function save() {
  if (form.value && (await manage({ page: 'notice', action: '草稿', value: form.value })))
    form.value = undefined
}
</script>
<template>
  <div class="fields">
    <input placeholder="公告标题" v-model="term" class="field" @keydown.enter="search()" /><select
      class="field"
      aria-label="范围"
      v-model="scope"
      @change="page = 1"
    >
      <option value="">全部范围</option>
      <option v-for="v in choices" :key="v.id" :value="v.id">{{ v.name }}</option></select
    ><select class="field" aria-label="状态" v-model="status" @change="page = 1">
      <option value="">全部状态</option>
      <option v-for="v in ['草稿', '待发布', '已发布', '已撤回', '已过期']" :key="v">
        {{ v }}
      </option></select
    ><button class="action" @click="search()">查询</button
    ><button
      class="text-action"
      @click="
        () => {
          status = scope = ''
          search(true)
        }
      "
    >
      重置</button
    ><button v-if="can('新增')" class="action solid push" @click="edit()">新增公告</button>
  </div>
  <div class="hint fields">
    公告演示时间 · {{ beijing(Date.now() + office.offset).replace('T', ' ')
    }}<template v-if="can('修改')"
      ><input
        type="number"
        aria-label="推进分钟数"
        style="width: 100px"
        v-model.number="minutes"
        class="field push"
        min="0"
      />
      分钟<button class="action" @click="manage({ page: 'notice', action: '推进', minutes })">
        推进时间
      </button></template
    >
  </div>
  <div class="ad-grid pane">
    <table>
      <thead>
        <tr>
          <th
            v-for="h in ['标题', '置顶', '发布时间', '有效期', '状态', '投递结果', '操作']"
            :key="h"
          >
            {{ h }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="x in visible" :key="x.id">
          <td class="wrap-cell">
            <details>
              <summary :style="{ fontWeight: x.bold ? 700 : 400 }">{{ x.title }}</summary>
              {{ x.body }}
              <p v-for="b in x.previous" :key="b.batch">
                历史批次 {{ b.batch }} · 已投递 {{ b.sent.length }} · 失败 {{ b.failed.length }}
              </p>
              <p>批次 {{ x.batch }} · {{ x.sent.map((r) => roles[r]).join('、') }}</p>
            </details>
          </td>
          <td>{{ x.pin ? '是' : '否' }}</td>
          <td>{{ x.publish.replace('T', ' ') }}</td>
          <td>
            {{ x.start.replace('T', ' ') || '发布时' }} 至 {{ x.end.replace('T', ' ') || '长期' }}
          </td>
          <td>{{ x.state }}</td>
          <td>成功 {{ x.sent.length }} · 失败 {{ x.failed.length }}</td>
          <td>
            <div class="fields" v-if="can('修改')">
              <button v-if="x.state === '草稿'" class="text-action" @click="edit(x)">编辑</button
              ><button
                v-if="['草稿', '已撤回'].includes(x.state)"
                class="text-action"
                @click="
                  request('发布公告', '仅投递到本地虚构账号。再次发布将生成新批次。', {
                    page: 'notice',
                    action: '发布',
                    id: x.id,
                  })
                "
              >
                发布
              </button>
              <template v-if="['待发布', '已发布'].includes(x.state)"
                ><button
                  class="text-action"
                  @click="manage({ page: 'notice', action: '置顶', id: x.id })"
                >
                  {{ x.pin ? '取消置顶' : '置顶' }}</button
                ><button
                  class="text-action"
                  @click="manage({ page: 'notice', action: '样式', id: x.id })"
                >
                  {{ x.bold ? '取消加粗' : '加粗' }}</button
                ><button
                  class="text-action"
                  v-if="x.failed.length"
                  @click="manage({ page: 'notice', action: '重投', id: x.id })"
                >
                  重投失败人员</button
                ><button
                  class="text-action danger"
                  @click="
                    request('撤回公告', '将从有效站内信中移除。', {
                      page: 'notice',
                      action: '撤回',
                      id: x.id,
                    })
                  "
                >
                  撤回
                </button></template
              >
            </div>
          </td>
        </tr>
      </tbody>
    </table>
    <p v-if="!list.length" class="ad-empty">暂无公告</p>
  </div>
  <Pagination v-model="page" v-model:size="size" :count="list.length" />
  <Edit
    v-if="form"
    title="公告草稿"
    accept="保存草稿"
    :width="730"
    @close="
      () => {
        form = undefined
        end()
      }
    "
    @save="save"
  >
    <label class="stack">公告标题<input class="field" v-model="form.title" maxlength="100" /></label
    ><label class="stack">正文<textarea rows="3" class="field" v-model="form.body" /></label>
    <div class="fields">
      <label v-for="v in choices" :key="v.id"
        ><input type="checkbox" v-model="form.targets" :value="v.id" /> {{ v.name }}</label
      >
    </div>
    <div class="fields">
      <label class="stack"
        >发布时间<input class="field" type="datetime-local" v-model="form.publish" /></label
      ><label class="stack"
        >生效时间<input class="field" type="datetime-local" v-model="form.start" /></label
      ><label class="stack"
        >截止时间<input class="field" type="datetime-local" v-model="form.end"
      /></label>
    </div>
    <div class="fields">
      <label><input type="checkbox" v-model="form.pin" /> 置顶</label
      ><label><input type="checkbox" v-model="form.bold" /> 标题加粗</label
      ><label><input type="checkbox" v-model="form.fail" /> 模拟末人投递失败</label>
    </div>
    <div class="hint">
      预计接收 {{ selected.size }} 人 ·
      <span :style="{ fontWeight: form.bold ? 700 : 400 }">{{ form.title }}</span>
    </div>
  </Edit>
</template>
