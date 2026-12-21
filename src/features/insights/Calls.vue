<script setup lang="ts">
import { currency, type Entry } from '../../domain/consumption'
defineProps<{ rows: Entry[]; amount: boolean; sortable?: boolean; ascending?: boolean }>()
defineEmits<{ open: [c: Entry]; sort: [] }>()
</script>
<template>
  <div class="grid-scroll">
    <table>
      <thead>
        <tr>
          <th>调用 ID</th>
          <th>消息 ID</th>
          <th>模型名称</th>
          <th>行为</th>
          <th>Token</th>
          <th v-if="amount">金额（元）</th>
          <th>
            <button v-if="sortable" class="text-action" @click="$emit('sort')">
              请求时间 {{ ascending ? '↑' : '↓' }}</button
            ><template v-else>请求时间</template>
          </th>
          <th>状态</th>
          <th>耗时（ms）</th>
          <th v-if="sortable">操作</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="c in rows" :key="c.id">
          <td>{{ c.id }}</td>
          <td>{{ c.message }}</td>
          <td>{{ c.name }}</td>
          <td>{{ c.behavior }}</td>
          <td>{{ c.tokens ?? '—' }}</td>
          <td v-if="amount">{{ currency(c.cents) }}</td>
          <td>{{ c.at.replace('T', ' ') }}</td>
          <td>
            <span :class="['pill', { problem: ['失败', '超时'].includes(c.status) }]">{{
              c.status
            }}</span>
          </td>
          <td>{{ c.ms ?? '—' }}</td>
          <td v-if="sortable">
            <button class="text-action" @click="$emit('open', c)">详情</button>
          </td>
        </tr>
      </tbody>
    </table>
    <p v-if="!rows.length" class="empty">暂无匹配调用</p>
  </div>
</template>
