/**
 * Login with two-factor authentication: the password step answers
 * `mfa_required`, then a code (email, app or backup) completes the login.
 */
import type { Page } from '@playwright/test';
import { expect, fillLogin, loginSubmit, test, TOKEN_STORAGE_KEY } from '../support/fixtures';
import { MOCK_APP_CODE, MOCK_EMAIL_CODE, type MockApi } from '../support/mock-api';
import { SEED_PASSWORD } from '../support/env';

const CODE_PATH = '/auth/login/code/';

async function startLogin(page: Page, api: MockApi): Promise<void> {
  await page.goto('/auth');
  await fillLogin(page, api.user.email, SEED_PASSWORD);
  await loginSubmit(page).click();
  await expect(page.getByRole('heading', { name: 'Two-step verification' })).toBeVisible();
}

async function submitCode(page: Page, code: string): Promise<void> {
  await page.getByLabel('Verification code').fill(code);
  await page.getByRole('button', { name: 'Verify' }).click();
}

test.describe('login with a second factor', () => {
  test('email method: the code step replaces the form and the right code signs in', async ({ page, api }) => {
    api.enableMfa(['email']);
    await startLogin(page, api);

    await expect(page.getByText('Enter the code we emailed you.')).toBeVisible();
    await expect(page.getByLabel('Email Address')).toBeHidden();
    // Not logged in yet: no token stored, no authenticated request made.
    expect(await page.evaluate((key) => localStorage.getItem(key), TOKEN_STORAGE_KEY)).toBeNull();
    expect(api.requestsTo('GET', '/auth/profile/')).toHaveLength(0);
    expect(api.emailedMfaCodes).toBe(1);

    const input = page.getByLabel('Verification code');
    await expect(input).toHaveAttribute('autocomplete', 'one-time-code');
    await expect(input).toHaveAttribute('inputmode', 'numeric');

    await submitCode(page, MOCK_EMAIL_CODE);
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('button', { name: 'Sign Out' })).toBeVisible();
    expect(await page.evaluate((key) => localStorage.getItem(key), TOKEN_STORAGE_KEY)).toBe('mock-token');

    const [request] = api.requestsTo('POST', CODE_PATH);
    expect(request.body).toEqual({ ephemeral_token: expect.stringMatching(/^eph-/), code: MOCK_EMAIL_CODE });
    // The ephemeral token stays in memory only.
    const storage = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
    expect(storage).not.toContain('eph-');
  });

  test('app method: asks for the authenticator code and offers no resend', async ({ page, api }) => {
    api.enableMfa(['app']);
    await startLogin(page, api);
    await expect(page.getByText('Enter the code from your authenticator app.')).toBeVisible();
    await expect(page.getByRole('button', { name: /Send a new code/ })).toHaveCount(0);
    expect(api.emailedMfaCodes).toBe(0);

    await submitCode(page, MOCK_APP_CODE);
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test('a wrong code shows an error, keeps the step and can be corrected', async ({ page, api }) => {
    api.enableMfa(['email']);
    await startLogin(page, api);

    await submitCode(page, '000000');
    await expect(page.getByRole('alert')).toContainText('That code is wrong or has expired');
    await expect(page.getByLabel('Verification code')).toHaveValue('000000');
    await expect(page).toHaveURL(/\/auth$/);

    await submitCode(page, MOCK_EMAIL_CODE);
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test('a backup code works once', async ({ page, api }) => {
    const [backupCode] = api.enableMfa(['email']);
    await startLogin(page, api);
    await submitCode(page, backupCode);
    await expect(page).toHaveURL(/\/dashboard$/);

    await page.getByRole('button', { name: 'Sign Out' }).click();
    await startLogin(page, api);
    await submitCode(page, backupCode);
    await expect(page.getByRole('alert')).toContainText('That code is wrong or has expired');
    await expect(page).toHaveURL(/\/auth$/);
  });

  test('the new-code button waits for a cooldown, then sends the email again', async ({ page, api }) => {
    api.enableMfa(['email']);
    await page.clock.install();
    await startLogin(page, api);

    await expect(page.getByRole('button', { name: /Send a new code in \d+s/ })).toBeDisabled();
    await page.clock.fastForward(31_000);
    const resend = page.getByRole('button', { name: 'Send a new code', exact: true });
    await expect(resend).toBeEnabled();
    await resend.click();

    await expect(page.getByRole('status')).toContainText('A new code is on its way.');
    expect(api.requestsTo('POST', '/auth/login/code/resend/')).toHaveLength(1);
    expect(api.emailedMfaCodes).toBe(2);
    // The cooldown starts again.
    await expect(page.getByRole('button', { name: /Send a new code in \d+s/ })).toBeDisabled();
  });

  test('an expired ephemeral token sends the user back to the password form', async ({ page, api }) => {
    api.enableMfa(['email']);
    await startLogin(page, api);
    api.expireEphemeralTokens();

    await submitCode(page, MOCK_EMAIL_CODE);
    await expect(page.getByRole('heading', { name: 'Welcome Back' })).toBeVisible();
    await expect(page.getByRole('alert')).toContainText('Your sign-in session expired. Please sign in again.');
    await expect(page.getByLabel('Password', { exact: true })).toHaveValue('');
  });

  test('back to sign in returns to an empty password and the typed email', async ({ page, api }) => {
    api.enableMfa(['email']);
    await startLogin(page, api);
    await page.getByRole('button', { name: 'Back to sign in' }).click();

    await expect(page.getByRole('heading', { name: 'Welcome Back' })).toBeVisible();
    await expect(page.getByLabel('Email Address')).toHaveValue(api.user.email);
    await expect(page.getByLabel('Password', { exact: true })).toHaveValue('');
  });

  test('throttling (429) is explained and the step stays open', async ({ page, api }) => {
    api.enableMfa(['email']);
    await startLogin(page, api);
    api.failNext('POST', CODE_PATH, 429, { detail: 'Request was throttled. Expected available in 60 seconds.' });

    await submitCode(page, MOCK_EMAIL_CODE);
    await expect(page.getByRole('alert')).toContainText('Too many attempts. Please try again later.');
    await expect(page.getByLabel('Verification code')).toBeVisible();
  });

  test('a code email that cannot be sent (503) is reported on the password step', async ({ page, api }) => {
    api.enableMfa(['email']);
    api.failNext('POST', '/auth/login/', 503, { detail: 'Could not send the verification code. Try again.' });
    await page.goto('/auth');
    await fillLogin(page, api.user.email, SEED_PASSWORD);
    await loginSubmit(page).click();
    await expect(page.getByRole('alert')).toContainText("We couldn't send the verification code");
    await expect(page.getByRole('heading', { name: 'Welcome Back' })).toBeVisible();
  });

  test('after the code step the user lands on the page they asked for', async ({ page, api }) => {
    api.enableMfa(['email']);
    await page.goto('/statistics');
    await fillLogin(page, api.user.email, SEED_PASSWORD);
    await loginSubmit(page).click();
    await submitCode(page, MOCK_EMAIL_CODE);
    await expect(page).toHaveURL(/\/statistics$/);
  });

  test('the code step is in Ukrainian when that language is chosen', async ({ page, api }) => {
    api.enableMfa(['email']);
    await page.addInitScript(() => localStorage.setItem('i18nextLng', 'uk'));
    await page.goto('/auth');
    await page.getByLabel('Електронна пошта').fill(api.user.email);
    await page.getByLabel('Пароль', { exact: true }).fill(SEED_PASSWORD);
    await page.locator('form').getByRole('button', { name: 'Увійти' }).click();
    await expect(page.getByRole('heading', { name: 'Двоетапна перевірка' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Підтвердити' })).toBeVisible();
  });

  test('tap targets on the code step are at least 44 px on phones', async ({ page, api }) => {
    api.enableMfa(['email']);
    await startLogin(page, api);
    const width = page.viewportSize()?.width ?? 1024;
    test.skip(width >= 640, 'phone layout only');
    for (const name of ['Verify', 'Back to sign in']) {
      const box = await page.getByRole('button', { name }).boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(43.5);
    }
  });
});
