import { expect, test } from '../support/fixtures';

test.describe('dashboard', () => {
  test('stat cards show today, week, and month totals', async ({ page, api, signIn }) => {
    api.addMealHoursAgo(0.05, { description: 'Avocado toast', calories: 350 });
    await signIn(page);

    const todayCard = page.locator('div', { has: page.getByText("Today's Calories", { exact: true }) }).last();
    await expect(todayCard).toContainText('350');
    await expect(todayCard).toContainText('1 meal logged');
    await expect(page.getByText("Today's Meals", { exact: true })).toBeVisible();
    await expect(page.getByText('This Week', { exact: true })).toBeVisible();
    await expect(page.getByText('This Month', { exact: true })).toBeVisible();
  });

  test('charts and sections render', async ({ page, signIn }) => {
    await signIn(page);
    for (const heading of ["Today's Nutrition", "Today's Macro Distribution", 'Weekly Calorie Trend', "Today's Timeline", 'Recent Meals', 'Log Your Meal']) {
      await expect(page.getByRole('heading', { name: heading }).first()).toBeVisible();
    }
    await expect(page.locator('.recharts-wrapper').first()).toBeVisible();
  });

  test('recent meals list shows logged meals, newest first', async ({ page, api, signIn }) => {
    api.addMealHoursAgo(0.05, { description: 'Newest meal' });
    await signIn(page);
    const recent = page.locator('section', { has: page.getByRole('heading', { name: 'Recent Meals' }) });
    await expect(recent.getByText('Newest meal')).toBeVisible();
    await expect(recent.getByText('Oatmeal with berries').first()).toBeVisible();
  });

  test('empty states show when nothing is logged', async ({ page, api, signIn }) => {
    api.meals.length = 0;
    await signIn(page);
    await expect(page.getByText('No meals logged today')).toBeVisible();
    await expect(page.getByText('No meals recorded yet')).toBeVisible();
  });

  test('today\'s timeline lists today\'s meals', async ({ page, api, signIn }) => {
    api.addMealHoursAgo(0.05, { description: 'Timeline meal', mealType: 'lunch', calories: 610 });
    await signIn(page);
    const meal = page.getByTestId('timeline-meal');
    await expect(meal).toHaveCount(1);
    await expect(meal).toContainText('Lunch');
    await expect(meal).toContainText('610');
  });

  test('header links open statistics and profile', async ({ page, signIn }) => {
    await signIn(page);
    await page.getByRole('link', { name: 'Statistics' }).click();
    await expect(page).toHaveURL(/\/statistics$/);
    await expect(page.getByRole('heading', { name: 'Statistics & Insights' })).toBeVisible();

    await page.goto('/dashboard');
    await page.getByRole('link', { name: 'Profile' }).click();
    await expect(page).toHaveURL(/\/profile$/);
    await expect(page.getByRole('heading', { name: 'Profile & Health Context' })).toBeVisible();
  });
});
