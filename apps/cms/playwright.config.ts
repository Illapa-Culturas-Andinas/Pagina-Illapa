import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: './test/panel', workers: 1, timeout: 90000,
  use: { baseURL: process.env.CMS_TEST_REST_URL ?? 'http://127.0.0.1:3001', actionTimeout: 15000, screenshot: 'only-on-failure', trace: 'retain-on-failure' },
  reporter: [['list'], ['html', { open: 'never' }]],
})
