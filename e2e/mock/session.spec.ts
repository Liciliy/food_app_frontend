/**
 * Session handling and store behaviour (audit items FE-01, FE-02, FE-03,
 * FE-09, FE-10, FE-11 and UI-04).
 */
import type { Page } from '@playwright/test';
import { expect, fillLogin, loginSubmit, test, TOKEN_STORAGE_KEY } from '../support/fixtures';
import { SEED_PASSWORD } from '../support/env';
import { addDays, buildUser, isoWeek, localDate } from '../support/mock-data';

const LOGIN_HEADING = 'Welcome Back';

function shortDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function recorderCard(page: Page) {
  return page.getByRole('heading', { name: /Log Your Meal/ }).locator('xpath=..');
}

test.describe('FE-01: a 401 in the middle of a session', () => {
  test('logs out once instead of looping between /auth and /dashboard', async ({ page, api, signIn }) => {
    await signIn(page);
    await expect(page.getByRole('button', { name: 'Sign Out' })).toBeVisible();

    let navigations = 0;
    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame()) navigations += 1;
    });
    api.expireToken();
    await page.getByRole('link', { name: 'Statistics' }).click();

    await expect(page.getByRole('heading', { name: LOGIN_HEADING })).toBeVisible();
    await expect(page).toHaveURL(/\/auth$/);
    await page.waitForTimeout(1500);
    expect(navigations).toBeLessThanOrEqual(3);
    await expect(page).toHaveURL(/\/auth$/);
    expect(await page.evaluate((key) => localStorage.getItem(key), TOKEN_STORAGE_KEY)).toBeNull();
  });

  test('logging out in one tab logs out the other tab', async ({ page, context, signIn }) => {
    await signIn(page);
    await expect(page.getByRole('button', { name: 'Sign Out' })).toBeVisible();
    const other = await context.newPage();
    await other.goto('/dashboard');
    await other.getByRole('button', { name: 'Sign Out' }).click();
    await expect(other.getByRole('heading', { name: LOGIN_HEADING })).toBeVisible();

    await expect(page.getByRole('heading', { name: LOGIN_HEADING })).toBeVisible();
    await expect(page).toHaveURL(/\/auth$/);
  });
});

test.describe('UI-04: redirect to /auth and back', () => {
  test('a signed-out visit redirects to /auth and login returns to the page', async ({ page, api }) => {
    await page.goto('/statistics');
    await expect(page).toHaveURL(/\/auth$/);
    await fillLogin(page, api.user.email, SEED_PASSWORD);
    await loginSubmit(page).click();
    await expect(page).toHaveURL(/\/statistics$/);
  });

  test('login without a remembered page opens the dashboard', async ({ page, api }) => {
    await page.goto('/auth');
    await fillLogin(page, api.user.email, SEED_PASSWORD);
    await loginSubmit(page).click();
    await expect(page).toHaveURL(/\/dashboard$/);
  });
});

test.describe('FE-02: loading state does not unmount pages', () => {
  test('the dashboard data is requested at most twice at start-up (StrictMode)', async ({ page, api, signIn }) => {
    await signIn(page);
    await expect(page.getByRole('button', { name: 'Sign Out' })).toBeVisible();
    await page.waitForTimeout(500);
    expect(api.requestsTo('GET', '/food/meals/dashboard/').length).toBeLessThanOrEqual(2);
  });

  test('a failed profile save keeps the page and the typed text', async ({ page, api, signIn }) => {
    api.failNext('PATCH', '/auth/profile/update/', 500, { detail: 'Could not save profile' });
    api.delayNext('PATCH', '/auth/profile/update/', 0);
    await signIn(page, '/profile');
    const field = page.getByLabel('Health context', { exact: false }).first();
    await field.fill('Typed text that must survive');
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Could not save profile')).toBeVisible();
    await expect(field).toHaveValue('Typed text that must survive');
    expect(errors).toEqual([]);
  });
});

test.describe('FE-03: no data of the previous user', () => {
  test('user B does not see user A meals while loading', async ({ page, api }) => {
    api.accounts.set('bob@example.com', { password: 'Bob-Pass-123', verified: true, user: buildUser({ id: 7, email: 'bob@example.com' }) });
    api.addMeal({ description: 'Alice secret porridge', consumedAt: api.now(), mealType: 'breakfast' });

    await page.goto('/auth');
    await fillLogin(page, api.user.email, SEED_PASSWORD);
    await loginSubmit(page).click();
    await expect(page.getByText('Alice secret porridge').first()).toBeVisible();
    await page.getByRole('button', { name: 'Sign Out' }).click();
    await expect(page.getByRole('heading', { name: LOGIN_HEADING })).toBeVisible();

    api.meals.length = 0;
    for (const path of ['/food/meals/', '/food/meals/stats/daily/', '/food/meals/stats/weekly/']) {
      api.delayNext('GET', path, 1500);
    }
    await fillLogin(page, 'bob@example.com', 'Bob-Pass-123');
    await loginSubmit(page).click();
    await expect(page.getByRole('button', { name: 'Sign Out' })).toBeVisible();
    await expect(page.getByText('Alice secret porridge')).toHaveCount(0);
    await page.waitForTimeout(1800);
    await expect(page.getByText('Alice secret porridge')).toHaveCount(0);
  });
});

