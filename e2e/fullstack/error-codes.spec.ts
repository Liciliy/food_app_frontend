/**
 * Backend error codes through the real API. Only errors the backend raises
 * before any LLM call, so they run in fake mode without cost.
 */
import { expect, seedAccount, signInAs, test } from '../support/backend';

test('a text over 2,000 characters shows the translated limit message and keeps the text', async ({ page, request }) => {
  await signInAs(page, request, seedAccount('text-too-long'));
  await page.getByRole('button', { name: 'Text' }).click();
  const longText = 'rice '.repeat(450);
  await page.getByLabel('Describe your meal').fill(longText);
  await page.getByRole('button', { name: 'Submit meal' }).click();

  await expect(page.getByRole('alert')).toContainText('That text is too long. Please keep it under 2000 characters.');
  await expect(page.getByLabel('Describe your meal')).toHaveValue(longText);
});
