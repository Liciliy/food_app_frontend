import type { Page } from '@playwright/test';
import { expect, PINNED_WEDNESDAY, pinTime, test } from '../support/fixtures';
import { isoWeek, localDate } from '../support/mock-data';

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

test.describe('layout', () => {
  test('the meal logger is visible without scrolling', async ({ page, signIn }) => {
    await signIn(page);
    await expect(page.getByRole('heading', { name: 'Log Your Meal' })).toBeInViewport();
    await expect(page.getByRole('button', { name: 'Text' })).toBeInViewport();
  });

  test('no page scrolls sideways', async ({ page, signIn }) => {
    await signIn(page);
    for (const path of ['/dashboard', '/statistics', '/profile']) {
      await page.goto(path);
      await expect(page.locator('main')).toBeVisible();
      await page.waitForLoadState('networkidle');
      await expectNoHorizontalScroll(page);
    }
  });

  test('the login language switcher does not cover the tabs', async ({ page }) => {
    await page.goto('/auth');
    const switcher = await page.getByRole('button', { name: 'Select language' }).boundingBox();
    const tabs = await page.getByRole('button', { name: 'Sign Up', exact: true }).boundingBox();
    expect(switcher).not.toBeNull();
    expect(tabs).not.toBeNull();
    const overlaps = switcher!.x < tabs!.x + tabs!.width && tabs!.x < switcher!.x + switcher!.width
      && switcher!.y < tabs!.y + tabs!.height && tabs!.y < switcher!.y + switcher!.height;
    expect(overlaps).toBe(false);
    await expectNoHorizontalScroll(page);
  });

  test('header actions keep accessible names and comfortable tap targets', async ({ page, signIn, isMobile }) => {
    // Phones get 40px touch targets; desktop keeps the compact mouse-sized buttons.
    const minSize = isMobile ? 36 : 28;
    await signIn(page);
    for (const name of ['English', 'Українська', 'Statistics', 'Profile', 'Sign Out']) {
      const box = await page.getByRole('button', { name, exact: true }).boundingBox();
      expect(box, name).not.toBeNull();
      expect(box!.height, name).toBeGreaterThanOrEqual(minSize);
      expect(box!.width, name).toBeGreaterThanOrEqual(minSize);
    }
  });

  test('the weekly daily average is a whole number', async ({ page, api, signIn }) => {
    await pinTime(page, api, PINNED_WEDNESDAY);
    api.meals.length = 0;
    api.addMealHoursAgo(0.05, { description: 'Only meal', calories: 1000 });
    await signIn(page);

    const average = page.locator('div', { has: page.getByText('Daily Avg', { exact: true }) }).last();
    await expect(average).toContainText('143');
    await expect(average).not.toContainText('.');
  });

  test('opening a generated report brings its detail into view', async ({ page, api, signIn, isMobile }) => {
    test.skip(!isMobile, 'Desktop shows the list and the detail side by side');
    await pinTime(page, api, PINNED_WEDNESDAY);
    const week = isoWeek(localDate(PINNED_WEDNESDAY));
    for (let index = 0; index < 8; index += 1) {
      api.addReport({
        reportType: 'weekly',
        periodKey: week.key,
        periodStart: week.start,
        periodEnd: week.end,
        isRead: true,
        summary: `Layout summary ${index}`,
        missingDates: [],
      });
    }
    await signIn(page, '/statistics');
    await page.getByRole('button', { name: /^Reports/ }).click();

    await page.getByRole('button', { name: /Layout summary 0/ }).click();
    const detail = page.locator('section', { has: page.getByRole('heading', { name: 'Generated Report Detail' }) });
    await expect(detail.getByRole('heading', { name: 'Flags' })).toBeInViewport();
  });
});
