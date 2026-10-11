/**
 * Full-stack meal logging. Tagged @real tests also run in real mode, where
 * the backend calls OpenAI (Whisper + GPT) and the microphone plays a real
 * speech sample, so assertions there check shape, not exact values.
 */
import type { Page } from '@playwright/test';
import { expect, isRealMode, seedAccount, signInAs, test } from '../support/backend';

const MEAL_LOGGED = isRealMode ? /Meal logged! \d+ calories recorded\./ : 'Meal logged! 420 calories recorded.';

function recentMeals(page: Page) {
  return page.locator('section', { has: page.getByRole('heading', { name: 'Recent Meals' }) });
}

async function submitTextMeal(page: Page, text: string): Promise<void> {
  await page.getByRole('button', { name: 'Text' }).click();
  await page.getByLabel('Describe your meal').fill(text);
  await page.getByRole('button', { name: 'Submit meal' }).click();
  await expect(page.getByText(MEAL_LOGGED)).toBeVisible();
}

test('a text meal is analyzed, stored, and survives a reload @real', async ({ page, request }) => {
  await signInAs(page, request, seedAccount('text-meal'));
  const text = 'Two boiled eggs and a slice of whole wheat toast';
  await submitTextMeal(page, text);

  await expect(page.getByTestId('timeline-meal')).toHaveCount(1);
  await page.reload();
  await expect(page.getByTestId('timeline-meal')).toHaveCount(1);
  if (!isRealMode) {
    await expect(recentMeals(page).getByText(text)).toBeVisible();
  }
});

test('a voice meal is transcribed, analyzed, and stored @real', async ({ page, request }) => {
  await signInAs(page, request, seedAccount('voice-meal'));
  const button = page.getByRole('button', { name: 'Start recording' });
  await button.hover();
  await page.mouse.down();
  await expect(page.getByText('Recording... (release to stop)')).toBeVisible();
  // Real mode plays a 14.6 s speech sample; fake mode only needs a moment.
  await page.waitForTimeout(isRealMode ? 15_500 : 1500);
  await page.mouse.up();

  await expect(page.getByText(MEAL_LOGGED)).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('timeline-meal')).toHaveCount(1);
  if (!isRealMode) {
    await expect(recentMeals(page).getByText('I had a bowl of oatmeal with banana and peanut butter.')).toBeVisible();
  }
});

test('an undone meal is gone after a reload', async ({ page, request }) => {
  await signInAs(page, request, seedAccount('undo-meal'));
  await submitTextMeal(page, 'Accidental cookie');
  await page.getByRole('button', { name: /Undo meal \(\d+s\)/ }).click();
  await expect(page.getByTestId('timeline-meal')).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('timeline-meal')).toHaveCount(0);
  await expect(recentMeals(page).getByText('Accidental cookie')).toBeHidden();
});

test('a meal deleted from the timeline is gone after a reload', async ({ page, request }) => {
  await signInAs(page, request, seedAccount('delete-meal'));
  await submitTextMeal(page, 'Meal to delete');
  await expect(page.getByRole('button', { name: /Undo meal/ })).toBeHidden({ timeout: 8000 });

  await page.getByTestId('timeline-meal').first().click();
  await page.getByTitle('Delete meal').click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByTestId('timeline-meal')).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('timeline-meal')).toHaveCount(0);
});
