import { defineConfig } from '@playwright/test'
import base from './playwright.config'
export default defineConfig({
  ...base,
  testDir: 'tests/shell',
  timeout: 30000,
  reporter: [['list'], ['json', { outputFile: 'artifacts/dev03/results.json' }]],
  webServer: {
    command: 'node scripts/serve.mjs',
    url: 'http://127.0.0.1:4173/index.html',
    reuseExistingServer: false,
  },
})
