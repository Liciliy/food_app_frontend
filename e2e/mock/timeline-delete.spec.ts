/**
 * Meals can be deleted from today's timeline for 3 hours after they were
 * eaten. The browser clock is pinned to 15:00 Kyiv time today so the
 * window is deterministic whatever time the suite runs.
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../support/fixtures';
import { localDate } from '../support/mock-data';

function kyivTimeToday(hhmm: string): Date {
  // Europe/Kyiv is UTC+2 in winter and UTC+3 in summer; resolve the offset.
  const today = localDate(new Date());
  for (const offset of ['+02:00', '+03:00']) {
    const candidate = new Date(`${today}T${hhmm}:00${offset}`);
    const shown = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Kyiv', hour: '2-digit', minute: '2-digit',
    }).format(candidate);
    if (shown === hhmm) return candidate;
  }
  throw new Error(`Could not resolve ${hhmm} in Europe/Kyiv`);
}

async function openTimelineMeal(page: Page, index = 0): Promise<void> {
  await page.getByTestId('timeline-meal').nth(index).click();
}

test.describe('delete a meal from the timeline', () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.install({ time: kyivTimeToday('15:00') });
  });

  test('cancel keeps the meal, confirm deletes it', async ({ page, api, signIn }) => {
    const meal = api.addMeal({ description: 'Recent lunch', consumedAt: kyivTimeToday('14:30'), mealType: 'lunch' });
    await signIn(page);
    await openTimelineMeal(page);

    await page.getByTitle('Delete meal').click();
    await expect(page.getByText('Delete this meal? This action cannot be undone.')).toBeVisible();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByText('Delete this meal?')).toBeHidden();
    expect(api.requestsTo('DELETE', `/food/meals/${meal.id}/delete/`)).toHaveLength(0);

    await page.getByTitle('Delete meal').click();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(page.getByTestId('timeline-meal')).toHaveCount(0);
    expect(api.requestsTo('DELETE', `/food/meals/${meal.id}/delete/`)).toHaveLength(1);
    await expect(page.getByText('No meals logged today')).toBeVisible();
  });

  test('meals older than 3 hours cannot be deleted', async ({ page, api, signIn }) => {
    api.addMeal({ description: 'Breakfast', consumedAt: kyivTimeToday('09:00'), mealType: 'breakfast' });
    await signIn(page);
    await openTimelineMeal(page);
    await expect(page.getByText('Breakfast').first()).toBeVisible();
    await expect(page.getByTitle('Delete meal')).toHaveCount(0);
  });

  test('a failed delete keeps the meal', async ({ page, api, signIn }) => {
    const meal = api.addMeal({ description: 'Snack', consumedAt: kyivTimeToday('14:45'), mealType: 'snack' });
    api.failNext('DELETE', `/food/meals/${meal.id}/delete/`, 500);
    await signIn(page);
    await openTimelineMeal(page);
    await page.getByTitle('Delete meal').click();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(page.getByTestId('timeline-meal')).toHaveCount(1);
  });
});
