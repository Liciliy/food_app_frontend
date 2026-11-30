/**
 * Backend error codes and client-side failures on the meal inputs (voice
 * and text) and on the profile voice note: each shows a translated message
 * and keeps the user's input so it can be retried.
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../support/fixtures';
import type { MockApi } from '../support/mock-api';

const TEXT_PATH = '/food/voice-inputs/text/';
const UPLOAD_PATH = '/food/voice-inputs/upload/';
const VOICE_NOTE_PATH = '/auth/profile/health-context/voice/';

interface Failure {
  name: string;
  status: number;
  body: { detail: string; code?: string };
  message: RegExp;
  /** Whether the user's input must still be there. */
  keepsInput: boolean;
}

const FAILURES: Failure[] = [
  {
    name: 'transcription_unavailable',
    status: 502,
    body: { detail: 'Speech-to-text failed.', code: 'transcription_unavailable' },
    message: /couldn't turn your recording into text/,
    keepsInput: true,
  },
  {
    name: 'analysis_invalid',
    status: 502,
    body: { detail: 'Analysis failed.', code: 'analysis_invalid' },
    message: /couldn't analyse this, so no meal was saved/,
    keepsInput: true,
  },
  {
    name: 'ai_service_unavailable',
    status: 503,
    body: { detail: 'AI service temporarily unavailable.', code: 'ai_service_unavailable' },
    message: /AI service is temporarily unavailable/,
    keepsInput: true,
  },
  {
    name: 'throttling (429)',
    status: 429,
    body: { detail: 'Request was throttled. Expected available in 60 seconds.' },
    message: /Too many attempts\. Please try again later\./,
    keepsInput: true,
  },
];

async function recordShortClip(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Start recording' }).click();
  await expect(page.getByText('Recording... (click to stop or wait for silence)')).toBeVisible();
  await page.waitForTimeout(800);
  await page.getByRole('button', { name: 'Stop recording' }).click();
}

/** Make every XHR time out after 1.5 s, so a delayed answer looks like a timeout. */
async function shortenXhrTimeouts(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const descriptor = Object.getOwnPropertyDescriptor(XMLHttpRequest.prototype, 'timeout');
    if (descriptor?.set === undefined || descriptor.get === undefined) {
      return;
    }
    const { get, set } = descriptor;
    Object.defineProperty(XMLHttpRequest.prototype, 'timeout', {
      configurable: true,
      get() {
        return get.call(this);
      },
      set(value: number) {
        set.call(this, value > 0 ? Math.min(value, 1500) : value);
      },
    });
  });
}

function failVoice(api: MockApi, failure: Failure): void {
  api.failNext('POST', UPLOAD_PATH, failure.status, failure.body);
}

test.describe('text meal errors', () => {
  test.beforeEach(async ({ page, signIn }) => {
    await signIn(page);
    await page.getByRole('button', { name: 'Text' }).click();
  });

  for (const failure of FAILURES) {
    test(`${failure.name} shows its message and keeps the text`, async ({ page, api }) => {
      api.failNext('POST', TEXT_PATH, failure.status, failure.body);
      await page.getByLabel('Describe your meal').fill('Grilled chicken with rice');
      await page.getByRole('button', { name: 'Submit meal' }).click();

      await expect(page.getByRole('alert')).toContainText(failure.message);
      await expect(page.getByRole('alert')).not.toContainText(failure.body.detail);
      await expect(page.getByLabel('Describe your meal')).toHaveValue('Grilled chicken with rice');

      // Retrying with the same text works once the server recovers.
      await page.getByRole('button', { name: 'Submit meal' }).click();
      await expect(page.getByText('Meal logged! 420 calories recorded.')).toBeVisible();
    });
  }

  test('text_too_long names the limit and keeps the text', async ({ page, api }) => {
    api.failNext('POST', TEXT_PATH, 400, { detail: 'Text is too long.', code: 'text_too_long' });
    await page.getByLabel('Describe your meal').fill('A very long description');
    await page.getByRole('button', { name: 'Submit meal' }).click();
    await expect(page.getByRole('alert')).toContainText('That text is too long. Please keep it under 2000 characters.');
    await expect(page.getByLabel('Describe your meal')).toHaveValue('A very long description');
  });

  test('a lost connection says so and keeps the text', async ({ page, api }) => {
    api.abortNext('POST', TEXT_PATH);
    await page.getByLabel('Describe your meal').fill('Soup');
    await page.getByRole('button', { name: 'Submit meal' }).click();
    await expect(page.getByRole('alert')).toContainText("We can't reach the server");
    await expect(page.getByLabel('Describe your meal')).toHaveValue('Soup');
  });

  test('an error without a known code still shows the backend detail', async ({ page, api }) => {
    api.failNext('POST', TEXT_PATH, 400, { detail: 'Something specific from the server.' });
    await page.getByLabel('Describe your meal').fill('Soup');
    await page.getByRole('button', { name: 'Submit meal' }).click();
    await expect(page.getByRole('alert')).toContainText('Something specific from the server.');
  });

  test('messages follow the chosen language', async ({ page, api }) => {
    await page.getByTitle('Українська').click();
    await page.getByRole('button', { name: 'Текст' }).click();
    api.failNext('POST', TEXT_PATH, 503, { detail: 'x', code: 'ai_service_unavailable' });
    await page.getByLabel('Опишіть вашу страву').fill('Суп');
    await page.getByRole('button', { name: 'Надіслати страву' }).click();
    await expect(page.getByRole('alert')).toContainText('ШІ-сервіс тимчасово недоступний');
    await expect(page.getByLabel('Опишіть вашу страву')).toHaveValue('Суп');
  });
});

