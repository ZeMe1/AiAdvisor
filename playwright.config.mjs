import fs from 'node:fs';
import { defineConfig, devices, chromium } from '@playwright/test';

function resolveChromiumLaunchUse() {
  const bundledPath = (() => {
    try {
      return chromium.executablePath();
    } catch {
      return '';
    }
  })();

  const baseUse = {
    ...devices['Desktop Chrome'],
    viewport: { width: 1440, height: 900 },
  };

  if (bundledPath && fs.existsSync(bundledPath)) {
    return baseUse;
  }

  const chromePaths = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  ];
  if (chromePaths.some((p) => fs.existsSync(p))) {
    return { ...baseUse, channel: 'chrome' };
  }

  const edgePaths = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  if (edgePaths.some((p) => fs.existsSync(p))) {
    return { ...baseUse, channel: 'msedge' };
  }

  return baseUse;
}

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60000,
  expect: {
    timeout: 15000,
  },
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
  ],
  use: {
    baseURL: 'http://localhost:3001',
    viewport: { width: 1440, height: 900 },
    screenshot: 'on',
    trace: 'retain-on-failure',
    acceptDownloads: true,
  },
  projects: [
    {
      name: 'chromium',
      use: resolveChromiumLaunchUse(),
    },
  ],
  webServer: {
    command: 'npm run start',
    url: 'http://localhost:3001/api/health',
    reuseExistingServer: !process.env.CI,
    timeout: 120000,
    stdout: 'pipe',
    stderr: 'pipe',
  },
});
