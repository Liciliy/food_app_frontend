/**
 * Voice recorder lifecycle and access: a release during the permission
 * prompt, leaving the page mid-recording, minimum length, keyboard use,
 * touch safeguards, and a failed undo.
 * Streams are captured by wrapping getUserMedia in an init script; the app
 * exposes nothing for the tests.
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../support/fixtures';

const UPLOAD_PATH = '/food/voice-inputs/upload/';
const TOGGLE_RECORDING_TEXT = 'Recording... (click to stop or wait for silence)';
const HOLD_RECORDING_TEXT = 'Recording... (release to stop)';

interface MicProbe {
  streams: MediaStream[];
  release: () => void;
}

type ProbeWindow = Window & { __micProbe?: MicProbe };

/** Capture every stream; optionally hold getUserMedia until `release()`. */
async function installMicProbe(page: Page, delayed: boolean): Promise<void> {
  await page.addInitScript((shouldDelay: boolean) => {
    const probe: MicProbe = { streams: [], release: () => undefined };
    const gate = new Promise<void>((resolve) => {
      probe.release = resolve;
    });
    const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      const stream = await original(constraints);
      probe.streams.push(stream);
      if (shouldDelay) {
        await gate;
      }
      return stream;
    };
    (window as ProbeWindow).__micProbe = probe;
  }, delayed);
}

async function releaseMic(page: Page): Promise<void> {
  await page.evaluate(() => (window as ProbeWindow).__micProbe?.release());
}

async function streamCount(page: Page): Promise<number> {
  return page.evaluate(() => (window as ProbeWindow).__micProbe?.streams.length ?? 0);
}

async function allTracksEnded(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const streams = (window as ProbeWindow).__micProbe?.streams ?? [];
    return streams.length > 0 && streams.every((stream) => stream.getTracks().every((track) => track.readyState === 'ended'));
  });
}

test.describe('FE-05: press and hold during the permission prompt', () => {
  test('releasing before the microphone is granted does not leave it recording', async ({ page, api, signIn }) => {
    await installMicProbe(page, true);
    await signIn(page);

    const button = page.getByRole('button', { name: 'Start recording' });
    await button.hover();
    await page.mouse.down();
    await expect.poll(() => streamCount(page)).toBe(1); // hold timer fired; the prompt is "open"
    await page.mouse.up();
    await releaseMic(page); // the user now answers the prompt

    await expect.poll(() => allTracksEnded(page)).toBe(true);
    await page.waitForTimeout(800);
    await expect(page.getByText(/Recording\.\.\./)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Start recording' })).toHaveAttribute('aria-pressed', 'false');
    expect(api.requestsTo('POST', UPLOAD_PATH)).toHaveLength(0);

    // The recorder is usable again afterwards.
    await page.getByRole('button', { name: 'Start recording' }).click();
    await expect(page.getByText(TOGGLE_RECORDING_TEXT)).toBeVisible();
  });

  test('a click stops a recording that was started by holding', async ({ page, api, signIn }) => {
    await signIn(page);
    const button = page.getByRole('button', { name: 'Start recording' });
    await button.hover();
    await page.mouse.down();
    await expect(page.getByText(HOLD_RECORDING_TEXT)).toBeVisible();
    await page.waitForTimeout(800);
    await page.getByRole('button', { name: 'Stop recording' }).dispatchEvent('click');
    await expect(page.getByText(HOLD_RECORDING_TEXT)).toBeHidden();
    await expect.poll(() => api.requestsTo('POST', UPLOAD_PATH).length, { timeout: 15_000 }).toBe(1);
    await page.mouse.up();
    await page.waitForTimeout(500);
    expect(api.requestsTo('POST', UPLOAD_PATH)).toHaveLength(1);
  });
});

test.describe('FE-06: cleanup and cancelled recordings', () => {
  test('leaving the page mid-recording ends the stream and sends nothing', async ({ page, api, signIn }) => {
    await installMicProbe(page, false);
    await signIn(page);
    await page.getByRole('button', { name: 'Start recording' }).click();
    await expect(page.getByText(TOGGLE_RECORDING_TEXT)).toBeVisible();
    await page.waitForTimeout(700);
    expect(await allTracksEnded(page)).toBe(false);

    await page.getByRole('link', { name: 'Statistics' }).click();
    await expect(page).toHaveURL(/\/statistics$/);
    await expect.poll(() => allTracksEnded(page)).toBe(true);
    await page.waitForTimeout(1000);
    expect(api.requestsTo('POST', UPLOAD_PATH)).toHaveLength(0);
  });

  test('a recording that is too short is not uploaded', async ({ page, api, signIn }) => {
    await signIn(page);
    await page.getByRole('button', { name: 'Start recording' }).hover();
    await page.mouse.down();
    await expect(page.getByText(HOLD_RECORDING_TEXT)).toBeVisible();
    await page.mouse.up();
    await expect(page.getByText('The recording was too short. Hold the button a little longer and try again.')).toBeVisible();
    await page.waitForTimeout(500);
    expect(api.requestsTo('POST', UPLOAD_PATH)).toHaveLength(0);
    await expect(page.getByRole('button', { name: 'Start recording' })).toBeEnabled();
  });

  test('a browser without MediaRecorder gets a specific message', async ({ page, signIn }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'MediaRecorder', { value: undefined, configurable: true });
    });
    await signIn(page);
    await page.getByRole('button', { name: 'Start recording' }).click();
    await expect(page.getByText(/This browser cannot record audio/)).toBeVisible();
  });

  test('the uploaded file name matches the recorded format', async ({ page, api, signIn }) => {
    await signIn(page);
    await page.getByRole('button', { name: 'Start recording' }).click();
    await expect(page.getByText(TOGGLE_RECORDING_TEXT)).toBeVisible();
    await page.waitForTimeout(800);
    await page.getByRole('button', { name: 'Stop recording' }).click();
    await expect.poll(() => api.requestsTo('POST', UPLOAD_PATH).length, { timeout: 15_000 }).toBe(1);
    const body = String(api.requestsTo('POST', UPLOAD_PATH)[0].body);
    expect(body).toMatch(/filename="meal_recording_\d+\.webm"/);
    expect(body).toMatch(/Content-Type: audio\/webm/);
  });
});

