import type { Page } from '@playwright/test';
import { expect, PINNED_WEDNESDAY, pinTime, test } from '../support/fixtures';
import { addDays, isoWeek, localDate } from '../support/mock-data';
import type { MockApi } from '../support/mock-api';

function currentWeek() {
  return isoWeek(localDate(PINNED_WEDNESDAY));
}

function addWeeklyReport(api: MockApi, isRead: boolean, summary = 'Weekly mock summary', missingDates: string[] = []) {
  const week = currentWeek();
  return api.addReport({
    reportType: 'weekly',
    periodKey: week.key,
    periodStart: week.start,
    periodEnd: week.end,
    isRead,
    summary,
    missingDates,
  });
}

async function openReports(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^Reports/ }).click();
  await expect(page.getByRole('heading', { name: 'Current Nutrition Report' })).toBeVisible();
}

test.describe('nutrition reports', () => {
  test.beforeEach(async ({ page, api }) => {
    await pinTime(page, api, PINNED_WEDNESDAY);
  });

  test('a generated report shows metrics, flags, narrative, and context', async ({ page, api, signIn }) => {
    addWeeklyReport(api, true);
    await signIn(page, '/statistics');
    await openReports(page);

    const current = page.locator('section', { has: page.getByRole('heading', { name: 'Current Nutrition Report' }) });
    await expect(current.getByText('Average intake appears low for Vitamin D.')).toBeVisible();
    await expect(current.getByText('Weekly mock summary')).toBeVisible();
    await expect(current.getByText('Mock risk: low vitamin D')).toBeVisible();
    await expect(current.getByText('Mock recommendation: eat oily fish')).toBeVisible();
    await expect(current.getByText('Mock follow-up: check vitamin D levels')).toBeVisible();
    await expect(current.getByRole('heading', { name: 'Nutrient Totals' })).toBeVisible();
    await expect(current.getByRole('heading', { name: 'Health Context Used' })).toBeVisible();
    await expect(current.getByText('Vegetarian, improving iron.')).toBeVisible();
  });

  test('a period with meals but no report shows the waiting placeholder', async ({ page, api, signIn }) => {
    api.addMealHoursAgo(0.05);
    await signIn(page, '/statistics');
    await openReports(page);
    await expect(page.getByText('Report not generated yet')).toBeVisible();
  });

  test('a period without meals explains why there is no report', async ({ page, api, signIn }) => {
    api.meals.length = 0;
    await signIn(page, '/statistics');
    await openReports(page);
    await expect(page.getByText('No logged meals for this period')).toBeVisible();
  });

  test('incomplete logging is called out', async ({ page, api, signIn }) => {
    const week = currentWeek();
    addWeeklyReport(api, true, 'Partial week', [week.start, addDays(week.start, 1)]);
    await signIn(page, '/statistics');
    await openReports(page);
    await expect(page.getByText('Some days were not logged for this period. The report may be less accurate.')).toBeVisible();
  });

  test('unread reports are badged, open in detail, and get marked read', async ({ page, api, signIn }) => {
    const unread = addWeeklyReport(api, false, 'Fresh unread summary');
    await signIn(page, '/statistics');

    const reportsTab = page.getByRole('button', { name: /^Reports/ });
    await expect(reportsTab).toContainText('1');
    await openReports(page);

    const list = page.locator('section', { has: page.getByRole('heading', { name: 'Generated Reports' }) });
    await expect(list.getByText('1 saved report', { exact: true })).toBeVisible();
    const entry = list.getByRole('button', { name: /Fresh unread summary/ });
    await expect(entry).toContainText('Unread');
    await expect(entry).toContainText(/Week \d+, \w+ \d+ - \w+ \d+/);
    await entry.click();

    const detail = page.locator('section', { has: page.getByRole('heading', { name: 'Generated Report Detail' }) });
    await expect(detail.getByText('Fresh unread summary').first()).toBeVisible();
    await expect(entry).not.toContainText('Unread');
    await expect(reportsTab).not.toContainText('1');
    expect(api.requestsTo('POST', `/food/meals/reports/generated/${unread.id}/mark-read/`)).toHaveLength(1);
  });

  test('opening an already-read report does not mark it again', async ({ page, api, signIn }) => {
    const read = addWeeklyReport(api, true, 'Old read summary');
    await signIn(page, '/statistics');
    await openReports(page);
    await page.getByRole('button', { name: /Old read summary/ }).click();
    await expect(page.locator('section', { has: page.getByRole('heading', { name: 'Generated Report Detail' }) }).getByText('Old read summary').first()).toBeVisible();
    expect(api.requestsTo('POST', `/food/meals/reports/generated/${read.id}/mark-read/`)).toHaveLength(0);
  });

  test('empty states show when no reports exist', async ({ page, api, signIn }) => {
    void api;
    await signIn(page, '/statistics');
    await openReports(page);
    await expect(page.getByText('No saved generated reports yet.')).toBeVisible();
    await expect(page.getByText('Open a saved report from the list to see its full content.')).toBeVisible();
  });

  test('a failed report load shows an error', async ({ page, api, signIn }) => {
    api.failNext('GET', '/food/meals/reports/weekly/', 500, {});
    await signIn(page, '/statistics');
    await openReports(page);
    await expect(page.getByText(/Failed to load the current report|unexpected error/)).toBeVisible();
  });
});
