/**
 * Voice recording uses Chromium's fake microphone fed by a generated WAV:
 * 1.5 s tone, then 4.5 s silence (see support/global-setup.ts).
 * These tests cover both recording modes and both auto-stop paths
 * (silence and max duration), which the useVoiceRecorder hook implements.
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../support/fixtures';
import type { MockApi } from '../support/mock-api';

const UPLOAD_PATH = '/food/voice-inputs/upload/';

async function holdRecordButton(page: Page, holdMs: number): Promise<void> {
  const button = page.getByRole('button', { name: 'Start recording' });
  await button.hover();
  await page.mouse.down();
  await expect(page.getByText('Recording... (release to stop)')).toBeVisible();
  await page.waitForTimeout(holdMs);
  await page.mouse.up();
}

async function expectMealUploaded(page: Page, api: MockApi): Promise<void> {
  await expect(page.getByText('Meal logged! 420 calories recorded.')).toBeVisible({ timeout: 15_000 });
  const [upload] = api.requestsTo('POST', UPLOAD_PATH);
  expect(String(upload.body)).toContain('name="audio"');
  expect(String(upload.body)).toMatch(/Europe\/Ki(y)?ev/);
}

test.describe('log a meal by voice', () => {
  test('press and hold records until release, then uploads', async ({ page, api, signIn }) => {
    await signIn(page);
    await holdRecordButton(page, 1500);
    await expectMealUploaded(page, api);
    const recent = page.locator('section', { has: page.getByRole('heading', { name: 'Recent Meals' }) });
    await expect(recent.getByText('I had a bowl of oatmeal with banana and peanut butter.')).toBeVisible();
  });

  test('tap starts recording and a second tap stops it', async ({ page, api, signIn }) => {
    await signIn(page);
    await page.getByRole('button', { name: 'Start recording' }).click();
    await expect(page.getByText('Recording... (click to stop or wait for silence)')).toBeVisible();
    await page.waitForTimeout(800);
    await page.getByRole('button', { name: 'Stop recording' }).click();
    await expectMealUploaded(page, api);
  });

  test('tap mode stops by itself after 3 seconds of silence', async ({ page, api, signIn }) => {
    await signIn(page);
    await page.getByRole('button', { name: 'Start recording' }).click();
    await expect(page.getByText('Recording... (click to stop or wait for silence)')).toBeVisible();
    // Tone (1.5 s) then silence; auto-stop fires ~3 s into the silence.
    await expectMealUploaded(page, api);
  });

  test('hold mode stops by itself at the 5 minute limit', async ({ page, api, signIn }) => {
    await page.clock.install();
    await signIn(page);
    const button = page.getByRole('button', { name: 'Start recording' });
    await button.hover();
    await page.mouse.down();
    await page.clock.runFor(400); // past the 300 ms press-and-hold threshold
    await expect(page.getByText('Recording... (release to stop)')).toBeVisible();

    // Jump past the limit; the 1 s duration timer then sees elapsed >= 300 s.
    await page.clock.fastForward('05:02');
    await page.clock.runFor(1500);
    await expect(page.getByText('Recording... (release to stop)')).toBeHidden();
    // The recording is uploaded while the button is still held. (Assert the
    // lasting result, not the success banner, which hides after 5 s.)
    await expect.poll(() => api.requestsTo('POST', UPLOAD_PATH).length, { timeout: 15_000 }).toBe(1);
    const recent = page.locator('section', { has: page.getByRole('heading', { name: 'Recent Meals' }) });
    await expect(recent.getByText('I had a bowl of oatmeal with banana and peanut butter.')).toBeVisible();
    expect(api.requestsTo('POST', UPLOAD_PATH)).toHaveLength(1);
  });

  // BUG (intermittent, ~2-3% under load): after the 5-minute auto-stop the
  // "Meal logged!" banner pushes the still-held button down, Chrome fires
  // pointerleave, and VoiceRecorder resets isPressHoldRef. If the pointer is
  // over the button again on release, handlePressEnd treats it as a tap and
  // starts a new toggle recording, which auto-uploads as a second meal.
  // Skipped (not test.fail) because it is timing-dependent; unskip to work on it.
  test.fixme('releasing after the 5 minute auto-stop does not start a new recording', async ({ page, api, signIn }) => {
    await page.clock.install();
    await signIn(page);
    await page.getByRole('button', { name: 'Start recording' }).hover();
    await page.mouse.down();
    await page.clock.runFor(400);
    await page.clock.fastForward('05:02');
    await page.clock.runFor(1500);
    await expect.poll(() => api.requestsTo('POST', UPLOAD_PATH).length, { timeout: 15_000 }).toBe(1);
    await page.mouse.up();
    await page.clock.runFor(10_000);
    await page.waitForTimeout(2000);
    expect(api.requestsTo('POST', UPLOAD_PATH)).toHaveLength(1);
  });

  test('a failed upload offers retry and a new recording', async ({ page, api, signIn }) => {
    api.failNext('POST', UPLOAD_PATH, 500, { detail: 'Transcription failed' });
    await signIn(page);
    await holdRecordButton(page, 1000);

    await expect(page.getByText('Transcription failed')).toBeVisible();
    await expect(page.getByRole('button', { name: 'New Recording' })).toBeVisible();
    await page.getByRole('button', { name: 'Retry Analysis' }).click();
    await expect(page.getByText('Meal logged! 420 calories recorded.')).toBeVisible();
    expect(api.requestsTo('POST', UPLOAD_PATH)).toHaveLength(2);
  });

  test('a failed upload can be discarded with New Recording', async ({ page, api, signIn }) => {
    api.failNext('POST', UPLOAD_PATH, 500, { detail: 'Transcription failed' });
    await signIn(page);
    await holdRecordButton(page, 1000);
    await page.getByRole('button', { name: 'New Recording' }).click();
    await expect(page.getByText('Transcription failed')).toBeHidden();
    await expect(page.getByRole('button', { name: 'Start recording' })).toBeEnabled();
  });

  test('voice meals can be undone too', async ({ page, api, signIn }) => {
    await signIn(page);
    await holdRecordButton(page, 1000);
    await page.getByRole('button', { name: /Undo meal \(\d+s\)/ }).click();
    await expect(page.getByRole('button', { name: /Undo meal/ })).toBeHidden();
    expect(api.requests.some((request) => /\/food\/meals\/\d+\/revert\/$/.test(request.path))).toBe(true);
  });

  test('a denied microphone shows a helpful error', async ({ page, signIn }) => {
    await page.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = () =>
        Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
    });
    await signIn(page);
    await page.getByRole('button', { name: 'Start recording' }).click();
    await expect(page.getByText('Microphone access denied. Please allow microphone access and try again.')).toBeVisible();
  });
});
