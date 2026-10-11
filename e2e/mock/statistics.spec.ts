import { expect, PINNED_WEDNESDAY, pinTime, test } from '../support/fixtures';
import { addDays, isoWeek, localDate } from '../support/mock-data';

test.describe('statistics', () => {
  test.beforeEach(async ({ page, api }) => {
    await pinTime(page, api, PINNED_WEDNESDAY);
  });

  test('opens on the weekly view with weekly charts', async ({ page, api, signIn }) => {
    await signIn(page, '/statistics');
    await expect(page.getByRole('heading', { name: 'Statistics & Insights' })).toBeVisible();
    await expect(page.getByText('Total Calories').first()).toBeVisible();
    for (const heading of ['Weekly Calorie Trend', 'Meals per Day', 'Weekday Comparison']) {
      await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    }
    await expect(page.getByRole('heading', { name: 'Insights & Recommendations' })).toBeVisible();
    const weekKey = isoWeek(localDate(api.now())).key;
    expect(api.requests.some((request) => request.path === '/food/meals/stats/weekly/' && request.query.get('week') === weekKey)).toBe(true);
  });

  test('daily view shows nutrition and the meal history list', async ({ page, api, signIn }) => {
    api.addMealHoursAgo(0.05, { description: 'History pancakes' });
    await signIn(page, '/statistics');
    await page.getByRole('button', { name: 'Daily', exact: true }).click();

    await expect(page.getByRole('heading', { name: 'Macro Distribution' }).or(page.getByRole('heading', { name: "Today's Macros" })).first()).toBeVisible();
    await expect(page.getByRole('heading', { name: /Meals on/ })).toBeVisible();
    await expect(page.getByText('History pancakes')).toBeHidden();
    await page.getByRole('button', { name: /Breakfast/ }).click();
    await expect(page.getByText('History pancakes')).toBeVisible();
  });

  test('monthly view shows goal progress and meal type breakdown', async ({ page, api, signIn }) => {
    await signIn(page, '/statistics');
    await page.getByRole('button', { name: 'Monthly', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Monthly Progress' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Meal Type Breakdown' })).toBeVisible();
    const month = localDate(api.now()).slice(0, 7);
    expect(api.requests.some((request) => request.path === '/food/meals/stats/monthly/' && request.query.get('month') === month)).toBe(true);
  });

  test('previous/next/today navigate between weeks', async ({ page, api, signIn }) => {
    await signIn(page, '/statistics');
    const today = localDate(api.now());
    const thisWeek = isoWeek(today).key;
    const lastWeek = isoWeek(addDays(today, -7)).key;
    const weeklyRequests = (): string[] =>
      api.requests.filter((request) => request.path === '/food/meals/stats/weekly/').map((request) => request.query.get('week') ?? '');

    await page.getByRole('button', { name: 'Previous period' }).click();
    await expect.poll(weeklyRequests).toContain(lastWeek);

    await page.getByRole('button', { name: 'Next period' }).click();
    await page.getByRole('button', { name: 'Previous period' }).click();
    await page.getByRole('button', { name: 'Today', exact: true }).click();
    await expect.poll(() => weeklyRequests().at(-1)).toBe(thisWeek);
  });

  test('back button returns to the dashboard', async ({ page, signIn }) => {
    await signIn(page);
    await page.getByRole('link', { name: 'Statistics' }).click();
    await page.getByRole('button', { name: 'Back to Dashboard' }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
  });
});

test.describe('statistics week numbering', () => {
  async function expectWeekRequested(page: import('@playwright/test').Page, api: import('../support/mock-api').MockApi, signIn: (page: import('@playwright/test').Page, path?: string) => Promise<void>, instant: Date) {
    await pinTime(page, api, instant);
    await signIn(page, '/statistics');
    const expected = isoWeek(localDate(instant)).key;
    await expect.poll(
      () => api.requests.filter((request) => request.path === '/food/meals/stats/weekly/').map((request) => request.query.get('week')),
      { timeout: 3000 },
    ).toContain(expected);
  }

  test('on a Sunday the current ISO week is shown', async ({ page, api, signIn }) => {
    await expectWeekRequested(page, api, signIn, new Date('2026-10-11T12:00:00+03:00'));
  });

  test('in 2027 the current ISO week is shown on a Monday', async ({ page, api, signIn }) => {
    await expectWeekRequested(page, api, signIn, new Date('2027-01-04T12:00:00+02:00'));
  });
});

test('just after midnight the daily view asks for the local date', async ({ page, api, signIn }) => {
  // 00:30 in Kyiv is still the previous day in UTC.
  const instant = new Date('2026-10-14T00:30:00+03:00');
  await pinTime(page, api, instant);
  await signIn(page, '/statistics');
  await page.getByRole('button', { name: 'Daily', exact: true }).click();
  await expect.poll(
    () => api.requests.filter((request) => request.path === '/food/meals/stats/daily/').map((request) => request.query.get('date')),
  ).toContain('2026-10-14');
  expect(api.requests.some((request) => request.query.get('date') === '2026-10-13')).toBe(false);
});
