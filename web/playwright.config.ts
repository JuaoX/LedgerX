import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: './e2e',
  use: {
    channel: process.env.LEDGER_CHROME === '1' ? 'chrome' : undefined,
    baseURL: process.env.BASE_URL ?? 'http://localhost:8080',
    reducedMotion: 'reduce',
  },
  workers: 1,
  timeout: 60000,
})
