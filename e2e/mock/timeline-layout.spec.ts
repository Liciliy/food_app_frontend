/**
 * Day timeline layout (UI-02) and keyboard access (UI-05).
 * Below the lg breakpoint (phone project) the timeline is a plain list;
 * from lg up (desktop project) it is an hour ruler. In both, meals that are
 * minutes apart must be fully readable and clickable.
 * The clock is pinned to Wednesday 12:00 Kyiv time.
 */
import type { Locator, Page } from '@playwright/test';
import { expect, pinTime, PINNED_WEDNESDAY, test } from '../support/fixtures';
import type { MockApi } from '../support/mock-api';

const TIMELINE_TITLE = "Today's Timeline";
const PHONE_WIDTH = 360;

function at(hhmm: string): Date {
  return new Date(`2026-10-14T${hhmm}:00+03:00`);
}

function seedThreeMeals(api: MockApi): void {
  api.addMeal({ description: 'Early oatmeal', consumedAt: at('08:30'), mealType: 'breakfast', calories: 400 });
  api.addMeal({ description: 'Lunch soup', consumedAt: at('12:05'), mealType: 'lunch', calories: 550 });
  api.addMeal({ description: 'Quick snack apple', consumedAt: at('12:10'), mealType: 'snack', calories: 95 });
}

async function hasHorizontalScroll(page: Page): Promise<boolean> {
  return page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
}

function toggleOf(entry: Locator): Locator {
  return entry.getByRole('button').first();
}

test.describe('UI-02: timeline layout', () => {
  test.beforeEach(async ({ page, api }) => {
    await pinTime(page, api, PINNED_WEDNESDAY);
  });

  test('meals five minutes apart do not overlap and can each be opened', async ({ page, api, signIn }) => {
    seedThreeMeals(api);
    await signIn(page);

    const meals = page.getByTestId('timeline-meal');
    await expect(meals).toHaveCount(3);
    const first = await meals.nth(1).boundingBox();
    const second = await meals.nth(2).boundingBox();
    if (first === null || second === null) throw new Error('meals are not rendered');
    expect(first.y + first.height).toBeLessThanOrEqual(second.y + 0.5);
    // Both are fully readable: calories and macro labels are not cut off.
    await expect(meals.nth(1)).toContainText('550');
    await expect(meals.nth(2)).toContainText('95');
    await expect(meals.nth(1)).toContainText('Protein');
    await expect(meals.nth(1)).toContainText('Carbs');
    await expect(meals.nth(1)).toContainText('Fat');

    await toggleOf(meals.nth(1)).click();
    await expect(toggleOf(meals.nth(1))).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByTestId('timeline-meal').getByText('Lunch soup')).toBeVisible();

    await toggleOf(meals.nth(2)).click();
    await expect(toggleOf(meals.nth(2))).toHaveAttribute('aria-expanded', 'true');
    await expect(toggleOf(meals.nth(1))).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByTestId('timeline-meal').getByText('Quick snack apple')).toBeVisible();
    await expect(page.getByTestId('timeline-meal').getByText('Lunch soup')).toHaveCount(0);
  });

  test('the expanded card stays inside the list and the page does not scroll sideways at 360 px', async ({ page, api, signIn }) => {
    seedThreeMeals(api);
    await page.setViewportSize({ width: PHONE_WIDTH, height: 800 });
    await signIn(page);

    const meals = page.getByTestId('timeline-meal');
    await toggleOf(meals.nth(2)).click();
    await expect(page.getByTestId('timeline-meal').getByText('Quick snack apple')).toBeVisible();

    const entry = await meals.nth(2).boundingBox();
    const list = await page.getByRole('list', { name: TIMELINE_TITLE }).boundingBox();
    if (entry === null || list === null) throw new Error('timeline is not rendered');
    expect(entry.x).toBeGreaterThanOrEqual(list.x - 0.5);
    expect(entry.x + entry.width).toBeLessThanOrEqual(list.x + list.width + 0.5);
    expect(entry.x + entry.width).toBeLessThanOrEqual(PHONE_WIDTH);
    expect(await hasHorizontalScroll(page)).toBe(false);
  });

  test('the expanded card stays inside the ruler column on a wide screen', async ({ page, api, signIn }) => {
    test.skip(test.info().project.name === 'mobile', 'wide layout only');
    seedThreeMeals(api);
    await signIn(page);

    const meals = page.getByTestId('timeline-meal');
    await toggleOf(meals.nth(1)).click();
    const entry = await meals.nth(1).boundingBox();
    const ruler = await page.getByRole('list', { name: TIMELINE_TITLE }).boundingBox();
    if (entry === null || ruler === null) throw new Error('timeline is not rendered');
    expect(entry.x + entry.width).toBeLessThanOrEqual(ruler.x + ruler.width + 0.5);
    expect(await hasHorizontalScroll(page)).toBe(false);
  });

  test('the hour ruler and now line show from lg up, a plain list below', async ({ page, api, signIn }) => {
    seedThreeMeals(api);
    await signIn(page);
    await expect(page.getByTestId('timeline-meal')).toHaveCount(3);
    const isWide = test.info().project.name !== 'mobile';
    await expect(page.getByTestId('timeline-now')).toHaveCount(isWide ? 1 : 0);
    await expect(page.getByText('8 AM', { exact: true })).toHaveCount(isWide ? 1 : 0);
  });

  test('an empty day takes little space', async ({ page, signIn }) => {
    await signIn(page);
    await expect(page.getByText('No meals logged today')).toBeVisible();
    const card = await page.getByRole('heading', { name: TIMELINE_TITLE }).locator('xpath=../..').boundingBox();
    if (card === null) throw new Error('timeline is not rendered');
    expect(card.height).toBeLessThan(250);
  });

  test('the now line moves to the next hour as time passes', async ({ page, api, signIn }) => {
    test.skip(test.info().project.name === 'mobile', 'the now line is part of the wide layout');
    seedThreeMeals(api);
    await signIn(page);
    const row = page.getByTestId('timeline-now').locator('xpath=..');
    await expect(row).toContainText('12 PM');
    await page.clock.runFor(61 * 60 * 1000);
    await expect(page.getByTestId('timeline-now').locator('xpath=..')).toContainText('1 PM');
  });
});

