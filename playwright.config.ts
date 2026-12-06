import { defineConfig, devices } from '@playwright/test';

const PORT = 5180;

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}/meadow-jam/`,
    serviceWorkers: 'block',
  },
  projects: [
    { name: 'iphone-se', use: { ...devices['iPhone SE'], browserName: 'webkit' } },
    { name: 'iphone-15', use: { ...devices['iPhone 15'], browserName: 'webkit' } },
    { name: 'iphone-15-pro-max', use: { ...devices['iPhone 15 Pro Max'], browserName: 'webkit' } },
  ],
  webServer: {
    command: `npx vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/meadow-jam/`,
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
