/**
 * Forgot password: request form, neutral confirmation, and the
 * /reset-password/:uid/:token page with the emailed link.
 */
import type { Page } from '@playwright/test';
import { expect, fillLogin, loginSubmit, test, TOKEN_STORAGE_KEY } from '../support/fixtures';
import type { MockApi } from '../support/mock-api';
import { SEED_PASSWORD } from '../support/env';

const NEW_PASSWORD = 'Brand-New-Pass1';

async function submitRequest(page: Page, email: string): Promise<void> {
  await page.goto('/auth');
  await page.getByRole('button', { name: 'Forgot password?' }).click();
  await page.getByLabel('Email Address').fill(email);
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
}

async function requestLink(page: Page, api: MockApi): Promise<{ uid: string; token: string }> {
  await submitRequest(page, api.user.email);
  if (api.lastResetLink === null) {
    throw new Error('The mock sent no reset link');
  }
  return api.lastResetLink;
}

async function fillNewPassword(page: Page, first: string, second: string): Promise<void> {
  await page.getByLabel('New password', { exact: true }).fill(first);
  await page.getByLabel('Confirm new password').fill(second);
  await page.getByRole('button', { name: 'Save new password' }).click();
}

test.describe('forgot password: request', () => {
  test('a link is requested and the confirmation is neutral', async ({ page, api }) => {
    await page.goto('/auth');
    await page.getByRole('button', { name: 'Forgot password?' }).click();
    await expect(page.getByRole('heading', { name: 'Reset your password' })).toBeVisible();

    await page.getByLabel('Email Address').fill(api.user.email);
    await page.getByRole('button', { name: 'Send reset link' }).click();
    const confirmation = page.getByRole('status');
    await expect(confirmation).toContainText('If an account exists for this email, we sent a link');
    expect(api.requestsTo('POST', '/auth/password/reset/')[0].body).toEqual({ email: api.user.email });
    expect(api.lastResetLink).not.toBeNull();
  });

  test('an unknown email gets exactly the same answer', async ({ page, api }) => {
    await submitRequest(page, 'nobody@example.com');
    await expect(page.getByRole('status')).toContainText('If an account exists for this email, we sent a link');
    expect(api.resetEmailsSent).toBe(0);
  });

  test('empty and malformed emails are rejected before sending', async ({ page, api }) => {
    await page.goto('/auth');
    await page.getByRole('button', { name: 'Forgot password?' }).click();
    await page.getByRole('button', { name: 'Send reset link' }).click();
    await expect(page.getByText('Email is required')).toBeVisible();
    await page.getByLabel('Email Address').fill('not-an-email');
    await page.getByRole('button', { name: 'Send reset link' }).click();
    await expect(page.getByText('Please enter a valid email address')).toBeVisible();
    expect(api.requestsTo('POST', '/auth/password/reset/')).toHaveLength(0);
  });

  test('throttling (429) is explained and the form stays', async ({ page, api }) => {
    api.failNext('POST', '/auth/password/reset/', 429, { detail: 'Request was throttled. Expected available in 3000 seconds.' });
    await page.goto('/auth');
    await page.getByRole('button', { name: 'Forgot password?' }).click();
    await page.getByLabel('Email Address').fill(api.user.email);
    await page.getByRole('button', { name: 'Send reset link' }).click();
    await expect(page.getByRole('alert')).toContainText('Too many attempts. Please try again later.');
    await expect(page.getByRole('button', { name: 'Send reset link' })).toBeEnabled();
  });

  test('back to sign in returns to the login form', async ({ page, api }) => {
    void api;
    await page.goto('/auth');
    await page.getByRole('button', { name: 'Forgot password?' }).click();
    await page.getByRole('button', { name: 'Back to sign in' }).click();
    await expect(page.getByRole('heading', { name: 'Welcome Back' })).toBeVisible();
  });
});

