import { defineConfig } from '@playwright/test'
export const previewPort = Number(process.env.AIS_PREVIEW_PORT ?? 4173)
export const previewOrigin = 'http://127.0.0.1:' + previewPort
export default defineConfig({
  testDir: 'tests/browser',
  workers: 1,
  retries: 0,
  timeout: 60000,
  reporter: [['list'], ['json', { outputFile: 'artifacts/dev02/playwright.json' }]],
  use: {
    baseURL: previewOrigin,
    channel: process.env.PW_CHANNEL || 'chrome',
    headless: true,
    viewport: { width: 1440, height: 900 },
    serviceWorkers: 'block',
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: {
      args: ['--disable-background-networking', '--disable-component-update', '--no-first-run'],
    },
  },
})
