/**
 * Shared E2E settings. Kept free of Playwright imports so the config,
 * global setup, and tests can all use it.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export type E2EMode = 'mock' | 'fake' | 'real';

const rawMode = process.env.E2E_MODE ?? 'mock';
if (!['mock', 'fake', 'real'].includes(rawMode)) {
  throw new Error(`E2E_MODE must be mock, fake, or real (got "${rawMode}")`);
}
export const E2E_MODE = rawMode as E2EMode;

const here = path.dirname(fileURLToPath(import.meta.url));
export const FRONTEND_DIR = path.resolve(here, '../..');
// The backend repo must be cloned next to this one (see README).
export const BACKEND_DIR = path.resolve(
  process.env.E2E_BACKEND_DIR ?? path.join(FRONTEND_DIR, '../food_app'),
);
export const BACKEND_STATE_DIR = path.join(BACKEND_DIR, '.e2e');

// Separate ports so E2E never collides with `make dev-all` (8000/5173).
export const FRONTEND_PORT = 5174;
export const BACKEND_PORT = 8001;
export const FRONTEND_URL = `http://localhost:${FRONTEND_PORT}`;
// Unroutable on purpose: in mock mode nothing may reach a real server.
export const MOCK_API_BASE_URL = 'http://mock-api.invalid/api';

export const GENERATED_DIR = path.join(FRONTEND_DIR, 'e2e/.generated');
// Mock/fake modes record a tone followed by silence, which also exercises
// silence auto-stop. Real mode needs real speech for Whisper.
export const FAKE_MIC_WAV =
  E2E_MODE === 'real'
    ? path.join(
        BACKEND_DIR,
        'tests_fucntional/meal_voice_input_e2e/input_artifacts/2/meal.wav',
      )
    : path.join(GENERATED_DIR, 'tone-then-silence.wav');

// Seeded by `manage.py seed_e2e_data` in fake/real modes; mirrored in mock.
export const SEED_PASSWORD = 'E2e-Pass-123!';
export const SEED_TIMEZONE = 'Europe/Kyiv';
