/**
 * MealCard macros at 360 px: the label and its value must not touch
 * ("Protein16.0g" bug).
 */
import { expect, test } from '../support/fixtures';

test('macro labels and values are separated at 360 px', async ({ page, api, signIn }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  api.addMealHoursAgo(1, { description: 'Macro check meal' });
  await signIn(page);

  const recent = page.locator('section', { has: page.getByRole('heading', { name: 'Recent Meals' }) });
  const card = recent.locator('div', { hasText: 'Macro check meal' }).filter({ has: page.getByText('Protein', { exact: true }) }).last();
  for (const label of ['Protein', 'Carbs', 'Fat']) {
    const labelBox = await card.getByText(label, { exact: true }).boundingBox();
    const valueBox = await card.getByText(new RegExp(`^\\d+(\\.\\d+)?\\s?g$`)).nth(['Protein', 'Carbs', 'Fat'].indexOf(label)).boundingBox();
    expect(labelBox, label).not.toBeNull();
    expect(valueBox, label).not.toBeNull();
    if (labelBox !== null && valueBox !== null) {
      // Stacked (value under the label) or side by side with a visible gap.
      const isStacked = valueBox.y >= labelBox.y + labelBox.height - 2;
      const gap = valueBox.x - (labelBox.x + labelBox.width);
      expect(isStacked || gap >= 4, `${label} label touches its value`).toBe(true);
    }
  }
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scrollWidth).toBeLessThanOrEqual(360);
});
