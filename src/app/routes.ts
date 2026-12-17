import type { RouteRecordRaw } from 'vue-router'
import { admin, main, modules, modulePath, libraryNav } from './navigation'
const directory = () => import('../features/DirectoryPage.vue')
const pdf = () => import('../features/PdfPage.vue')
const flow = () => import('../features/FlowPage.vue')
const pages = new Map<string, [string, string]>([
  ...main.map(({ path, pageId, workPackage }): [string, [string, string]] => [
    path,
    [pageId, workPackage],
  ]),
  ['/inbox', ['P12', 'W09']],
  ...admin.map(({ path }): [string, [string, string]] => [path, ['P15', 'W10']]),
])
function route(
  path: string,
  title: string,
  menu: string,
  layout = 'main',
  component: NonNullable<RouteRecordRaw['component']> = directory,
  module?: number,
): RouteRecordRaw {
  const [pageId, workPackage] = pages.get(menu)!
  const searchMode = layout === 'admin' ? 'off' : layout === 'modules' ? 'shortcut' : 'global'
  return {
    name: pageId + ':' + path,
    path,
    component,
    meta: {
      title,
      pageId,
      workPackage,
      menu,
      layout,
      module,
      searchMode,
      fallback: menu === path ? '/home' : menu,
    },
  }
}
const library = '/knowledge/:library'
const settings = (path: string, title: string, parent = path) =>
  route('/setting/' + path, title, '/setting/' + parent, 'admin')
const lab = { lab: true }
export const routes: RouteRecordRaw[] = [
  { path: '/', redirect: '/home' },
  ...main.map(({ path, label }) =>
    route(
      path,
      label,
      path,
      'main',
      path === '/home' ? () => import('../features/HomePage.vue') : directory,
    ),
  ),
  route('/inbox', '站内信', '/inbox'),
  ...modules.map((m, i) =>
    route(modulePath(m.slug), m.label, '/workbench', 'modules', directory, i),
  ),
  {
    path: library,
    redirect: (to) => '/knowledge/' + encodeURIComponent(String(to.params.library)) + '/home',
  },
  ...libraryNav.map(([title, suffix]) =>
    route(library + '/' + suffix, title, '/knowledge', 'library'),
  ),
  route(
    library + '/:item/preview',
    '文档预览',
    '/knowledge',
    'library',
    () => import('../features/ArticlePage.vue'),
  ),
  route(library + '/health/issues', '待处理任务', '/knowledge', 'library'),
  route('/flow/add/P', '资料入库', '/flow', 'editor', flow),
  route('/knowledge-production/processing/runs', '运行日志', '/flow'),
  route('/legacy-agent/edit', '应用配置', '/agent', 'editor'),
  { path: '/setting', redirect: '/setting/system' },
  ...admin.map((i) => route(i.path, i.label, i.path, 'admin')),
  settings('role/:id', '角色详情', 'role'),
  settings('admission/rule-lab', '规则实验室', 'admission'),
  settings('admission/policies', '准入策略', 'admission'),
  { path: '/demo', redirect: '/demo/workspace' },
  {
    path: '/demo/workspace',
    meta: lab,
    name: '数据与任务',
    component: () => import('../features/WorkspacePage.vue'),
  },
  { path: '/demo/pdf', meta: lab, name: '文档预览', component: pdf },
  { path: '/demo/flow', meta: lab, name: '流程画布', component: flow },
  {
    path: '/demo/tools',
    meta: lab,
    name: '权限与会话',
    component: () => import('../features/SessionPage.vue'),
  },
  {
    path: '/demo/knowledge/:library/:item/preview',
    meta: lab,
    name: '资料阅读',
    component: () => import('../features/ReaderPage.vue'),
  },
  {
    path: '/:pathMatch(.*)*',
    name: '页面未找到',
    meta: { title: '页面未找到' },
    component: { render: () => null },
  },
]
