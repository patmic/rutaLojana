import { defineConfig } from '@playwright/test';

/**
 * Needs a build first: npm run build && npm run test:e2e. Uses the Chrome of this computer.
 * The webs and the panel run on a server each, so editing a business never changes a page being checked.
 */
const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const computer = { viewport: { width: 1366, height: 768 } };
const at = (port: number) => `http://localhost:${port}`;
const server = (port: number) => ({ command: 'node tests/e2e/server.mjs', env: { PORT: String(port) }, url: `${at(port)}/panel/`, reuseExistingServer: false });
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  workers: 4,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [['list']],
  use: { channel: 'chrome', locale: 'es-EC', timezoneId: 'America/Guayaquil', screenshot: 'only-on-failure' },
  projects: [
    { name: 'webs-celular', testMatch: 'webs.spec.ts', use: { ...phone, baseURL: at(4396) } },
    { name: 'webs-escritorio', testMatch: 'webs.spec.ts', use: { ...computer, baseURL: at(4396) } },
    { name: 'panel-celular', testMatch: 'panel.spec.ts', use: { ...phone, baseURL: at(4395) } },
    { name: 'panel-escritorio', testMatch: 'panel.spec.ts', use: { ...computer, baseURL: at(4395) } },
  ],
  webServer: [server(4396), server(4395)],
});
