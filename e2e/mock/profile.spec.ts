import { expect, test } from '../support/fixtures';
import { MOCK_TRANSCRIPTION } from '../support/mock-api';

test.describe('profile and health context', () => {
  test('shows the empty state before any context is saved', async ({ page, signIn }) => {
    test.fail(true, 'BUG: backend returns health_context_structured = {} for new users; ProfilePage checks `!structured`, so the empty-state hint never shows.');
    await signIn(page, '/profile');
    await expect(page.getByRole('heading', { name: 'Profile & Health Context' })).toBeVisible();
    await expect(page.getByText('Structured context will appear after you save text or upload a voice note.')).toBeVisible({ timeout: 3000 });
  });

  test('saving text context stores it and shows the parsed version', async ({ page, api, signIn }) => {
    await signIn(page, '/profile');
    await page.getByLabel('Health context').fill('I am vegetarian and want more iron.');
    await page.getByLabel('Applies from').fill('2026-10-01');
    await page.getByRole('button', { name: 'Save' }).click();

    await expect(page.getByText('Mock parsed health context.')).toBeVisible();
    await expect(page.getByText('vegetarian', { exact: true })).toBeVisible();
    await expect(page.getByText('iron_support', { exact: true })).toBeVisible();
    expect(api.requestsTo('PATCH', '/auth/profile/update/')[0].body).toEqual({
      health_context: 'I am vegetarian and want more iron.',
      health_context_applied_at: '2026-10-01',
    });
  });

  test('existing context is loaded into the form', async ({ page, api, signIn }) => {
    api.user = { ...api.user, health_context: 'Training for a marathon', health_context_applied_at: '2026-09-01' };
    await signIn(page, '/profile');
    await expect(page.getByLabel('Health context')).toHaveValue('Training for a marathon');
    await expect(page.getByLabel('Applies from')).toHaveValue('2026-09-01');
  });

  test('a voice note can be recorded, uploaded, and parsed', async ({ page, api, signIn }) => {
    await signIn(page, '/profile');
    await expect(page.getByText('No voice note recorded yet.')).toBeVisible();
    await page.getByRole('button', { name: 'Start Voice Note' }).click();
    await expect(page.getByText(/Recording\.\.\. \d+s/)).toBeVisible();
    await page.waitForTimeout(800);
    await page.getByRole('button', { name: 'Stop Recording' }).click();
    await expect(page.getByText('Voice note ready to upload.')).toBeVisible();

    await page.getByRole('button', { name: 'Upload Voice Note' }).click();
    await expect(page.getByText('Mock voice health context.')).toBeVisible();
    await expect(page.getByLabel('Health context')).toHaveValue(MOCK_TRANSCRIPTION);
    expect(api.requestsTo('POST', '/auth/profile/health-context/voice/')).toHaveLength(1);
  });

  test('a recorded voice note can be discarded', async ({ page, api, signIn }) => {
    await signIn(page, '/profile');
    await page.getByRole('button', { name: 'Start Voice Note' }).click();
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: 'Stop Recording' }).click();
    await page.getByRole('button', { name: 'Discard' }).click();
    await expect(page.getByText('No voice note recorded yet.')).toBeVisible();
    expect(api.requestsTo('POST', '/auth/profile/health-context/voice/')).toHaveLength(0);
  });

  test('View Reports opens the statistics page', async ({ page, signIn }) => {
    await signIn(page, '/profile');
    await page.getByRole('button', { name: 'View Reports' }).click();
    await expect(page).toHaveURL(/\/statistics/);
  });
});