test.describe('FE-09: errors and loading are separate', () => {
  test('a failed data fetch is not shown in the recorder card', async ({ page, api, signIn }) => {
    // Dev StrictMode requests twice; fail both.
    api.failNext('GET', '/food/meals/', 500, { detail: 'Meals are broken' });
    api.failNext('GET', '/food/meals/', 500, { detail: 'Meals are broken' });
    await signIn(page);
    await expect(page.getByText('Meals are broken')).toBeVisible();
    await expect(recorderCard(page).getByText('Meals are broken')).toHaveCount(0);
  });

  test('starting a fetch does not clear an upload error', async ({ page, api, signIn }) => {
    api.failNext('POST', '/food/voice-inputs/text/', 500, { detail: 'Analysis failed' });
    await signIn(page);
    await page.getByRole('button', { name: 'Text', exact: true }).click();
    await page.getByRole('textbox').first().fill('some lunch');
    await page.getByRole('button', { name: /Analyze|Log|Submit/ }).last().click();
    await expect(recorderCard(page).getByText('Analysis failed')).toBeVisible();

    await page.getByRole('link', { name: 'Statistics' }).click();
    await page.getByRole('link', { name: 'Back to Dashboard' }).click();
    await expect(page.getByRole('button', { name: 'Sign Out' })).toBeVisible();
    await expect(recorderCard(page).getByText('Analysis failed')).toBeVisible();
  });

  test('loading stays on until the slowest dashboard request finishes', async ({ page, api, signIn }) => {
    api.delayNext('GET', '/food/meals/dashboard/', 1500);
    await signIn(page);
    await page.waitForTimeout(700);
    await expect(page.getByText('Unable to load data')).toHaveCount(0);
  });

  test('a failed delete is shown next to the timeline', async ({ page, api, signIn }) => {
    const meal = api.addMeal({ description: 'Snack now', consumedAt: api.now(), mealType: 'snack' });
    api.failNext('DELETE', `/food/meals/${meal.id}/delete/`, 400, { detail: 'Delete window expired' });
    await signIn(page);
    await page.getByTestId('timeline-meal').first().click();
    await page.getByTitle('Delete meal').click();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(page.getByText('Delete window expired')).toBeVisible();
    await expect(recorderCard(page).getByText('Delete window expired')).toHaveCount(0);
  });
});

test.describe('FE-10: only the latest response is applied', () => {
  test('quick period changes end on the last requested week', async ({ page, api, signIn }) => {
    await signIn(page, '/statistics');
    const today = localDate(api.now());
    await expect(page.getByRole('button', { name: 'Previous period' })).toBeVisible();
    await page.waitForTimeout(500);
    api.delayNext('GET', '/food/meals/stats/weekly/', 1500);
    await page.getByRole('button', { name: 'Previous period' }).click();
    await page.getByRole('button', { name: 'Previous period' }).click();
    const target = isoWeek(addDays(today, -14));
    const end = new Date(`${target.end}T00:00:00`);
    const label = `${shortDate(target.start)} - ${shortDate(target.end)}, ${end.getFullYear()}`;
    await page.waitForTimeout(2200);
    await expect(page.getByText(label).first()).toBeVisible();
  });

  test('browsing another day on the statistics page does not change the dashboard today data', async ({ page, api, signIn }) => {
    api.addMeal({ description: 'Today only meal', consumedAt: api.now(), mealType: 'snack' });
    await signIn(page);
    await expect(page.getByTestId('timeline-meal')).toHaveCount(1);
    await page.getByRole('link', { name: 'Statistics' }).click();
    await page.getByRole('button', { name: 'Daily', exact: true }).click();
    await page.getByRole('button', { name: 'Previous period' }).click();
    await page.waitForTimeout(500);
    api.delayNext('GET', '/food/meals/stats/daily/', 1500);
    await page.getByRole('link', { name: 'Back to Dashboard' }).click();
    await expect(page.getByTestId('timeline-meal')).toHaveCount(1);
  });
});
