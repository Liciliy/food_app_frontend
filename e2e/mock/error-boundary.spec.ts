/**
 * FE-16: a render error in one widget must not blank the page.
 * A weekly-stats answer whose day entry is null is something a broken
 * backend response could contain; WeeklyCalorieTrend reads `data.calories`
 * and throws on it.
 */
import { expect, test } from '../support/fixtures';

const MALFORMED_WEEK = {
  week_start: '2026-10-12',
  week_end: '2026-10-18',
  total_calories: '1000.00',
  average_daily_calories: '500.00',
  meal_count: 2,
  daily_breakdown: { '2026-10-12': null },
};

test.describe('error boundaries', () => {
  test('a chart that cannot render shows a message and leaves the rest of the dashboard working', async ({ page, signIn }) => {
    await page.route('**/api/food/meals/stats/weekly/**', (route) =>
      route.fulfill({
        status: 200,
        headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' },
        body: JSON.stringify(MALFORMED_WEEK),
      }),
    );
    await signIn(page);

    await expect(page.getByText('This section could not be displayed.')).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    // Everything else is still there and usable.
    await expect(page.getByRole('heading', { name: 'Log Your Meal' })).toBeVisible();
    await expect(page.getByRole('heading', { name: "Today's Timeline" })).toBeVisible();
    await expect(page.getByRole('heading', { name: "Today's Nutrition" })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start recording' })).toBeEnabled();
  });
});
