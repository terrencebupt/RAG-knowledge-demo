import { defineConfig } from '@playwright/test'
import home from './playwright.home.config'
export default defineConfig({
  ...home,
  use: { ...home.use, viewport: { width: 1512, height: 785 } },
  testDir: 'tests/governance',
  timeout: 30000,
  expect: { timeout: 6500 },
  reporter: [['list'], ['json', { outputFile: 'artifacts/dev13/results.json' }]],
})
