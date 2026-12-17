<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import { useRoute } from 'vue-router'
import { useLibrary } from './library'
import LibraryHome from './LibraryHome.vue'
import FolderPage from './FolderPage.vue'
import BasicSettings from './BasicSettings.vue'
import AccessEditor from './AccessEditor.vue'
const Directory = defineAsyncComponent(() => import('../DirectoryPage.vue'))
const Article = defineAsyncComponent(() => import('../ArticlePage.vue'))
const Reader = defineAsyncComponent(() => import('./DocumentPage.vue'))
const Debug = defineAsyncComponent(() => import('./DebugPage.vue'))
const { library: lib, item } = useLibrary()
const route = useRoute()
</script>
<template>
  <template v-if="!lib"><Article v-if="route.params.item" /><Directory v-else /></template>
  <div v-else class="kb">
    <LibraryHome v-if="route.path.endsWith('/home')" :library="lib" />
    <FolderPage v-else-if="route.params.folder || route.path.endsWith('/recycle')" :library="lib" />
    <AccessEditor v-else-if="route.path.endsWith('/permission')" class="inner" :library="lib" />
    <BasicSettings v-else-if="route.path.endsWith('/setting')" :library="lib" />
    <Reader v-else-if="item" :item="item" :library="lib" />
    <Debug
      v-else-if="
        lib.type === '通用知识库' &&
        (route.path.endsWith('/debug') || route.path.endsWith('/open-api'))
      "
      :library="lib"
    />
    <Directory v-else />
  </div>
</template>
