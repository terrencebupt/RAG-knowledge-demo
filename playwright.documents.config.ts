import { defineConfig } from '@playwright/test'
import home from './playwright.home.config'
export default defineConfig({
  ...home,
  testDir: 'tests/documents',
  timeout: 30000,
  expect: { timeout: 6500 },
  reporter: [['list'], ['json', { outputFile: 'artifacts/dev06/results.json' }]],
})
