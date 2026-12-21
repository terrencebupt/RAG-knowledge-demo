import { defineConfig } from '@playwright/test'
import home from './playwright.home.config'
export default defineConfig({
  ...home,
  use: { ...home.use, viewport: { width: 1512, height: 785 } },
  testDir: 'tests/operations',
  timeout: 30000,
  expect: { timeout: 6500 },
  reporter: [['list'], ['json', { outputFile: 'artifacts/dev14/results.json' }]],
})
