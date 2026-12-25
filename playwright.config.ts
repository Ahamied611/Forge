import { defineConfig, devices } from '@playwright/test'

const phone = { ...devices['iPhone 15'], browserName: 'chromium' as const, defaultBrowserType: undefined }
// The service worker is exercised in its own spec; elsewhere it would hide network stubs.
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  workers: 4,
  reporter: [['list']],
  use: { baseURL: 'http://127.0.0.1:4173', serviceWorkers: 'block', timezoneId: 'America/New_York' },
  projects: [
    { name: 'iphone', use: phone, testIgnore: /desktop/ },
    { name: 'desktop', use: { ...devices['Desktop Chrome'] }, testMatch: /desktop/ },
  ],
  webServer: {
    command: 'npx vite build --mode test && npx vite preview --host 127.0.0.1 --port 4173 --mode test',
    url: 'http://127.0.0.1:4173', reuseExistingServer: true, timeout: 120000,
  },
})
