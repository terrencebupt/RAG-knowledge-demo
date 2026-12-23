import { defineConfig } from '@playwright/test'
import personal from './playwright.personal.config'
import admin from './playwright.admin.config'
import documents from './playwright.documents.config'
import knowledge from './playwright.knowledge.config'
import advanced from './playwright.advanced.config'
import agent from './playwright.agent.config'
import workbench from './playwright.workbench.config'
import flow from './playwright.flow.config'
import execution from './playwright.execution.config'
import governance from './playwright.governance.config'
import operations from './playwright.operations.config'
import insights from './playwright.insights.config'
import home from './playwright.home.config'
import shell from './playwright.shell.config'

// 所有业务套件和公共框架共用同一独立包。工程测试会重启服务，须另行执行。
if (!process.env.AIS_HOME_BUNDLE) throw Error('请先制包，再运行 npm run test:site')
const configs = {
  personal,
  admin,
  documents,
  knowledge,
  advanced,
  agent,
  workbench,
  flow,
  execution,
  governance,
  operations,
  insights,
  home,
  shell,
}
export default defineConfig({
  workers: 4,
  retries: 0,
  outputDir: 'test-results/site',
  reporter: [
    ['list'],
    ['json', { outputFile: process.env.AIS_DELIVERY_RESULTS || 'artifacts/site/results.json' }],
  ],
  webServer: home.webServer,
  projects: Object.entries(configs).map(([name, c]) => ({
    name,
    testDir: c.testDir,
    use: c.use,
    timeout: c.timeout,
    expect: c.expect,
  })),
})
