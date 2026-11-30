/**
 * Full-stack account security against the real backend: password reset by
 * emailed link, email two-factor (enrol, then sign in with the emailed
 * code) and the browser time zone reaching the profile. Emails are read
 * from the backend's file-based outbox. No LLM involved.
 */
import {
  API_URL,
  apiLogin,
  emailedMfaCodes,
  expect,
  latestResetLinkParts,
  seedAccount,
  test,
  waitForNewMfaCode,
} from '../support/backend';
import { fillLogin, loginSubmit } from '../support/fixtures';

const NEW_PASSWORD = 'Brand-New-Pass-4821x';

test('password reset: request, emailed link, new password, sign in', async ({ page }) => {
  const account = seedAccount('reset');

  await page.goto('/auth');
  await page.getByRole('button', { name: 'Forgot password?' }).click();
  await page.getByLabel('Email Address').fill(account.email);
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await expect(page.getByRole('status')).toContainText('If an account exists for this email');

  await expect.poll(() => {
    try {
      return latestResetLinkParts(account.email).token;
    } catch {
      return '';
    }
  }, { timeout: 15_000 }).not.toBe('');
  const { uid, token } = latestResetLinkParts(account.email);
  await page.goto(`/reset-password/${uid}/${token}`);

  await page.getByLabel('New password', { exact: true }).fill(NEW_PASSWORD);
  await page.getByLabel('Confirm new password').fill(NEW_PASSWORD);
  await page.getByRole('button', { name: 'Save new password' }).click();
  await expect(page).toHaveURL(/\/auth$/);
  await expect(page.getByRole('status')).toContainText('Your password was changed');

  // The old password is refused, the new one signs in.
  await fillLogin(page, account.email, account.password);
  await loginSubmit(page).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page).toHaveURL(/\/auth$/);
  await fillLogin(page, account.email, NEW_PASSWORD);
  await loginSubmit(page).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  // The used link no longer works.
  await page.goto(`/reset-password/${uid}/${token}`);
  await page.getByLabel('New password', { exact: true }).fill(NEW_PASSWORD);
  await page.getByLabel('Confirm new password').fill(NEW_PASSWORD);
  await page.getByRole('button', { name: 'Save new password' }).click();
  await expect(page.getByRole('heading', { name: 'This link is no longer valid' })).toBeVisible();
});

test('password reset: an unknown email gets the same neutral answer', async ({ page }) => {
  await page.goto('/auth');
  await page.getByRole('button', { name: 'Forgot password?' }).click();
  await page.getByLabel('Email Address').fill(`nobody-${Date.now()}@example.com`);
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await expect(page.getByRole('status')).toContainText('If an account exists for this email');
});

test('email two-factor: enable on the profile page, then sign in with the emailed code', async ({ page }) => {
  const account = seedAccount('mfa-email');

  // Sign in normally (no MFA yet) and open the profile.
  await page.goto('/auth');
  await fillLogin(page, account.email, account.password);
  await loginSubmit(page).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto('/profile');

  const card = page.getByRole('region', { name: 'Two-factor authentication' });
  await card.getByRole('button', { name: 'Turn on Email code' }).click();
  await expect(card).toContainText('We emailed a 6-digit code');
  const enrolmentCode = await waitForNewMfaCode(account.email, 0);

  // A wrong code is refused, the emailed one confirms.
  await card.getByLabel('Code', { exact: true }).fill(enrolmentCode === '000000' ? '111111' : '000000');
  await card.getByRole('button', { name: 'Confirm' }).click();
  await expect(card.getByRole('alert')).toContainText('wrong or has expired');
  await card.getByLabel('Code', { exact: true }).fill(enrolmentCode);
  await card.getByRole('button', { name: 'Confirm' }).click();

  const backupCodes = card.getByRole('list', { name: 'Your backup codes' });
  await expect(backupCodes).toBeVisible();
  const codes = (await backupCodes.getByRole('listitem').allTextContents()).map((text) => text.trim());
  expect(codes.length).toBeGreaterThan(0);
  await card.getByLabel('I saved these codes').check();
  await card.getByRole('button', { name: 'Done' }).click();
  await expect(card.getByRole('button', { name: 'Turn off Email code' })).toBeVisible();

  // Sign out and in again: the password alone is no longer enough.
  const sentBeforeLogin = emailedMfaCodes(account.email).length;
  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'Sign Out' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome Back' })).toBeVisible();
  await fillLogin(page, account.email, account.password);
  await loginSubmit(page).click();
  await expect(page.getByRole('heading', { name: 'Two-step verification' })).toBeVisible();
  await expect(page).toHaveURL(/\/auth$/);

  const loginCode = await waitForNewMfaCode(account.email, sentBeforeLogin);
  await page.getByLabel('Verification code').fill(loginCode === '000000' ? '111111' : '000000');
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page.getByRole('alert')).toContainText('wrong or has expired');
  await page.getByLabel('Verification code').fill(loginCode);
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('button', { name: 'Sign Out' })).toBeVisible();

  // A backup code also works, once.
  await page.getByRole('button', { name: 'Sign Out' }).click();
  await fillLogin(page, account.email, account.password);
  await loginSubmit(page).click();
  await page.getByLabel('Verification code').fill(codes[0]);
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
});

test('the browser time zone is saved to the profile after login', async ({ page, request }) => {
  const account = seedAccount('timezone', 'UTC');

  await page.goto('/auth');
  await fillLogin(page, account.email, account.password);
  await loginSubmit(page).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  const token = await apiLogin(request, account);
  await expect.poll(async () => {
    const response = await request.get(`${API_URL}/auth/profile/`, {
      headers: { Authorization: `Token ${token}` },
    });
    return (await response.json()).timezone as string;
  }, { timeout: 15_000 }).toMatch(/^Europe\/Ki(y)?ev$/);
});
