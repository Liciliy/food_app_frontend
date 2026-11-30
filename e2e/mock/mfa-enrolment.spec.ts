/**
 * Two-factor card on the profile page: status, enrolment for both methods,
 * backup codes, deactivation and regeneration.
 */
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../support/fixtures';
import { MOCK_APP_CODE, MOCK_APP_SECRET, MOCK_EMAIL_CODE, MOCK_OTPAUTH_URI } from '../support/mock-api';

function card(page: Page): Locator {
  return page.getByRole('region', { name: 'Two-factor authentication' });
}

function backupCodeList(page: Page): Locator {
  return card(page).getByRole('list', { name: 'Your backup codes' });
}

async function readBackupCodes(page: Page): Promise<string[]> {
  return (await backupCodeList(page).getByRole('listitem').allTextContents()).map((text) => text.trim());
}

async function finishBackupCodes(page: Page): Promise<void> {
  const done = card(page).getByRole('button', { name: 'Done' });
  await expect(done).toBeDisabled();
  await card(page).getByLabel('I saved these codes').check();
  await done.click();
}

test.describe('two-factor card', () => {
  test('shows that two-factor is off and offers both methods', async ({ page, signIn }) => {
    await signIn(page, '/profile');
    await expect(card(page)).toContainText('Add a second step at sign-in');
    await expect(card(page).getByText('Email code')).toBeVisible();
    await expect(card(page).getByText('Authenticator app')).toBeVisible();
    await expect(card(page).getByRole('button', { name: 'Turn on Email code' })).toBeVisible();
    await expect(card(page).getByRole('button', { name: 'Turn on Authenticator app' })).toBeVisible();
  });

  test('lists the methods that are already on', async ({ page, api, signIn }) => {
    api.enableMfa(['email', 'app']);
    await signIn(page, '/profile');
    await expect(card(page)).toContainText('asks for a second code');
    await expect(card(page).getByText('On', { exact: true })).toHaveCount(2);
    await expect(card(page).getByText('Primary', { exact: true })).toHaveCount(1);
    await expect(card(page).getByRole('button', { name: 'Turn on Email code' })).toHaveCount(0);
  });

  test('email method: request, wrong code, confirm, backup codes shown once', async ({ page, api, signIn }) => {
    await signIn(page, '/profile');
    await card(page).getByRole('button', { name: 'Turn on Email code' }).click();
    await expect(card(page)).toContainText('We emailed a 6-digit code');
    expect(api.emailedMfaCodes).toBe(1);
    expect(api.requestsTo('POST', '/auth/mfa/email/activate/')[0].body).toEqual({});

    const code = card(page).getByLabel('Code', { exact: true });
    await expect(code).toHaveAttribute('autocomplete', 'one-time-code');
    await expect(code).toHaveAttribute('inputmode', 'numeric');
    await code.fill('111111');
    await card(page).getByRole('button', { name: 'Confirm' }).click();
    await expect(card(page).getByRole('alert')).toContainText('That code is wrong or has expired.');
    expect(api.activeMfaMethods()).toEqual([]);

    await code.fill(MOCK_EMAIL_CODE);
    await card(page).getByRole('button', { name: 'Confirm' }).click();

    await expect(card(page).getByRole('heading', { name: 'Your backup codes' })).toBeVisible();
    await expect(card(page)).toContainText('will not be shown again');
    const codes = await readBackupCodes(page);
    expect(codes).toHaveLength(4);
    expect(api.activeMfaMethods()).toEqual(['email']);

    await finishBackupCodes(page);
    await expect(backupCodeList(page)).toHaveCount(0);
    await expect(card(page).getByText('On', { exact: true })).toHaveCount(1);
    await expect(card(page).getByRole('button', { name: 'Turn off Email code' })).toBeVisible();
    // The codes are gone for good after "Done".
    await expect(card(page)).not.toContainText(codes[0]);
  });

  test('email method: a new code can be requested during enrolment', async ({ page, api, signIn }) => {
    await signIn(page, '/profile');
    await card(page).getByRole('button', { name: 'Turn on Email code' }).click();
    await card(page).getByRole('button', { name: 'Send a new code' }).click();
    await expect(card(page).getByRole('status')).toContainText('A new code is on its way.');
    expect(api.emailedMfaCodes).toBe(2);
  });

  test('cancelling enrolment leaves the method off', async ({ page, api, signIn }) => {
    await signIn(page, '/profile');
    await card(page).getByRole('button', { name: 'Turn on Email code' }).click();
    await card(page).getByRole('button', { name: 'Cancel' }).click();
    await expect(card(page).getByRole('button', { name: 'Turn on Email code' })).toBeVisible();
    expect(api.activeMfaMethods()).toEqual([]);
  });

  test('app method: shows the secret key and setup link, then confirms with the app code', async ({ page, api, signIn }) => {
    await signIn(page, '/profile');
    await card(page).getByRole('button', { name: 'Turn on Authenticator app' }).click();

    await expect(card(page).getByTestId('mfa-secret')).toHaveText(MOCK_APP_SECRET);
    await expect(card(page).getByTestId('mfa-uri')).toHaveText(MOCK_OTPAUTH_URI);
    await expect(card(page).getByRole('button', { name: 'Copy secret key' })).toBeVisible();
    expect(api.emailedMfaCodes).toBe(0);

    await card(page).getByLabel('Code', { exact: true }).fill(MOCK_APP_CODE);
    await card(page).getByRole('button', { name: 'Confirm' }).click();
    await expect(backupCodeList(page)).toBeVisible();
    await finishBackupCodes(page);

    // The secret is never shown again.
    await expect(card(page).getByTestId('mfa-secret')).toHaveCount(0);
    expect(api.activeMfaMethods()).toEqual(['app']);
    const storage = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
    expect(storage).not.toContain('JBSWY3DP');
  });

  test('backup codes can be downloaded as a text file', async ({ page, signIn }) => {
    await signIn(page, '/profile');
    await card(page).getByRole('button', { name: 'Turn on Email code' }).click();
    await card(page).getByLabel('Code', { exact: true }).fill(MOCK_EMAIL_CODE);
    await card(page).getByRole('button', { name: 'Confirm' }).click();
    const codes = await readBackupCodes(page);

    const downloadPromise = page.waitForEvent('download');
    await card(page).getByRole('button', { name: 'Download' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('backup-codes.txt');
    const path = await download.path();
    const { readFileSync } = await import('node:fs');
    expect(readFileSync(path, 'utf-8').trim().split('\n')).toEqual(codes);
  });

  test('turning a method off asks first, then removes it', async ({ page, api, signIn }) => {
    api.enableMfa(['email']);
    await signIn(page, '/profile');
    await card(page).getByRole('button', { name: 'Turn off Email code' }).click();
    await expect(card(page)).toContainText('Sign-in will no longer ask for it.');
    // No request until confirmed.
    expect(api.requestsTo('POST', '/auth/mfa/email/deactivate/')).toHaveLength(0);

    await card(page).getByRole('button', { name: 'Keep it' }).click();
    await expect(card(page).getByRole('button', { name: 'Turn off Email code' })).toBeVisible();

    await card(page).getByRole('button', { name: 'Turn off Email code' }).click();
    await card(page).getByRole('button', { name: 'Yes, turn off' }).click();
    await expect(card(page).getByRole('status')).toContainText('Email code is turned off.');
    await expect(card(page).getByRole('button', { name: 'Turn on Email code' })).toBeVisible();
    expect(api.requestsTo('POST', '/auth/mfa/email/deactivate/')[0].body).toEqual({});
    expect(api.activeMfaMethods()).toEqual([]);
  });

  test('the primary method cannot be turned off while another is on', async ({ page, api, signIn }) => {
    api.enableMfa(['email', 'app']);
    await signIn(page, '/profile');
    await card(page).getByRole('button', { name: 'Turn off Email code' }).click();
    await card(page).getByRole('button', { name: 'Yes, turn off' }).click();
    await expect(card(page).getByRole('alert')).toContainText('This is your main method.');
    expect(api.activeMfaMethods()).toEqual(['email', 'app']);

    // The other method can go, then the primary one.
    await card(page).getByRole('button', { name: 'Cancel' }).or(card(page).getByRole('button', { name: 'Keep it' })).click();
    await card(page).getByRole('button', { name: 'Turn off Authenticator app' }).click();
    await card(page).getByRole('button', { name: 'Yes, turn off' }).click();
    await expect(card(page).getByRole('status')).toContainText('Authenticator app is turned off.');
    expect(api.activeMfaMethods()).toEqual(['email']);
  });

  test('new backup codes replace the old ones', async ({ page, api, signIn }) => {
    const oldCodes = api.enableMfa(['email']);
    await signIn(page, '/profile');
    await card(page).getByRole('button', { name: 'New backup codes for Email code' }).click();
    await expect(card(page)).toContainText('The old ones will stop working.');
    await card(page).getByRole('button', { name: 'Yes, create new codes' }).click();

    await expect(card(page).getByRole('heading', { name: 'Your backup codes' })).toBeVisible();
    const newCodes = await readBackupCodes(page);
    expect(newCodes).toHaveLength(4);
    expect(newCodes.some((code) => oldCodes.includes(code))).toBe(false);
    expect(api.requestsTo('POST', '/auth/mfa/email/codes/regenerate/')[0].body).toEqual({});
    await finishBackupCodes(page);
  });

  test('when the server requires a code, deactivation sends one', async ({ page, api, signIn }) => {
    api.mfaPolicy.confirm_disable_with_code = true;
    api.enableMfa(['email']);
    await signIn(page, '/profile');
    await card(page).getByRole('button', { name: 'Turn off Email code' }).click();
    // For the email method the code is emailed first.
    await expect.poll(() => api.emailedMfaCodes).toBe(1);
    expect(api.requestsTo('POST', '/auth/mfa/code/request/')[0].body).toEqual({ method: 'email' });

    await card(page).getByLabel('Code', { exact: true }).fill('999999');
    await card(page).getByRole('button', { name: 'Turn off', exact: true }).click();
    await expect(card(page).getByRole('alert')).toContainText('That code is wrong or has expired.');

    await card(page).getByLabel('Code', { exact: true }).fill(MOCK_EMAIL_CODE);
    await card(page).getByRole('button', { name: 'Turn off', exact: true }).click();
    await expect(card(page).getByRole('status')).toContainText('turned off');
    expect(api.requestsTo('POST', '/auth/mfa/email/deactivate/').at(-1)?.body).toEqual({ code: MOCK_EMAIL_CODE });
  });

  test('when the server requires a code, regeneration sends one', async ({ page, api, signIn }) => {
    api.mfaPolicy.confirm_regeneration_with_code = true;
    api.enableMfa(['app']);
    await signIn(page, '/profile');
    await card(page).getByRole('button', { name: 'New backup codes for Authenticator app' }).click();
    // The app method needs no email.
    expect(api.emailedMfaCodes).toBe(0);
    await card(page).getByLabel('Code', { exact: true }).fill(MOCK_APP_CODE);
    await card(page).getByRole('button', { name: 'New backup codes', exact: true }).click();
    await expect(backupCodeList(page)).toBeVisible();
    expect(api.requestsTo('POST', '/auth/mfa/app/codes/regenerate/')[0].body).toEqual({ code: MOCK_APP_CODE });
  });

  test('regeneration is hidden when the server does not allow it', async ({ page, api, signIn }) => {
    api.mfaPolicy.allow_backup_codes_regeneration = false;
    api.enableMfa(['email']);
    await signIn(page, '/profile');
    await expect(card(page).getByRole('button', { name: 'Turn off Email code' })).toBeVisible();
    await expect(card(page).getByRole('button', { name: /New backup codes/ })).toHaveCount(0);
  });

  test('throttling when starting enrolment is explained', async ({ page, api, signIn }) => {
    await signIn(page, '/profile');
    api.failNext('POST', '/auth/mfa/email/activate/', 429, { detail: 'Request was throttled. Expected available in 3000 seconds.' });
    await card(page).getByRole('button', { name: 'Turn on Email code' }).click();
    await expect(card(page).getByRole('alert')).toContainText('Too many attempts. Please try again later.');
    await expect(card(page).getByRole('button', { name: 'Turn on Email code' })).toBeVisible();
  });

  test('the card is in Ukrainian when that language is chosen', async ({ page, signIn }) => {
    await page.addInitScript(() => localStorage.setItem('i18nextLng', 'uk'));
    await signIn(page, '/profile');
    const ukCard = page.getByRole('region', { name: 'Двофакторна автентифікація' });
    await expect(ukCard).toBeVisible();
    await expect(ukCard.getByRole('button', { name: 'Увімкнути: Код на пошту' })).toBeVisible();
  });
});
