/**
 * Health context parsing (LLM) and statistics computed by the real backend
 * from seeded history. The UI must show exactly what the API computes.
 */
import { API_URL, apiLogin, expect, isRealMode, seedAccount, signInAs, test } from '../support/backend';

test('saved health context is parsed into structured tags @real', async ({ page, request }) => {
  await signInAs(page, request, seedAccount('health-text'), '/profile');
  await page.getByLabel('Health context').fill('I am vegetarian and trying to improve my iron intake.');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(page.getByText('Summary', { exact: true })).toBeVisible();
  if (!isRealMode) {
    await expect(page.getByText('Fake parsed health context.')).toBeVisible();
    await expect(page.getByText('iron_support', { exact: true })).toBeVisible();
  }
  await page.reload();
  await expect(page.getByLabel('Health context')).toHaveValue('I am vegetarian and trying to improve my iron intake.');
});

test('a health context voice note is transcribed and parsed @real', async ({ page, request }) => {
  await signInAs(page, request, seedAccount('health-voice'), '/profile');
  await page.getByRole('button', { name: 'Start Voice Note' }).click();
  await page.waitForTimeout(isRealMode ? 15_500 : 1000);
  await page.getByRole('button', { name: 'Stop Recording' }).click();
  await page.getByRole('button', { name: 'Upload Voice Note' }).click();

  await expect(page.getByText('Summary', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Health context')).not.toHaveValue('');
});

test('daily and monthly statistics match what the API computes', async ({ page, request }) => {
  const account = seedAccount('stats');
  const token = await apiLogin(request, account);
  const headers = { Authorization: `Token ${token}` };
  const monthly = await (await request.get(`${API_URL}/food/meals/stats/monthly/`, { headers })).json();
  expect(monthly.meal_count).toBeGreaterThan(0);

  await signInAs(page, request, account, '/statistics');
  await page.getByRole('button', { name: 'Monthly', exact: true }).click();
  const mealsCard = page.locator('div', { has: page.getByText('Meals Logged', { exact: true }) }).last();
  await expect(mealsCard).toContainText(String(monthly.meal_count));

  // Yesterday is seeded unless it falls on a deliberately skipped day.
  await page.getByRole('button', { name: 'Daily', exact: true }).click();
  await page.getByRole('button', { name: 'Previous period' }).click();
  const dailyRequest = await page.waitForResponse((response) => response.url().includes('/food/meals/stats/daily/') && response.url().includes('date='));
  const daily = await dailyRequest.json();
  const caloriesCard = page.locator('div', { has: page.getByText('Total Calories', { exact: true }) }).last();
  await expect(caloriesCard).toContainText(`${Math.round(daily.total_calories)}kcal`);
});
