import { expect, test } from '../support/fixtures';

test.describe('log a meal by text', () => {
  test.beforeEach(async ({ page, signIn }) => {
    await signIn(page);
    await page.getByRole('button', { name: 'Text' }).click();
  });

  test('submit is disabled until text is entered', async ({ page }) => {
    const submit = page.getByRole('button', { name: 'Submit meal' });
    await expect(submit).toBeDisabled();
    await page.getByLabel('Describe your meal').fill('   ');
    await expect(submit).toBeDisabled();
    await page.getByLabel('Describe your meal').fill('Two eggs');
    await expect(submit).toBeEnabled();
  });

  test('a submitted meal is logged and appears on the dashboard', async ({ page, api }) => {
    await page.getByLabel('Describe your meal').fill('Grilled chicken with rice');
    await page.getByRole('button', { name: 'Submit meal' }).click();

    await expect(page.getByText('Meal logged! 420 calories recorded.')).toBeVisible();
    await expect(page.getByLabel('Describe your meal')).toHaveValue('');

    const [request] = api.requestsTo('POST', '/food/voice-inputs/text/');
    expect(request.body).toMatchObject({
      text: 'Grilled chicken with rice',
      language: 'en',
      client_timezone: expect.stringMatching(/^Europe\/Ki(y)?ev$/),
    });

    const recent = page.locator('section', { has: page.getByRole('heading', { name: 'Recent Meals' }) });
    await expect(recent.getByText('Grilled chicken with rice')).toBeVisible();
    await expect(page.getByTestId('timeline-meal')).toHaveCount(1);
  });

  test('the success message counts detected food items', async ({ page }) => {
    await page.getByLabel('Describe your meal').fill('Oatmeal with banana and peanut butter');
    await page.getByRole('button', { name: 'Submit meal' }).click();
    await expect(page.getByText('3 food items detected')).toBeVisible();
    const recent = page.locator('section', { has: page.getByRole('heading', { name: 'Recent Meals' }) });
    await expect(recent.getByText('3 items').first()).toBeVisible();
    await expect(recent.getByText('Peanut butter').first()).toBeVisible();
  });

  test('a meal can be undone during the countdown', async ({ page, api }) => {
    await page.getByLabel('Describe your meal').fill('Accidental meal');
    await page.getByRole('button', { name: 'Submit meal' }).click();

    const undo = page.getByRole('button', { name: /Undo meal \(\d+s\)/ });
    await expect(undo).toBeVisible();
    await undo.click();

    await expect(undo).toBeHidden();
    expect(api.requests.some((request) => /\/food\/meals\/\d+\/revert\/$/.test(request.path))).toBe(true);
    const recent = page.locator('section', { has: page.getByRole('heading', { name: 'Recent Meals' }) });
    await expect(recent.getByText('Accidental meal')).toBeHidden();
    await expect(page.getByTestId('timeline-meal')).toHaveCount(0);
  });

  test('the undo button counts down and disappears after 5 seconds', async ({ page }) => {
    await page.getByLabel('Describe your meal').fill('Kept meal');
    await page.getByRole('button', { name: 'Submit meal' }).click();

    await expect(page.getByRole('button', { name: 'Undo meal (5s)' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Undo meal \([1-4]s\)/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Undo meal/ })).toBeHidden({ timeout: 8000 });
  });

  test('a backend error is shown and the text is kept for retry', async ({ page, api }) => {
    api.failNext('POST', '/food/voice-inputs/text/', 500, { detail: 'Analysis service unavailable' });
    await page.getByLabel('Describe your meal').fill('Soup');
    await page.getByRole('button', { name: 'Submit meal' }).click();

    await expect(page.getByText('Analysis service unavailable')).toBeVisible();
    await expect(page.getByLabel('Describe your meal')).toHaveValue('Soup');

    await page.getByRole('button', { name: 'Submit meal' }).click();
    await expect(page.getByText('Meal logged! 420 calories recorded.')).toBeVisible();
  });

  test('the button shows progress while the meal is analyzed', async ({ page, api }) => {
    api.delayNext('POST', '/food/voice-inputs/text/', 1500);
    await page.getByLabel('Describe your meal').fill('Slow meal');
    await page.getByRole('button', { name: 'Submit meal' }).click();
    await expect(page.getByRole('button', { name: 'Analyzing your meal...' })).toBeVisible();
    await expect(page.getByText('Meal logged! 420 calories recorded.')).toBeVisible();
  });
});
