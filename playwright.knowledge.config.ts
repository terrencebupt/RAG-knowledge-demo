import { defineConfig } from '@playwright/test'
import home from './playwright.home.config'
export default defineConfig({
  ...home,
  testDir: 'tests/knowledge',
  timeout: 18000,
  expect: { timeout: 3500 },
  reporter: [['list'], ['json', { outputFile: 'artifacts/dev05/results.json' }]],
})