test.describe('UI-05 and UI-17: keyboard and touch', () => {
  test('Enter and Space on the focused microphone button start and stop a recording', async ({ page, api, signIn }) => {
    await signIn(page);
    const button = page.getByRole('button', { name: 'Start recording' });
    await expect(button).toHaveAttribute('aria-pressed', 'false');
    await button.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByText(TOGGLE_RECORDING_TEXT)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Stop recording' })).toHaveAttribute('aria-pressed', 'true');

    await page.waitForTimeout(800);
    await page.keyboard.press('Space');
    await expect.poll(() => api.requestsTo('POST', UPLOAD_PATH).length, { timeout: 15_000 }).toBe(1);
    await expect(page.getByText(TOGGLE_RECORDING_TEXT)).toBeHidden();
  });

  test('the record button is protected from touch gestures and the context menu', async ({ page, signIn }) => {
    await signIn(page);
    const button = page.getByRole('button', { name: 'Start recording' });
    await expect(button).toHaveCSS('touch-action', 'none');
    await expect(button).toHaveClass(/touch-callout/);
    const prevented = await button.evaluate((element) => {
      const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
      element.dispatchEvent(event);
      return event.defaultPrevented;
    });
    expect(prevented).toBe(true);
  });
});

test.describe('FE-17: undo', () => {
  test('a failed undo removes the button and shows the error', async ({ page, api, signIn }) => {
    await signIn(page);
    await page.getByRole('button', { name: 'Text' }).click();
    await page.getByLabel('Describe your meal').fill('Oatmeal');
    await page.getByRole('button', { name: 'Submit meal' }).click();
    const undo = page.getByRole('button', { name: /Undo meal \(\d+s\)/ });
    await expect(undo).toBeVisible();

    const meal = api.meals[api.meals.length - 1];
    api.failNext('POST', `/food/meals/${meal.id}/revert/`, 400, { detail: 'The undo window has expired.' });
    await undo.click();
    await expect(page.getByRole('alert').getByText('The undo window has expired.')).toBeVisible();
    await expect(page.getByRole('button', { name: /Undo meal/ })).toHaveCount(0);
  });
});
