import { defineConfig } from '@playwright/test'
import shell from './playwright.shell.config'
const bundle = process.env.AIS_HOME_BUNDLE
export default defineConfig({
  ...shell,
  testDir: 'tests/home',
  webServer: bundle
    ? {
        command: './启动.command',
        cwd: bundle,
        url: 'http://127.0.0.1:4173/index.html',
        reuseExistingServer: false,
      }
    : shell.webServer,
  reporter: [
    ['list'],
    [
      'json',
      { outputFile: bundle ? 'artifacts/dev04/bundle.json' : 'artifacts/dev04/results.json' },
    ],
  ],
  use: { ...shell.use, viewport: { width: 1512, height: 729 }, screenshot: 'off', trace: 'off' },
})
