/**
 * Layout, language, accessibility and chart fixes from the UI/UX audit:
 * UI-01, UI-06, UI-07, UI-08, UI-12, UI-13, UI-18 and FE-04, FE-07, FE-15.
 */
import type { Page } from '@playwright/test';
import { expect, loginSubmit, PINNED_WEDNESDAY, pinTime, test } from '../support/fixtures';
import { addDays, isoWeek, localDate, monthlyStats } from '../support/mock-data';

async function useUkrainian(page: Page, stored = 'uk'): Promise<void> {
  await page.addInitScript((value) => window.localStorage.setItem('i18nextLng', value), stored);
}

async function sidewaysOverflow(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

async function settle(page: Page): Promise<void> {
  await expect(page.locator('main')).toBeVisible();
  await page.waitForLoadState('networkidle');
}

test.describe('UI-01: no sideways scroll at any width', () => {
  for (const language of ['en', 'uk']) {
    for (const width of [360, 390, 820, 1440]) {
      test(`${language} at ${width}px`, async ({ page, api, signIn }) => {
        if (language === 'uk') await useUkrainian(page);
        const week = isoWeek(localDate(api.now()));
        api.addReport({
          reportType: 'weekly', periodKey: week.key, periodStart: week.start, periodEnd: week.end,
          isRead: false, summary: 'Weekly mock summary',
        });
        await page.setViewportSize({ width, height: 900 });
        await signIn(page);
        const measured: Record<string, number> = {};

        for (const path of ['/dashboard', '/profile']) {
          await page.goto(path);
          await settle(page);
          measured[path] = await sidewaysOverflow(page);
        }

        const daily = language === 'uk' ? 'Денний' : 'Daily';
        const weekly = language === 'uk' ? 'Тижневий' : 'Weekly';
        const monthly = language === 'uk' ? 'Місячний' : 'Monthly';
        const reports = language === 'uk' ? /^Звіти/ : /^Reports/;
        await page.goto('/statistics');
        await settle(page);
        for (const view of ['analytics', 'reports']) {
          if (view === 'reports') await page.getByRole('button', { name: reports }).click();
          for (const period of [daily, weekly, monthly]) {
            await page.getByRole('button', { name: period, exact: true }).click();
            await page.waitForLoadState('networkidle');
            measured[`/statistics ${view} ${period}`] = await sidewaysOverflow(page);
          }
        }
        test.info().annotations.push({ type: 'overflow', description: JSON.stringify(measured) });
        for (const [where, overflow] of Object.entries(measured)) {
          expect(overflow, `sideways overflow on ${where}`).toBeLessThanOrEqual(0);
        }
      });
    }
  }
});

test.describe('FE-07: month navigation', () => {
  test('stepping from the 31st never skips a month', async ({ page, api, signIn }) => {
    await pinTime(page, api, new Date('2026-01-31T12:00:00+02:00'));
    await signIn(page, '/statistics');
    await page.getByRole('button', { name: 'Monthly', exact: true }).click();
    await expect(page.getByText('January 2026', { exact: true })).toBeVisible();

    const next = page.getByRole('button', { name: 'Next period' });
    const previous = page.getByRole('button', { name: 'Previous period' });
    await next.click();
    await expect(page.getByText('February 2026', { exact: true })).toBeVisible();
    await next.click();
    await expect(page.getByText('March 2026', { exact: true })).toBeVisible();
    await previous.click();
    await expect(page.getByText('February 2026', { exact: true })).toBeVisible();
    await previous.click();
    await expect(page.getByText('January 2026', { exact: true })).toBeVisible();
  });
});

test.describe('statistics navigation', () => {
  test('"Back to Dashboard" is a link to /dashboard that works without history', async ({ page, signIn }) => {
    await signIn(page, '/statistics');
    const back = page.getByRole('link', { name: 'Back to Dashboard' });
    await expect(back).toHaveAttribute('href', '/dashboard');
    await back.click();
    await expect(page).toHaveURL(/\/dashboard$/);
  });
});

test.describe('FE-15: monthly goal progress and meal types', () => {
  test.beforeEach(async ({ page, api }) => {
    await pinTime(page, api, PINNED_WEDNESDAY); // 14 October 2026
  });

  async function openMonth(page: Page): Promise<void> {
    await page.getByRole('button', { name: 'Monthly', exact: true }).click();
    await expect(page.getByText('October 2026', { exact: true })).toBeVisible();
  }

  test('the current month is compared with the days elapsed so far', async ({ page, api, signIn }) => {
    // History: 10 days x 980 kcal = 9,800. Goal so far: 14 days x 2,000 = 28,000.
    api.addMeal({ description: 'Feast', consumedAt: new Date('2026-10-13T12:00:00+03:00'), calories: 18_200 });
    await signIn(page, '/statistics');
    await openMonth(page);
    await expect(page.getByText('100%', { exact: true })).toBeVisible();
    await expect(page.getByTestId('goal-band')).toHaveText('On track');
  });

  test('a low intake is labelled under target and a high one over target', async ({ page, api, signIn }) => {
    await signIn(page, '/statistics');
    await openMonth(page);
    await expect(page.getByTestId('goal-band')).toHaveText('Under target');

    api.addMeal({ description: 'Huge feast', consumedAt: new Date('2026-10-13T12:00:00+03:00'), calories: 40_000 });
    await page.getByRole('button', { name: 'Weekly', exact: true }).click();
    await page.getByRole('button', { name: 'Monthly', exact: true }).click();
    await expect(page.getByTestId('goal-band')).toHaveText('Over target');
  });

  test('a past month uses all of its days and a future month shows no progress', async ({ page, api, signIn }) => {
    // September has 30 days: 30 x 2,000 = 60,000 kcal expected.
    api.addMeal({ description: 'September', consumedAt: new Date('2026-09-10T12:00:00+03:00'), calories: 60_000 });
    await signIn(page, '/statistics');
    await openMonth(page);
    await page.getByRole('button', { name: 'Previous period' }).click();
    await expect(page.getByText('September 2026', { exact: true })).toBeVisible();
    await expect(page.getByTestId('goal-band')).toHaveText('On track');

    await page.getByRole('button', { name: 'Next period' }).click();
    await page.getByRole('button', { name: 'Next period' }).click();
    await expect(page.getByText('November 2026', { exact: true })).toBeVisible();
    await expect(page.getByTestId('goal-band')).toHaveText('This month has not started yet');
  });

  test('the month view shows the monthly meal type breakdown', async ({ page, api, signIn }) => {
    await signIn(page, '/statistics');
    await openMonth(page);
    const breakdown = page.locator('div', { has: page.getByRole('heading', { name: 'Meal Type Breakdown' }) }).last();
    await expect(breakdown).toBeVisible();
    // Both breakfast and lunch from the 10 seeded days.
    await expect(page.getByText('Breakfast').first()).toBeVisible();
    expect(api.requestsTo('GET', '/food/meals/stats/monthly/').length).toBeGreaterThan(0);
  });

  test('without meal_breakdown in the response the chart is not drawn', async ({ page, api, signIn }) => {
    await page.route('**/food/meals/stats/monthly/**', async (route) => {
      const stats = monthlyStats('2026-10', api.meals);
      delete stats.meal_breakdown;
      await route.fulfill({
        status: 200,
        headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json' },
        body: JSON.stringify(stats),
      });
    });
    await signIn(page, '/statistics');
    await openMonth(page);
    await expect(page.getByRole('heading', { name: 'Monthly Progress' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Meal Type Breakdown' })).toHaveCount(0);
  });
});

test.describe('UI-12: charts', () => {
  test.beforeEach(async ({ page, api }) => {
    await pinTime(page, api, PINNED_WEDNESDAY);
  });

  test('the weekly trend stops at today instead of dropping to 0 kcal', async ({ page, signIn }) => {
    await signIn(page, '/statistics');
    // Monday, Tuesday and Wednesday (today) have happened; Thursday to Sunday have not.
    await expect(page.locator('.recharts-line-dots circle')).toHaveCount(3);
  });

  test('today\'s nutrition draws the 100% line and extends the axis past the largest bar', async ({ page, api, signIn }) => {
    api.addMeal({ description: 'Protein shake', consumedAt: api.now(), protein: 100, calories: 500 });
    await signIn(page, '/statistics');
    await page.getByRole('button', { name: 'Daily', exact: true }).click();
    await expect(page.locator('.recharts-reference-line')).toHaveCount(1);
    await expect.poll(async () => {
      const ticks = await page.locator('.recharts-cartesian-axis-tick-value').allTextContents();
      return Math.max(...ticks.filter((tick) => tick.endsWith('%')).map((tick) => parseInt(tick, 10)));
    }).toBeGreaterThanOrEqual(200);
  });
});

test.describe('FE-04: local dates and the delete window', () => {
  test('the dashboard asks for the local date and ISO week, not the server default', async ({ page, api, signIn }) => {
    // 00:30 in Kyiv is still the previous day in UTC.
    await pinTime(page, api, new Date('2026-10-14T00:30:00+03:00'));
    await signIn(page);
    await expect(page.getByRole('button', { name: 'Sign Out' })).toBeVisible();
    await expect.poll(() => api.requestsTo('GET', '/food/meals/stats/daily/').length).toBeGreaterThan(0);
    for (const request of api.requestsTo('GET', '/food/meals/stats/daily/')) {
      expect(request.query.get('date')).toBe('2026-10-14');
    }
    for (const request of api.requestsTo('GET', '/food/meals/stats/weekly/')) {
      expect(request.query.get('week')).toBe(isoWeek('2026-10-14').key);
    }
  });

  test('the delete window counts from creation, not from when the meal was eaten', async ({ page, api, signIn }) => {
    await pinTime(page, api, PINNED_WEDNESDAY);
    const now = api.now().getTime();
    const hoursAgo = (hours: number): Date => new Date(now - hours * 3_600_000);
    // Logged now, eaten 8 hours ago: deletable.
    api.addMeal({ description: 'Late logged breakfast', consumedAt: hoursAgo(8), createdAt: new Date(now), mealType: 'breakfast' });
    // Eaten an hour ago but logged 4 hours ago: not deletable.
    api.addMeal({ description: 'Old entry', consumedAt: hoursAgo(1), createdAt: hoursAgo(4), mealType: 'snack' });
    await signIn(page);

    const meals = page.getByTestId('timeline-meal');
    await expect(meals).toHaveCount(2);
    await meals.nth(0).click();
    await expect(page.getByTitle('Delete meal')).toHaveCount(1);
    await meals.nth(1).click();
    await expect(page.getByTitle('Delete meal')).toHaveCount(0);
  });
});

test.describe('UI-07 and UI-06: language', () => {
  test('a stored uk-UA marks Ukrainian active, sets <html lang> and uses a defined colour', async ({ page, signIn }) => {
    await useUkrainian(page, 'uk-UA');
    await signIn(page);
    const ukrainian = page.getByRole('button', { name: 'Українська' });
    await expect(ukrainian).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'false');
    await expect(ukrainian).toHaveCSS('background-color', 'rgb(219, 234, 254)');
    await expect(page.locator('html')).toHaveAttribute('lang', 'uk');

    await page.getByRole('button', { name: 'English' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  });
});

test.describe('UI-06: form accessibility', () => {
  test('invalid inputs expose aria-invalid and a described error; fields have autocomplete', async ({ page }) => {
    await page.goto('/auth');
    const email = page.getByLabel('Email Address');
    await expect(email).toHaveAttribute('autocomplete', 'username');
    await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('autocomplete', 'current-password');
    await loginSubmit(page).click();
    await expect(email).toHaveAttribute('aria-invalid', 'true');
    const describedBy = await email.getAttribute('aria-describedby');
    expect(describedBy).not.toBeNull();
    await expect(page.locator(`[id="${describedBy}"]`)).toHaveText('Email is required');
    // The id is stable across renders.
    const id = await email.getAttribute('id');
    await email.fill('a@b.co');
    expect(await email.getAttribute('id')).toBe(id);
  });

  test('error banners are alerts; success messages are polite status regions', async ({ page, api, signIn }) => {
    await page.goto('/auth');
    await page.getByLabel('Email Address').fill(api.user.email);
    await page.getByLabel('Password', { exact: true }).fill('wrong-password');
    await loginSubmit(page).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Unable to log in' })).toBeVisible();

    await signIn(page, '/profile');
    await page.getByRole('button', { name: 'Save' }).click();
    const status = page.getByRole('status');
    await expect(status).toContainText('Profile updated');
    await expect(status).toHaveAttribute('aria-live', 'polite');
  });
});

test.describe('UI-13: localised values', () => {
  test('dates, counts and food names follow the language', async ({ page, api, signIn }) => {
    const week = isoWeek(localDate(api.now()));
    api.addReport({
      reportType: 'weekly', periodKey: week.key, periodStart: week.start, periodEnd: week.end,
      isRead: true, summary: 'Weekly mock summary',
    });
    const meal = api.addMeal({ description: 'Сніданок', consumedAt: api.now(), mealType: 'breakfast' });
    (meal.items[0] as { name: string }).name = 'Вівсянка';
    await useUkrainian(page);
    await signIn(page);

    // The raw ISO date is gone from the "Today's Meals" card.
    await expect(page.getByText(localDate(api.now()), { exact: true })).toHaveCount(0);
    await expect(page.getByText('1 страва', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('Вівсянка').first()).toBeVisible();

    await page.goto('/statistics');
    await page.getByRole('button', { name: /^Звіти/ }).click();
    await expect(page.getByText('1 збережений звіт', { exact: true })).toBeVisible();
    await expect(page.getByText(/^Тиждень \d+, /).first()).toBeVisible();
    await expect(page.getByText(week.key)).toHaveCount(0);
  });

  test('English: the placeholder period and meal card show readable values', async ({ page, api, signIn }) => {
    await pinTime(page, api, PINNED_WEDNESDAY);
    const meal = api.addMeal({ description: 'Breakfast', consumedAt: api.now(), mealType: 'breakfast' });
    (meal.items[0] as { name: string }).name = 'Вівсянка';
    await signIn(page, '/statistics');
    await page.getByRole('button', { name: /^Reports/ }).click();
    await expect(page.getByText(/^Period: Oct \d+, 2026 to Oct \d+, 2026$/)).toBeVisible();
    await page.goto('/dashboard');
    await expect(page.getByText('Oatmeal').first()).toBeVisible();
    await expect(page.getByText(addDays(localDate(api.now()), 0), { exact: true })).toHaveCount(0);
  });
});

test.describe('UI-18: reduced motion', () => {
  test('transitions are effectively disabled', async ({ page, signIn }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await signIn(page);
    const duration = await page.getByRole('button', { name: 'Sign Out' }).evaluate(
      (element) => parseFloat(getComputedStyle(element).transitionDuration),
    );
    expect(duration).toBeLessThan(0.01);
  });
});

test.describe('UI-08 and UI-09: phone controls', () => {
  test.beforeEach(({ page }, testInfo) => {
    void page;
    test.skip(testInfo.project.name !== 'mobile', 'phone project only');
  });

  async function expectTapTarget(page: Page, name: string, locator = page.getByRole('button', { name, exact: true }).first()): Promise<void> {
    const box = await locator.boundingBox();
    expect(box, `${name} is visible`).not.toBeNull();
    expect(box?.height ?? 0, `${name} height`).toBeGreaterThanOrEqual(43.5);
    expect(box?.width ?? 0, `${name} width`).toBeGreaterThanOrEqual(43.5);
  }

  test('statistics controls, language buttons and primary buttons are at least 44 px', async ({ page, signIn }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await signIn(page);
    await expectTapTarget(page, 'English');
    await expectTapTarget(page, 'Українська');
    await page.goto('/statistics');
    await expect(page.getByRole('button', { name: 'Next period' })).toBeVisible();
    for (const name of ['Analytics', 'Reports', 'Daily', 'Weekly', 'Monthly', 'Previous period', 'Next period', 'Today']) {
      await expectTapTarget(page, name, page.getByRole('button', { name: new RegExp(`^${name}`) }).first());
    }
    await page.goto('/profile');
    await expectTapTarget(page, 'Save');
  });

  test('sign-in controls are at least 44 px and the text areas use 16 px text', async ({ page, signIn }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/auth');
    await expectTapTarget(page, 'Show password');
    await expectTapTarget(page, 'Sign In', page.locator('form').getByRole('button', { name: 'Sign In' }));
    await page.getByRole('button', { name: 'Sign Up' }).first().click();
    await expectTapTarget(page, 'Sign Up', page.locator('form').getByRole('button', { name: 'Sign Up' }));

    await signIn(page, '/profile');
    const profileSize = await page.locator('#health-context').evaluate((element) => getComputedStyle(element).fontSize);
    expect(profileSize).toBe('16px');
    await page.goto('/dashboard');
    await page.getByRole('button', { name: 'Text', exact: true }).click();
    const mealSize = await page.locator('#meal-text-input').evaluate((element) => getComputedStyle(element).fontSize);
    expect(mealSize).toBe('16px');
  });
});
