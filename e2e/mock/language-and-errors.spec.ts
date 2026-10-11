import { expect, test } from '../support/fixtures';

test.describe('language', () => {
  test('switching to Ukrainian translates the UI and is remembered', async ({ page, signIn }) => {
    await signIn(page);
    await expect(page.getByRole('heading', { name: 'Log Your Meal' })).toBeVisible();

    await page.getByTitle('Українська').click();
    await expect(page.getByRole('heading', { name: 'Записати страву' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Вийти' })).toBeVisible();

    await page.reload();
    await expect(page.getByRole('heading', { name: 'Записати страву' })).toBeVisible();

    await page.getByTitle('English').click();
    await expect(page.getByRole('heading', { name: 'Log Your Meal' })).toBeVisible();
  });

  test('the login page can be shown in Ukrainian', async ({ page, api }) => {
    void api;
    await page.addInitScript(() => window.localStorage.setItem('i18nextLng', 'uk'));
    await page.goto('/auth');
    await expect(page.getByRole('heading', { name: 'З поверненням' })).toBeVisible();
  });
});

test.describe('server errors', () => {
  test('the dashboard still renders when stats fail to load', async ({ page, api, signIn }) => {
    api.failNext('GET', '/food/meals/dashboard/', 500);
    api.failNext('GET', '/food/meals/stats/daily/', 500);
    await signIn(page);
    await expect(page.getByRole('heading', { name: 'Log Your Meal' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start recording' })).toBeEnabled();
  });

  test('the statistics page still renders when stats fail to load', async ({ page, api, signIn }) => {
    api.failNext('GET', '/food/meals/stats/weekly/', 500);
    await signIn(page, '/statistics');
    await expect(page.getByRole('heading', { name: 'Statistics & Insights' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Previous period' })).toBeVisible();
  });
});
