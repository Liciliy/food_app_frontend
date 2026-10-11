/**
 * Playwright E2E configuration with three modes (E2E_MODE):
 *
 * - mock (default): every /api call is answered in the browser by an
 *   in-memory fake (e2e/support/mock-api.ts). No backend needed.
 * - fake: real Django backend (../food_app) on an isolated SQLite DB with
 *   LLM_FAKE_MODE=true. Full pipeline and DB writes, no paid API calls.
 * - real: same backend with real OpenAI calls. Costs money; run rarely.
 *
 * Every test runs twice: desktop Chrome and a phone viewport (Pixel 7).
 * Real mode runs desktop only: the paid backend path is the same, and phone
 * layout is already covered by the mock and fake modes.
 */
import { defineConfig, devices } from '@playwright/test';
import {
  BACKEND_DIR,
  BACKEND_PORT,
  E2E_MODE,
  FAKE_MIC_WAV,
  FRONTEND_PORT,
  FRONTEND_URL,
  MOCK_API_BASE_URL,
} from './e2e/support/env';

const isFullStack = E2E_MODE !== 'mock';
const apiBaseUrl = isFullStack
  ? `http://localhost:${BACKEND_PORT}/api`
  : MOCK_API_BASE_URL;

const chromiumMicArgs = [
  '--use-fake-ui-for-media-stream',
  '--use-fake-device-for-media-stream',
  `--use-file-for-fake-audio-capture=${FAKE_MIC_WAV}`,
];

const sharedUse = {
  baseURL: FRONTEND_URL,
  timezoneId: 'Europe/Kyiv',
  locale: 'en-US',
  permissions: ['microphone'],
  trace: 'retain-on-failure' as const,
  screenshot: 'only-on-failure' as const,
  launchOptions: { args: chromiumMicArgs },
};

const frontendServer = {
  command: `npx vite --port ${FRONTEND_PORT} --strictPort`,
  url: FRONTEND_URL,
  reuseExistingServer: false,
  timeout: 60_000,
  env: { VITE_API_BASE_URL: apiBaseUrl, VITE_DEBUG: 'false' },
};

const backendServer = {
  command: './scripts/e2e_backend.sh serve',
  cwd: BACKEND_DIR,
  url: `http://127.0.0.1:${BACKEND_PORT}/api/health/`,
  reuseExistingServer: false,
  timeout: 120_000,
  env: {
    E2E_LLM_MODE: E2E_MODE,
    E2E_BACKEND_PORT: String(BACKEND_PORT),
    E2E_FRONTEND_URL: FRONTEND_URL,
  },
};

export default defineConfig({
  testDir: isFullStack ? './e2e/fullstack' : './e2e/mock',
  globalSetup: './e2e/support/global-setup.ts',
  outputDir: `./test-results/${E2E_MODE}`,
  // Full-stack modes share one SQLite DB, so they run one test at a time.
  fullyParallel: !isFullStack,
  workers: isFullStack ? 1 : undefined,
  // Real mode runs only tests tagged @real (the paid-path subset).
  grep: E2E_MODE === 'real' ? /@real/ : undefined,
  timeout: E2E_MODE === 'real' ? 180_000 : 45_000,
  expect: { timeout: E2E_MODE === 'real' ? 90_000 : 10_000 },
  retries: 0,
  reporter: [
    ['list'],
    ['html', { outputFolder: `playwright-report/${E2E_MODE}`, open: 'never' }],
  ],
  use: sharedUse,
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], ...sharedUse },
    },
    {
      name: 'mobile',
      use: { ...devices['Pixel 7'], ...sharedUse },
    },
  ].filter((project) => E2E_MODE !== 'real' || project.name === 'desktop'),
  webServer: isFullStack ? [backendServer, frontendServer] : [frontendServer],
});
