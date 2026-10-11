/**
 * Mock-mode test fixtures.
 *
 * - `api`: a fresh MockApi per test, already intercepting /api calls and
 *   seeded with a verified user and 10 days of history.
 * - `signIn(page)`: stores a token and opens the dashboard (skips the form).
 * After each test, any request the mock could not answer fails the test,
 * so new endpoints cannot silently go untested.
 */
import { expect, test as base, type Page } from '@playwright/test';
import { MockApi, MOCK_TOKEN, seedDefaultHistory } from './mock-api';

export const TOKEN_STORAGE_KEY = 'food_app_auth_token';
/** Zustand persist key; a real login stores user/token/isAuthenticated. */
export const AUTH_STORE_KEY = 'food-app-auth';

/** Store a session exactly like a successful UI login does. */
export async function storeSession(page: Page, token: string, user: unknown): Promise<void> {
  await page.evaluate(
    ([tokenKey, storeKey, value, userJson]) => {
      window.localStorage.setItem(tokenKey, value);
      window.localStorage.setItem(
        storeKey,
        JSON.stringify({ state: { user: JSON.parse(userJson), token: value, isAuthenticated: true }, version: 0 }),
      );
    },
    [TOKEN_STORAGE_KEY, AUTH_STORE_KEY, token, JSON.stringify(user)],
  );
}

interface MockFixtures {
  api: MockApi;
  signIn: (page: Page, path?: string) => Promise<void>;
}

export const test = base.extend<MockFixtures>({
  api: async ({ context }, use) => {
    const api = new MockApi();
    seedDefaultHistory(api);
    await api.install(context);
    await use(api);
    expect(api.unhandled, 'requests without a mock handler').toEqual([]);
  },
  signIn: async ({ api }, use) => {
    await use(async (page, path = '/dashboard') => {
      await page.goto('/auth');
      await storeSession(page, MOCK_TOKEN, api.user);
      await page.goto(path);
    });
  },
});

export { expect };

/**
 * Pin "now" for both the browser clock and the mock API, then re-seed
 * history relative to it. Time keeps flowing from the pinned instant.
 */
export async function pinTime(page: Page, api: MockApi, instant: Date): Promise<void> {
  await page.clock.install({ time: instant });
  api.setNow(instant);
  seedDefaultHistory(api);
}

/** A Wednesday, so week-based views are not affected by week-edge bugs. */
export const PINNED_WEDNESDAY = new Date('2026-10-14T12:00:00+03:00');

/** The login form's submit button (the page also has a "Sign In" tab). */
export function loginSubmit(page: Page) {
  return page.locator('form').getByRole('button', { name: 'Sign In' });
}

export async function fillLogin(page: Page, email: string, password: string): Promise<void> {
  await page.getByLabel('Email Address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
}
