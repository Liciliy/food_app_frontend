import { expect, PINNED_WEDNESDAY, pinTime, test } from '../support/fixtures';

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

    await page.getByRole('button', { name: 'Зареєструватися', exact: true }).first().click();
    await expect(page.getByText('Вимоги до пароля:')).toBeVisible();
    await expect(page.getByText('Щонайменше 8 символів')).toBeVisible();
  });

  test('charts, timeline, and dates follow the Ukrainian language', async ({ page, api, signIn }) => {
    await pinTime(page, api, PINNED_WEDNESDAY);
    await page.addInitScript(() => window.localStorage.setItem('i18nextLng', 'uk'));
    await signIn(page);

    await expect(page.getByText('Цільова лінія — 100%')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Почати запис' })).toBeVisible();
    await expect(page.getByText(/^\d{1,2}:00$/).first()).toBeVisible();
    await expect(page.getByText(/^\d{1,2} (AM|PM)$/)).toHaveCount(0);
    await expect(page.getByText('пн', { exact: true }).first()).toBeVisible();

    await page.goto('/statistics');
    await expect(page.getByRole('button', { name: 'Попередній період' })).toBeVisible();
    await expect(page.getByText('Сер. у будні')).toBeVisible();
    await expect(page.getByText(/жовт|лист|груд|січ/).first()).toBeVisible();
    await expect(page.getByText(/Weekday Avg|meals$|\bMon\b/)).toHaveCount(0);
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
