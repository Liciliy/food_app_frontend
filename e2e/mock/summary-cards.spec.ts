/**
 * Statistics summary cards must not clip long values at 360 px,
 * in English and Ukrainian.
 */
import { expect, test } from '../support/fixtures';

for (const language of ['en', 'uk']) {
  test(`summary values are not clipped at 360 px (${language})`, async ({ page, api, signIn }) => {
    api.addMeal({ description: 'Huge feast', consumedAt: api.now(), mealType: 'dinner', calories: 10220 });
    await page.addInitScript((lng: string) => window.localStorage.setItem('i18nextLng', lng), language);
    await page.setViewportSize({ width: 360, height: 800 });
    await signIn(page, '/statistics');
    const values = page.locator('p.text-xl.font-bold');
    await expect(values.first()).toBeVisible();

    const clipped = await values.evaluateAll((elements) =>
      elements.filter((element) => {
        const card = element.closest('.rounded-xl');
        const cardRight = card === null ? 0 : card.getBoundingClientRect().right;
        const spans = Array.from(element.querySelectorAll('span'));
        return spans.some((span) => span.getBoundingClientRect().right > cardRight);
      }).length,
    );
    expect(clipped).toBe(0);
  });
}
