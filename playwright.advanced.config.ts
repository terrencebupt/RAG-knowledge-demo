import { defineConfig } from '@playwright/test'
import home from './playwright.home.config'
export default defineConfig({
  ...home,
  testDir: 'tests/advanced',
  timeout: 30000,
  expect: { timeout: 6500 },
  reporter: [['list'], ['json', { outputFile: 'artifacts/dev08/results.json' }]],
})