test.describe('UI-05: timeline keyboard access', () => {
  test.beforeEach(async ({ page, api }) => {
    await pinTime(page, api, PINNED_WEDNESDAY);
    seedThreeMeals(api);
  });

  test('Tab reaches a timeline meal and Enter opens it; its close button has a name', async ({ page, signIn }) => {
    await signIn(page);
    await expect(page.getByTestId('timeline-meal')).toHaveCount(3);

    let reached = false;
    for (let presses = 0; presses < 80 && !reached; presses += 1) {
      await page.keyboard.press('Tab');
      reached = await page.evaluate(
        () => document.activeElement?.closest('[data-testid="timeline-meal"]') !== null && document.activeElement?.hasAttribute('aria-expanded') === true,
      );
    }
    expect(reached).toBe(true);

    const focused = page.locator('[data-testid="timeline-meal"] :focus');
    await expect(focused).toHaveAttribute('aria-expanded', 'false');
    await page.keyboard.press('Enter');
    await expect(focused).toHaveAttribute('aria-expanded', 'true');

    const entry = page.getByTestId('timeline-meal').filter({ has: page.locator(':focus') });
    const close = entry.getByRole('button', { name: 'Close meal details' });
    await expect(close).toBeVisible();
    await page.keyboard.press('Enter'); // toggles it closed again
    await expect(focused).toHaveAttribute('aria-expanded', 'false');
  });

  test('close and delete buttons are at least 44 px on phones', async ({ page, signIn }) => {
    test.skip(test.info().project.name !== 'mobile', 'phone tap targets');
    await signIn(page);
    const entry = page.getByTestId('timeline-meal').nth(2);
    const toggle = await toggleOf(entry).boundingBox();
    if (toggle === null) throw new Error('meal is not rendered');
    expect(toggle.height).toBeGreaterThanOrEqual(44);
    await toggleOf(entry).click();
    for (const name of ['Close meal details', 'Delete meal']) {
      const box = await entry.getByRole('button', { name }).boundingBox();
      if (box === null) throw new Error(`${name} is not rendered`);
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
  });
});
