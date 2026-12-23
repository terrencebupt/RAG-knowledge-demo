<script setup lang="ts">
const formats = [
  ['PDF', '按页提取文字，保留来源页码。扫描件需先做文字识别。', '本地读取'],
  ['TXT', '按 UTF-8 读取纯文本，按下方分块策略拆分。', '本地读取'],
  ['Word', 'DOCX 示例展示标题、段落和正文的解析结果。', '配套样例'],
  ['Excel', 'XLSX 示例按工作表及行列组织数据。', '配套样例'],
  ['PPT、OFD', '按幻灯片或版式页面组织内容。', '仅说明'],
  ['EPUB、XMind', '按章节或主题层级组织内容。', '仅说明'],
]
</script>
<template>
  <details class="guide">
    <summary>文件格式与解析方式</summary>
    <div class="formats">
      <div v-for="[name, help, mode] in formats" :key="name">
        <div class="line">
          <strong>{{ name }}</strong
          ><small>{{ mode }}</small>
        </div>
        <p class="caption">{{ help }}</p>
      </div>
    </div>
    <p class="caption">模型处理由本地规则模拟。标记为“仅说明”的格式暂不支持导入。</p>
  </details>
</template>
<style scoped>
.guide {
  border-radius: 10px;
  background: var(--aside);
  padding: 12px 14px;
}
summary {
  cursor: pointer;
  font-weight: 500;
}
.formats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(210px, 100%), 1fr));
  gap: 10px;
  margin: 12px 0;
}
.formats > div {
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: white;
}
small {
  color: var(--secondary);
}
p {
  margin-top: 5px;
}
</style>
