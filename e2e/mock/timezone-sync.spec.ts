/**
 * The browser time zone is saved to the profile once per session, in the
 * background, when it differs from the stored one.
 */
import { expect, fillLogin, loginSubmit, test } from '../support/fixtures';
import { SEED_PASSWORD } from '../support/env';

const PROFILE_UPDATE = '/auth/profile/update/';
// What Chromium reports for the Europe/Kyiv zone set in playwright.config.ts.
const BROWSER_ZONE = /^Europe\/Ki(y)?ev$/;

test.describe('time zone sync', () => {
  test('a different stored zone is replaced once, after startup validation', async ({ page, api, signIn }) => {
    api.user.timezone = 'America/New_York';
    await signIn(page);
    await expect.poll(() => api.requestsTo('PATCH', PROFILE_UPDATE).length).toBe(1);
    const [request] = api.requestsTo('PATCH', PROFILE_UPDATE);
    expect(request.body).toEqual({ timezone: expect.stringMatching(BROWSER_ZONE) });
    expect(api.user.timezone).toMatch(BROWSER_ZONE);

    // Moving around the app does not send it again.
    await page.goto('/statistics');
    await page.goto('/profile');
    await expect(page.getByRole('heading', { name: 'Profile & Health Context' })).toBeVisible();
    expect(api.requestsTo('PATCH', PROFILE_UPDATE)).toHaveLength(1);
  });

  test('a login with a different stored zone sends it once', async ({ page, api }) => {
    api.user.timezone = '';
    await page.goto('/auth');
    await fillLogin(page, api.user.email, SEED_PASSWORD);
    await loginSubmit(page).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect.poll(() => api.requestsTo('PATCH', PROFILE_UPDATE).length).toBe(1);
    expect(api.requestsTo('PATCH', PROFILE_UPDATE)[0].body).toEqual({ timezone: expect.stringMatching(BROWSER_ZONE) });
    await page.waitForTimeout(500);
    expect(api.requestsTo('PATCH', PROFILE_UPDATE)).toHaveLength(1);
  });

  test('an equal zone sends nothing', async ({ page, api, signIn }) => {
    await signIn(page);
    await expect(page.getByRole('button', { name: 'Sign Out' })).toBeVisible();
    await page.waitForTimeout(700);
    expect(api.requestsTo('PATCH', PROFILE_UPDATE)).toHaveLength(0);
  });

  test('a failing sync is silent and does not disturb the page', async ({ page, api, signIn }) => {
    api.user.timezone = 'UTC';
    api.failNext('PATCH', PROFILE_UPDATE, 400, { timezone: ['Unknown time zone. Use an IANA name such as Europe/Kyiv.'] });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await signIn(page);
    await expect.poll(() => api.requestsTo('PATCH', PROFILE_UPDATE).length).toBe(1);
    await expect(page.getByRole('button', { name: 'Sign Out' })).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect(errors).toEqual([]);
    // Not retried within the session.
    await page.waitForTimeout(500);
    expect(api.requestsTo('PATCH', PROFILE_UPDATE)).toHaveLength(1);
  });

  test('the sync does not overwrite health context typed meanwhile', async ({ page, api, signIn }) => {
    api.user.timezone = 'UTC';
    api.delayNext('PATCH', PROFILE_UPDATE, 800);
    await signIn(page, '/profile');
    await page.getByLabel('Health context').fill('Typed while syncing');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Profile updated successfully.')).toBeVisible();
    await page.waitForTimeout(1200);
    await expect(page.getByLabel('Health context')).toHaveValue('Typed while syncing');
  });
});