test.describe('timeouts', () => {
  test('a slow text answer shows the timeout message and keeps the text', async ({ page, api, signIn }) => {
    await shortenXhrTimeouts(page);
    await signIn(page);
    await page.getByRole('button', { name: 'Text' }).click();
    api.delayNext('POST', TEXT_PATH, 4000);
    await page.getByLabel('Describe your meal').fill('Slow soup');
    await page.getByRole('button', { name: 'Submit meal' }).click();
    await expect(page.getByRole('alert')).toContainText('The request took too long. Please try again.');
    await expect(page.getByLabel('Describe your meal')).toHaveValue('Slow soup');
  });
});

test.describe('voice meal errors', () => {
  const voiceFailures: Failure[] = [
    ...FAILURES,
    {
      name: 'audio_too_large',
      status: 413,
      body: { detail: 'Audio file is too large.', code: 'audio_too_large' },
      message: /That recording is too large \(the limit is 10 MB\)/,
      keepsInput: true,
    },
  ];

  for (const failure of voiceFailures) {
    test(`${failure.name} shows its message and keeps the recording for a retry`, async ({ page, api, signIn }) => {
      await signIn(page);
      failVoice(api, failure);
      await recordShortClip(page);

      await expect(page.getByRole('alert')).toContainText(failure.message);
      await expect(page.getByRole('alert')).not.toContainText(failure.body.detail);
      const retry = page.getByRole('button', { name: 'Retry Analysis' });
      await expect(retry).toBeVisible();
      await retry.click();
      await expect(page.getByText('Meal logged! 420 calories recorded.')).toBeVisible({ timeout: 15_000 });
      expect(api.requestsTo('POST', UPLOAD_PATH)).toHaveLength(2);
    });
  }

  test('a lost connection keeps the recording', async ({ page, api, signIn }) => {
    await signIn(page);
    api.abortNext('POST', UPLOAD_PATH);
    await recordShortClip(page);
    await expect(page.getByRole('alert')).toContainText("We can't reach the server");
    await expect(page.getByRole('button', { name: 'Retry Analysis' })).toBeVisible();
  });

  test('a slow upload shows the timeout message and keeps the recording', async ({ page, api, signIn }) => {
    await shortenXhrTimeouts(page);
    await signIn(page);
    api.delayNext('POST', UPLOAD_PATH, 4000);
    await recordShortClip(page);
    await expect(page.getByRole('alert')).toContainText('The request took too long. Please try again.');
    await expect(page.getByRole('button', { name: 'Retry Analysis' })).toBeVisible();
  });

  test('an error without a known code still shows the backend detail', async ({ page, api, signIn }) => {
    await signIn(page);
    api.failNext('POST', UPLOAD_PATH, 400, { detail: 'No speech detected.' });
    await recordShortClip(page);
    await expect(page.getByRole('alert')).toContainText('No speech detected.');
  });
});

test.describe('profile voice note errors', () => {
  test('a transcription outage keeps the recording for a retry', async ({ page, api, signIn }) => {
    await signIn(page, '/profile');
    api.failNext('POST', VOICE_NOTE_PATH, 502, { detail: 'Speech-to-text failed.', code: 'transcription_unavailable' });
    await page.getByRole('button', { name: 'Start Voice Note' }).click();
    await page.waitForTimeout(600);
    await page.getByRole('button', { name: 'Stop Recording' }).click();
    await page.getByRole('button', { name: 'Upload Voice Note' }).click();

    await expect(page.getByRole('alert')).toContainText(/couldn't turn your recording into text/);
    await page.getByRole('button', { name: 'Upload Voice Note' }).click();
    await expect(page.getByText('Mock voice health context.')).toBeVisible();
  });

  test('a service outage and a too-large recording are explained', async ({ page, api, signIn }) => {
    await signIn(page, '/profile');
    await page.getByRole('button', { name: 'Start Voice Note' }).click();
    await page.waitForTimeout(600);
    await page.getByRole('button', { name: 'Stop Recording' }).click();

    api.failNext('POST', VOICE_NOTE_PATH, 503, { detail: 'x', code: 'ai_service_unavailable' });
    await page.getByRole('button', { name: 'Upload Voice Note' }).click();
    await expect(page.getByRole('alert')).toContainText('AI service is temporarily unavailable');

    api.failNext('POST', VOICE_NOTE_PATH, 413, { detail: 'x', code: 'audio_too_large' });
    await page.getByRole('button', { name: 'Upload Voice Note' }).click();
    await expect(page.getByRole('alert')).toContainText('That recording is too large');
  });
});
