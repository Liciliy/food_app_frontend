/**
 * Profile: the "saved, not analysed yet" notice (health_context_parse_status)
 * and the 5,000 character limit of the health context.
 */
import { expect, test } from '../support/fixtures';

const LIMIT = 5000;
const PARSE_FAILED = 'Your text was saved, but it has not been analysed yet.';

test.describe('health context parse status', () => {
  test('a failed analysis after saving text shows the notice and keeps the old structure', async ({ page, api, signIn }) => {
    api.user = {
      ...api.user,
      health_context: 'Old text',
      health_context_structured: { profile_summary: 'Previous structured summary.' },
    };
    api.nextParseStatus = 'failed';
    await signIn(page, '/profile');
    await expect(page.getByText(PARSE_FAILED)).toHaveCount(0);

    await page.getByLabel('Health context').fill('New text that cannot be analysed right now');
    await page.getByRole('button', { name: 'Save' }).click();

    await expect(page.getByRole('status').filter({ hasText: PARSE_FAILED })).toBeVisible();
    await expect(page.getByText('Profile updated successfully.')).toBeVisible();
    await expect(page.getByText('Previous structured summary.')).toBeVisible();
    await expect(page.getByLabel('Health context')).toHaveValue('New text that cannot be analysed right now');
  });

  test('a successful analysis shows no notice and clears an old one', async ({ page, api, signIn }) => {
    api.user = { ...api.user, health_context: 'Old text', health_context_parse_status: 'failed' };
    await signIn(page, '/profile');
    await expect(page.getByText(PARSE_FAILED)).toBeVisible();

    await page.getByLabel('Health context').fill('Vegetarian, more iron');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Mock parsed health context.')).toBeVisible();
    await expect(page.getByText(PARSE_FAILED)).toHaveCount(0);
  });

  test('a failed analysis of a voice note shows the notice', async ({ page, api, signIn }) => {
    api.nextParseStatus = 'failed';
    await signIn(page, '/profile');
    await page.getByRole('button', { name: 'Start Voice Note' }).click();
    await page.waitForTimeout(600);
    await page.getByRole('button', { name: 'Stop Recording' }).click();
    await page.getByRole('button', { name: 'Upload Voice Note' }).click();

    await expect(page.getByRole('status').filter({ hasText: PARSE_FAILED })).toBeVisible();
    await expect(page.getByLabel('Health context')).toHaveValue(/oatmeal/);
  });

  test('the notice is in Ukrainian when that language is chosen', async ({ page, api, signIn }) => {
    api.user = { ...api.user, health_context: 'x', health_context_parse_status: 'failed' };
    await page.addInitScript(() => localStorage.setItem('i18nextLng', 'uk'));
    await signIn(page, '/profile');
    await expect(page.getByText('Ваш текст збережено, але його ще не проаналізовано.')).toBeVisible();
  });
});

test.describe('health context length', () => {
  test('a counter shows the length and the limit', async ({ page, signIn }) => {
    await signIn(page, '/profile');
    await expect(page.getByText(`0 / ${LIMIT}`)).toBeVisible();
    await page.getByLabel('Health context').fill('twelve chars');
    await expect(page.getByText(`12 / ${LIMIT}`)).toBeVisible();
  });

  test('typing stops at the limit and a message says so', async ({ page, signIn }) => {
    await signIn(page, '/profile');
    const field = page.getByLabel('Health context');
    await expect(field).toHaveAttribute('maxlength', String(LIMIT));
    await field.fill('a'.repeat(LIMIT));
    await expect(page.getByText(`Limit of ${LIMIT} characters reached.`)).toBeVisible();
    await field.press('End');
    await page.keyboard.type('more');
    await expect(field).toHaveValue('a'.repeat(LIMIT));
  });

  test('the backend 400 for a too long text is shown and the text stays', async ({ page, api, signIn }) => {
    await signIn(page, '/profile');
    const field = page.getByLabel('Health context');
    // Setting the value from code skips maxlength, like an old cached page would.
    await field.evaluate((element: HTMLTextAreaElement, length: number) => {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
      setter?.call(element, 'b'.repeat(length));
      element.dispatchEvent(new Event('input', { bubbles: true }));
    }, LIMIT + 1);
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('alert')).toContainText('Ensure this field has no more than 5000 characters.');
    await expect(field).toHaveValue('b'.repeat(LIMIT + 1));
    expect(api.requestsTo('PATCH', '/auth/profile/update/')).toHaveLength(1);
  });
});
