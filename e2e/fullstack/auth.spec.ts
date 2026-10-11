/**
 * Full-stack auth: real Django + allauth + Knox, verification emails read
 * from the backend's file-based email outbox. No LLM involved, so these run
 * in fake mode only (no @real tag).
 */
import { expect, latestVerificationKey, seedAccount, test } from '../support/backend';
import { fillLogin, loginSubmit } from '../support/fixtures';

test('register, verify by email link, then sign in', async ({ page }) => {
  const email = `signup-${Date.now()}@example.com`;
  const password = 'Str0ng-Pass!';

  await page.goto('/auth');
  await page.getByRole('button', { name: 'Sign Up' }).first().click();
  await page.getByLabel('First Name').fill('Full');
  await page.getByLabel('Last Name').fill('Stack');
  await page.getByLabel('Email Address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByLabel('Confirm Password').fill(password);
  await page.locator('form').getByRole('button', { name: 'Sign Up' }).click();
  await expect(page.getByRole('heading', { name: 'Check Your Email' })).toBeVisible();

  await expect.poll(() => {
    try {
      return latestVerificationKey(email);
    } catch {
      return '';
    }
  }).not.toBe('');
  await page.goto(`/verify-email/${latestVerificationKey(email)}`);
  await expect(page.getByRole('heading', { name: 'Email Verified!' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue to Login' }).click();

  await fillLogin(page, email, password);
  await loginSubmit(page).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('button', { name: 'Sign Out' })).toBeVisible();
});

test('an unverified account cannot sign in', async ({ page }) => {
  const email = `unverified-${Date.now()}@example.com`;
  await page.goto('/auth');
  await page.getByRole('button', { name: 'Sign Up' }).first().click();
  await page.getByLabel('First Name').fill('Not');
  await page.getByLabel('Last Name').fill('Verified');
  await page.getByLabel('Email Address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('Str0ng-Pass!');
  await page.getByLabel('Confirm Password').fill('Str0ng-Pass!');
  await page.locator('form').getByRole('button', { name: 'Sign Up' }).click();
  await page.getByRole('button', { name: 'Go to Login' }).click();

  await fillLogin(page, email, 'Str0ng-Pass!');
  await loginSubmit(page).click();
  await expect(page.getByText(/verify your email address/i)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Resend verification email' })).toBeVisible();
  await expect(page).toHaveURL(/\/auth$/);
});

test('a seeded user signs in, sees history, and signs out', async ({ page }) => {
  const account = seedAccount('login');
  await page.goto('/auth');
  await fillLogin(page, account.email, account.password);
  await loginSubmit(page).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  const monthCard = page.locator('div', { has: page.getByText('This Month', { exact: true }) }).last();
  await expect(monthCard).not.toContainText('0 total meals');

  await page.getByRole('button', { name: 'Sign Out' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome Back' })).toBeVisible();
  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { name: 'Welcome Back' })).toBeVisible();
});
