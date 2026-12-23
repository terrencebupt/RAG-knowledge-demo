<script setup lang="ts">
import { computed, ref } from 'vue'
import { ArrowLeft, Plus } from 'lucide-vue-next'
import { useStudio, icons, person } from './studio'
import { copy, same, titles, type Kind } from '../../domain/pipeline'
import { operatorIssue } from '../../application/pipelines'
import type { Role } from '../../domain/model'
import { useDirtyGuard } from '../../ui/useDirtyGuard'
import ConfirmBox from '../../ui/ConfirmBox.vue'
const { s, studio, act } = useStudio()
const query = ref('')
const options = computed(() =>
  studio.value.operators.filter((o) =>
    (o.name + titles[o.kind]).toLowerCase().includes(query.value.trim().toLowerCase()),
  ),
)
const initial = ref(copy(options.value.find((o) => o.kind === 'notify')!)),
  form = ref(copy(initial.value)),
  dirty = computed(() => !same(initial.value, form.value)),
  personId = ref<Role>('a'),
  confirm = ref(false),
  next = ref<Kind>(),
  error = ref('')
const { confirming, decide } = useDirtyGuard(dirty, () => {})
const count = computed(
  () =>
    studio.value.flows.filter((f) =>
      [f.draft, f.history.at(-1)?.graph].some((g) =>
        g?.nodes.some((n) => n.kind === form.value.kind),
      ),
    ).length,
)
function add() {
  if (!form.value.users.includes(personId.value)) form.value.users.push(personId.value)
}
function load(kind: Kind) {
  initial.value = copy(studio.value.operators.find((o) => o.kind === kind)!)
  form.value = copy(initial.value)
  error.value = ''
  next.value = undefined
}
function switchTo(k: Kind) {
  if (dirty.value) next.value = k
  else load(k)
}
function submit() {
  error.value = operatorIssue(form.value)
  if (error.value) {
    document.getElementById(!form.value.name.trim() ? 'op-name' : 'op-group')?.focus()
    return
  }
  confirm.value = true
}
async function save() {
  confirm.value = false
  if (await act({ op: 'operator', operator: form.value })) load(form.value.kind)
  else error.value = s.notice
}
</script>
<template>
  <div class="pipeline">
    <div class="panel-page stack">
      <div class="line">
        <RouterLink class="icon-btn" aria-label="返回流程" to="/flow"><ArrowLeft /></RouterLink>
        <h1>算子配置</h1>
        <button class="action primary push" :disabled="!dirty || s.busy" @click="submit">
          保存
        </button>
      </div>
      <div class="layout">
        <aside>
          <input
            class="field"
            v-model="query"
            type="search"
            placeholder="搜索算子"
            aria-label="搜索算子"
          />
          <p v-if="!options.length" class="caption">没有匹配的算子</p>
          <button
            class="line"
            v-for="o in options"
            :key="o.kind"
            :aria-pressed="o.kind === form.kind"
            @click="switchTo(o.kind)"
          >
            <component :is="icons[o.kind]" :size="16" />{{ titles[o.kind]
            }}<small class="caption push" v-if="!o.enabled">已停用</small>
          </button>
        </aside>
        <div class="stack">
          <section class="box stack">
            <div class="line">
              <span class="symbol" :class="form.kind"><component :is="icons[form.kind]" /></span>
              <h2>{{ titles[form.kind] }}</h2>
              <label class="push"><input type="checkbox" v-model="form.enabled" /> 启用算子</label>
            </div>
            <h3>基础信息</h3>
            <label class="label"
              >算子名称<input id="op-name" class="field" v-model="form.name"
            /></label>
            <template v-if="form.kind === 'notify'">
              <div class="two">
                <label class="label"
                  >机器人名称<select class="field" v-model="form.robot">
                    <option>知识助手</option>
                  </select></label
                ><label class="label"
                  >接收群组<select id="op-group" class="field" v-model="form.group">
                    <option value="">请选择</option>
                    <option>项目群</option>
                    <option>运营群</option>
                  </select></label
                >
              </div>
              <label class="label"
                >Webhook<input class="field" readonly :value="form.alias"
              /></label>
              <p class="caption">仅使用本地别名，调试和保存都不会发送通知。</p></template
            >
            <p v-if="error" role="alert" class="danger">{{ error }}</p>
          </section>
          <section class="box stack">
            <h2>使用权限</h2>
            <div class="line">
              <select class="field" aria-label="添加成员" v-model="personId">
                <option value="a">甲 · 维护者</option>
                <option value="editor">丙 · 编辑者</option></select
              ><button class="action" @click="add"><Plus />添加</button>
            </div>
            <table>
              <thead>
                <tr>
                  <th>用户</th>
                  <th>类型</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="r in form.users" :key="r">
                  <td>{{ person(r) }}</td>
                  <td>用户</td>
                  <td>
                    <button
                      class="text-action"
                      :aria-label="'移除 ' + person(r)"
                      @click="form.users = form.users.filter((v) => v !== r)"
                    >
                      移除
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </section>
        </div>
      </div>
      <ConfirmBox
        v-if="confirm"
        title="保存算子配置"
        accept="确认保存"
        @close="confirm = false"
        @confirm="save"
        >影响 {{ count }} 个流程。停用或撤权将阻止后续调试和发布，历史版本会保留原配置。</ConfirmBox
      >
      <ConfirmBox
        v-if="confirming || next"
        title="更改尚未保存"
        accept="放弃更改"
        cancel="继续编辑"
        @close="next ? (next = undefined) : decide(false)"
        @confirm="next ? load(next) : decide(true)"
        >离开后恢复上次保存的配置。</ConfirmBox
      >
    </div>
  </div>
</template>
<style scoped>
.layout {
  display: grid;
  grid-template-columns: 225px 1fr;
  gap: 24px;
}
aside button {
  padding: 12px;
  border-radius: 9px;
  width: 100%;
  margin-bottom: 4px;
}
aside button:hover {
  background: var(--aside);
}
aside button[aria-pressed='true'] {
  color: var(--blue);
  background: var(--wash);
}
aside {
  max-height: calc(100dvh - 124px);
  overflow: auto;
}
aside .field {
  position: sticky;
  top: 0;
  background: white;
  z-index: 1;
  margin-bottom: 8px;
}
</style>
