/**
 * The periodic report job (manage.py generate_due_reports) is run with a
 * simulated clock against seeded history, then the generated reports are
 * checked in the UI. In real mode the report summaries come from OpenAI;
 * the monthly run fans out into many LLM calls, so in real mode it only
 * runs when E2E_REPORTS_INCLUDE_MONTHLY=true (same rule as the backend).
 */
import type { Page } from '@playwright/test';
import {
  expect,
  isRealMode,
  lastDayOfPreviousMonth,
  lastSunday,
  runReportScheduler,
  seedAccount,
  signInAs,
  test,
} from '../support/backend';

const includeMonthly = !isRealMode || process.env.E2E_REPORTS_INCLUDE_MONTHLY === 'true';

function generatedList(page: Page) {
  return page.locator('section', { has: page.getByRole('heading', { name: 'Generated Reports' }) });
}

function detailPanel(page: Page) {
  return page.locator('section', { has: page.getByRole('heading', { name: 'Generated Report Detail' }) });
}

async function openReportsTab(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^Reports/ }).click();
  await expect(page.getByRole('heading', { name: 'Generated Reports' })).toBeVisible();
}

test('the Sunday job creates daily and weekly reports that can be read @real', async ({ page, request }) => {
  const account = seedAccount('weekly-reports');
  const output = runReportScheduler(lastSunday());
  expect(output).toMatch(/Weekly generated: [1-9]/);

  await signInAs(page, request, account, '/statistics');
  await expect(page.getByRole('button', { name: /^Reports/ })).toContainText(/\d+/);
  await openReportsTab(page);

  const list = generatedList(page);
  await expect(list.getByText(/\d+ saved reports/)).toBeVisible();
  const weekly = list.getByRole('button', { name: /Nutrition report Week \d+/ }).first();
  await expect(weekly).toContainText('Unread');
  await weekly.click();

  const detail = detailPanel(page);
  await expect(detail.getByRole('heading', { name: 'Narrative Summary' })).toBeVisible();
  if (!isRealMode) {
    await expect(detail.getByText(/Fake nutrition summary for \d{4}-W\d{2}\./).first()).toBeVisible();
  }
  await expect(weekly).not.toContainText('Unread');

  await page.reload();
  await openReportsTab(page);
  await expect(generatedList(page).getByRole('button', { name: /Nutrition report Week \d+/ }).first()).not.toContainText('Unread');
});

test('the month-end job creates a monthly report @real', async ({ page, request }) => {
  test.skip(!includeMonthly, 'Real monthly reports are opt-in: set E2E_REPORTS_INCLUDE_MONTHLY=true');
  const account = seedAccount('monthly-report');
  const output = runReportScheduler(lastDayOfPreviousMonth());
  expect(output).toMatch(/Monthly generated: [1-9]/);

  await signInAs(page, request, account, '/statistics');
  await openReportsTab(page);
  const monthly = generatedList(page).getByRole('button', { name: /Nutrition report [A-Z][a-z]+ \d{4}/ }).first();
  await monthly.click();
  await expect(detailPanel(page).getByRole('heading', { name: 'Narrative Summary' })).toBeVisible();
  await expect(detailPanel(page).getByText('Some days were not logged for this period. The report may be less accurate.')).toBeVisible();
});

test('a run before the trigger times generates nothing, and reports stay per-user', async ({ page, request }) => {
  const account = seedAccount('not-due');
  // Noon on a Sunday is before the daily (22:00) and weekly (22:10) triggers.
  const output = runReportScheduler(lastSunday(), '12:00');
  expect(output).toContain('Daily generated: 0');
  expect(output).toContain('Weekly generated: 0');

  // Other test users already have reports; this new user must see none.
  await signInAs(page, request, account, '/statistics');
  await openReportsTab(page);
  await expect(page.getByText('No saved generated reports yet.')).toBeVisible();
});