test.describe('reset password page', () => {
  test('a valid link sets the password and sends the user to a login with a message', async ({ page, api }) => {
    const { uid, token } = await requestLink(page, api);
    await page.goto(`/reset-password/${uid}/${token}`);
    await expect(page.getByRole('heading', { name: 'Choose a new password' })).toBeVisible();
    await fillNewPassword(page, NEW_PASSWORD, NEW_PASSWORD);

    await expect(page).toHaveURL(/\/auth$/);
    await expect(page.getByRole('status')).toContainText('Your password was changed. Sign in with your new password.');
    expect(api.requestsTo('POST', '/auth/password/reset/confirm/')[0].body).toEqual({
      uid,
      token,
      new_password1: NEW_PASSWORD,
      new_password2: NEW_PASSWORD,
    });

    // The new password signs in; the old one no longer does.
    await fillLogin(page, api.user.email, SEED_PASSWORD);
    await loginSubmit(page).click();
    await expect(page.getByRole('alert')).toContainText('Unable to log in');
    await fillLogin(page, api.user.email, NEW_PASSWORD);
    await loginSubmit(page).click();
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test('the new-password fields can be shown and hidden', async ({ page, api }) => {
    const { uid, token } = await requestLink(page, api);
    await page.goto(`/reset-password/${uid}/${token}`);
    const first = page.getByLabel('New password', { exact: true });
    await expect(first).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Show passwords' }).click();
    await expect(first).toHaveAttribute('type', 'text');
    await expect(page.getByLabel('Confirm new password')).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Hide passwords' }).click();
    await expect(first).toHaveAttribute('type', 'password');
  });

  test('mismatched or weak passwords are stopped on the page', async ({ page, api }) => {
    const { uid, token } = await requestLink(page, api);
    await page.goto(`/reset-password/${uid}/${token}`);

    await fillNewPassword(page, NEW_PASSWORD, 'Another-Pass1');
    await expect(page.getByText("Passwords don't match")).toBeVisible();

    await fillNewPassword(page, 'short', 'short');
    await expect(page.getByText('Password must be at least 8 characters')).toBeVisible();

    await fillNewPassword(page, 'alllowercase1', 'alllowercase1');
    await expect(page.getByText('Password must contain at least one uppercase letter')).toBeVisible();
    expect(api.requestsTo('POST', '/auth/password/reset/confirm/')).toHaveLength(0);
  });

  test('password rules from the server are shown under the field', async ({ page, api }) => {
    const { uid, token } = await requestLink(page, api);
    api.failNext('POST', '/auth/password/reset/confirm/', 400, {
      new_password2: ['This password is too common.', 'This password is entirely numeric.'],
    });
    await page.goto(`/reset-password/${uid}/${token}`);
    await fillNewPassword(page, NEW_PASSWORD, NEW_PASSWORD);
    await expect(page.getByText('This password is too common. This password is entirely numeric.')).toBeVisible();
    await expect(page).toHaveURL(/\/reset-password\//);
  });

  test('an invalid or expired link offers a new one', async ({ page, api }) => {
    const { uid } = await requestLink(page, api);
    await page.goto(`/reset-password/${uid}/not-the-right-token`);
    await fillNewPassword(page, NEW_PASSWORD, NEW_PASSWORD);

    await expect(page.getByRole('heading', { name: 'This link is no longer valid' })).toBeVisible();
    await page.getByRole('link', { name: 'Request a new link' }).click();
    await expect(page.getByRole('heading', { name: 'Reset your password' })).toBeVisible();
  });

  test('a damaged uid is reported the same way', async ({ page, api }) => {
    const { token } = await requestLink(page, api);
    await page.goto(`/reset-password/zzzz/${token}`);
    await fillNewPassword(page, NEW_PASSWORD, NEW_PASSWORD);
    await expect(page.getByRole('heading', { name: 'This link is no longer valid' })).toBeVisible();
  });

  test('a link works only once', async ({ page, api }) => {
    const { uid, token } = await requestLink(page, api);
    await page.goto(`/reset-password/${uid}/${token}`);
    await fillNewPassword(page, NEW_PASSWORD, NEW_PASSWORD);
    await expect(page).toHaveURL(/\/auth$/);

    await page.goto(`/reset-password/${uid}/${token}`);
    await fillNewPassword(page, 'Third-Password1', 'Third-Password1');
    await expect(page.getByRole('heading', { name: 'This link is no longer valid' })).toBeVisible();
  });

  test('a signed-in user can open the link and ends up signed out', async ({ page, api, signIn }) => {
    const { uid, token } = await requestLink(page, api);
    await signIn(page, `/reset-password/${uid}/${token}`);
    await expect(page.getByRole('heading', { name: 'Choose a new password' })).toBeVisible();
    await fillNewPassword(page, NEW_PASSWORD, NEW_PASSWORD);

    await expect(page).toHaveURL(/\/auth$/);
    await expect(page.getByRole('heading', { name: 'Welcome Back' })).toBeVisible();
    expect(await page.evaluate((key) => localStorage.getItem(key), TOKEN_STORAGE_KEY)).toBeNull();
  });

  test('network and throttling errors keep the form', async ({ page, api }) => {
    const { uid, token } = await requestLink(page, api);
    await page.goto(`/reset-password/${uid}/${token}`);
    api.failNext('POST', '/auth/password/reset/confirm/', 429, { detail: 'Request was throttled.' });
    await fillNewPassword(page, NEW_PASSWORD, NEW_PASSWORD);
    await expect(page.getByRole('alert')).toContainText('Too many attempts. Please try again later.');
    await expect(page.getByLabel('New password', { exact: true })).toHaveValue(NEW_PASSWORD);
  });

  test('the page is in Ukrainian when that language is chosen', async ({ page, api }) => {
    void api;
    await page.addInitScript(() => localStorage.setItem('i18nextLng', 'uk'));
    await page.goto('/reset-password/1/abc');
    await expect(page.getByRole('heading', { name: 'Новий пароль' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Зберегти новий пароль' })).toBeVisible();
  });
});
