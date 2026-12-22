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
const list = () => import('../features/knowledge/LibraryList.vue')
const inside = () => import('../features/knowledge/InsideLibrary.vue')
const library = '/knowledge/:library'
const systemPage = () => import('../features/settings/SettingsPage.vue')
const settings = (path: string, title: string, parent = path) =>
  route('/setting/' + path, title, '/setting/' + parent, 'admin', systemPage)
const lab = { lab: true }
export const routes: RouteRecordRaw[] = [
  { path: '/', redirect: '/home' },
  ...main.map(({ path, label }) =>
    route(
      path,
      label,
      path,
      'main',
      path === '/operation/knowledge-assets'
        ? () => import('../features/insights/Assets.vue')
        : path === '/operation/model-monitor'
          ? () => import('../features/insights/Monitor.vue')
          : ['/operation/feedback-analysis', '/operation/feedback', '/operation/history'].includes(
                path,
              )
            ? () => import('../features/operations/Operations.vue')
            : path === '/knowledge-health/analytics'
              ? () => import('../features/governance/Dashboard.vue')
              : path === '/agent'
                ? () => import('../features/agent/List.vue')
                : path === '/home'
                  ? () => import('../features/HomePage.vue')
                  : path === '/knowledge'
                    ? list
                    : path === '/flow'
                      ? () => import('../features/flow/FlowList.vue')
                      : path === '/workbench'
                        ? () => import('../features/workbench/WorkbenchPage.vue')
                        : directory,
    ),
  ),
  route('/inbox', '站内信', '/inbox', 'main', () => import('../features/personal/Inbox.vue')),
  route(
    '/workbench/edit',
    '展示配置',
    '/workbench',
    'editor',
    () => import('../features/workbench/BoardEditor.vue'),
  ),
  ...modules.map((m, i) =>
    route(
      modulePath(
        i === 2 ? 'WorkbenchComposite-:instance' : i === 3 ? 'SpaceDynamics-:instance' : m.slug,
      ),
      m.label,
      '/workbench',
      'modules',
      () => import('../features/workbench/ModulePage.vue'),
      i,
    ),
  ),
  {
    path: '/db-home',
    redirect: (to) =>
      to.query.id
        ? '/knowledge/' + encodeURIComponent(String(to.query.id)) + '/db-home'
        : '/knowledge',
  },
  {
    path: library,
    redirect: (to) => '/knowledge/' + encodeURIComponent(String(to.params.library)) + '/home',
  },
  route(
    '/knowledge/create',
    '创建知识库',
    '/knowledge',
    'main',
    () => import('../features/knowledge/CreateLibrary.vue'),
  ),
  route(library + '/:folder/folder', '全部', '/knowledge', 'library', inside),
  route(
    library + '/home/edit',
    '配置主页',
    '/knowledge',
    'library',
    () => import('../features/knowledge/LayoutEditor.vue'),
  ),
  route(library + '/db-home', '数据库直连', '/knowledge', 'library', inside),
  route(library + '/map-index', '地图索引', '/knowledge', 'library', inside),
  route(library + '/analyze', '解析配置', '/knowledge', 'library', inside),
  route(library + '/permission', '权限配置', '/knowledge', 'library', inside),
  route(library + '/recycle', '回收区', '/knowledge', 'library', inside),
  route(library + '/:item/chunk', '知识切片', '/knowledge', 'library', inside),
  route(library + '/:item/admission-records', '审核记录', '/knowledge', 'library', inside),
  route(library + '/:item/qa', '问答详情', '/knowledge', 'library', inside),
  ...libraryNav
    .filter(([, suffix]) => suffix !== '0/folder')
    .map(([title, suffix]) =>
      route(library + '/' + suffix, title, '/knowledge', 'library', inside),
    ),
  route(library + '/:item/preview', '文档预览', '/knowledge', 'library', inside),
  ...[
    ['health/issues', '待处理任务'],
    ['health/admission', '知识准入'],
    ['health/inspection', '质检计划'],
    ['analysis/chunks', '知识点统计'],
    ['analysis/organizations', '组织机构统计'],
    ['analysis/uploads', '文件上传日志统计'],
    ['analysis/external', '外部文件状态统计'],
  ].map(([path, title]) => route(library + '/' + path, title, '/knowledge', 'library', inside)),
  route(
    '/flow/operator',
    '算子配置',
    '/flow',
    'main',
    () => import('../features/flow/Operators.vue'),
  ),
  route(
    '/flow/add/:flowId',
    '流程设计',
    '/flow',
    'editor',
    () => import('../features/flow/FlowEditor.vue'),
  ),
  route(
    '/flow/view/:flowId',
    '查看流程',
    '/flow',
    'editor',
    () => import('../features/flow/FlowEditor.vue'),
  ),
  route(
    '/knowledge-production/processing/runs',
    '运行日志',
    '/flow',
    'main',
    () => import('../features/flow/Runs.vue'),
  ),
  route(
    '/demo/apps/:appId/edit',
    '应用配置',
    '/agent',
    'editor',
    () => import('../features/agent/Editor.vue'),
  ),
  ...['use', 'channel/:channelId'].map((path) =>
    route(
      '/demo/apps/:appId/' + path,
      '应用首页',
      '/agent',
      'main',
      () => import('../features/agent/ChatPage.vue'),
    ),
  ),
  route(
    '/legacy-agent/edit',
    '应用配置',
    '/agent',
    'editor',
    () => import('../features/agent/Editor.vue'),
  ),
  route(
    '/agent/:appId/chat',
    '应用首页',
    '/agent',
    'main',
    () => import('../features/agent/ChatPage.vue'),
  ),
  { path: '/setting', redirect: '/setting/system' },
  ...admin.map((i) =>
    route(
      i.path,
      i.path === '/setting/kl-space' ? '知识配置' : i.label,
      i.path,
      'admin',
      ['/setting/role', '/setting/team', '/setting/institution', '/setting/member'].includes(i.path)
        ? () => import('../features/admin/Accounts.vue')
        : i.group === '系统管理'
          ? systemPage
          : directory,
    ),
  ),
  route(
    '/setting/role/:id',
    '角色编辑',
    '/setting/role',
    'admin',
    () => import('../features/admin/Policy.vue'),
  ),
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
