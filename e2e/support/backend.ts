/**
 * Helpers for the full-stack modes (fake / real): they drive the isolated
 * E2E backend started by playwright.config.ts via ../food_app/scripts/
 * e2e_backend.sh, which uses its own SQLite DB under ../food_app/.e2e.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { expect, test as base, type APIRequestContext, type Page } from '@playwright/test';
import { storeSession } from './fixtures';
import {
  BACKEND_DIR,
  BACKEND_PORT,
  BACKEND_STATE_DIR,
  E2E_MODE,
  FRONTEND_URL,
  SEED_PASSWORD,
  SEED_TIMEZONE,
} from './env';

export const API_URL = `http://127.0.0.1:${BACKEND_PORT}/api`;

/** Run manage.py against the E2E database. */
export function runManage(args: string[]): string {
  const result = spawnSync('./scripts/e2e_backend.sh', ['manage', ...args], {
    cwd: BACKEND_DIR,
    env: { ...process.env, E2E_LLM_MODE: E2E_MODE, E2E_FRONTEND_URL: FRONTEND_URL },
    encoding: 'utf-8',
    timeout: 300_000,
  });
  if (result.status !== 0) {
    throw new Error(`manage.py ${args.join(' ')} failed:\n${result.stdout}\n${result.stderr}`);
  }
  return result.stdout;
}

export interface SeededAccount {
  email: string;
  password: string;
}

/** A fresh, verified user with ~5 weeks of meal history (no LLM calls). */
export function seedAccount(label: string, timezone: string = SEED_TIMEZONE): SeededAccount {
  const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40);
  const email = `${slug}-${Date.now()}@example.com`;
  runManage(['seed_e2e_data', '--email', email, '--timezone', timezone]);
  return { email, password: SEED_PASSWORD };
}

export async function apiLogin(request: APIRequestContext, account: SeededAccount): Promise<string> {
  const response = await request.post(`${API_URL}/auth/login/`, {
    data: { email: account.email, password: account.password },
  });
  expect(response.status(), await response.text()).toBe(200);
  return (await response.json()).token as string;
}

/** Log in through the API and open `path` with the token stored. */
export async function signInAs(
  page: Page,
  request: APIRequestContext,
  account: SeededAccount,
  urlPath = '/dashboard',
): Promise<string> {
  const response = await request.post(`${API_URL}/auth/login/`, {
    data: { email: account.email, password: account.password },
  });
  expect(response.status(), await response.text()).toBe(200);
  const { token, user } = await response.json();
  await page.goto('/auth');
  await storeSession(page, token, user);
  await page.goto(urlPath);
  return token as string;
}

/** Newest verification key emailed to `email` (file-based email backend). */
export function latestVerificationKey(email: string): string {
  const emailDir = path.join(BACKEND_STATE_DIR, 'emails');
  const files = fs
    .readdirSync(emailDir)
    .map((name) => path.join(emailDir, name))
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf-8').replace(/=\r?\n/g, '');
    if (content.includes(email)) {
      const match = content.match(/verify-email\/([^\s"'<>]+)/);
      if (match !== null) return match[1].replace(/\/$/, '');
    }
  }
  throw new Error(`No verification email found for ${email} in ${emailDir}`);
}

/** Decoded text of every captured email addressed to `email`, oldest first. */
export function emailsTo(email: string): string[] {
  const emailDir = path.join(BACKEND_STATE_DIR, 'emails');
  if (!fs.existsSync(emailDir)) return [];
  return fs
    .readdirSync(emailDir)
    .map((name) => path.join(emailDir, name))
    .sort((a, b) => fs.statSync(a).mtimeMs - fs.statSync(b).mtimeMs)
    .map((file) => fs.readFileSync(file, 'utf-8').replace(/=\r?\n/g, '').replace(/=3D/g, '='))
    .filter((content) => content.includes(email));
}

/** Six-digit MFA codes emailed to `email`, oldest first. */
export function emailedMfaCodes(email: string): string[] {
  return emailsTo(email).flatMap((content) => {
    const match = content.match(/verification code is:\s*(\d{6})/);
    return match === null ? [] : [match[1]];
  });
}

/** Wait for an MFA code email beyond the `alreadySeen` ones; returns its code. */
export async function waitForNewMfaCode(email: string, alreadySeen: number): Promise<string> {
  await expect.poll(() => emailedMfaCodes(email).length, { timeout: 15_000 }).toBeGreaterThan(alreadySeen);
  return emailedMfaCodes(email)[alreadySeen];
}

/** The `uid/token` part of the newest password reset link emailed to `email`. */
export function latestResetLinkParts(email: string): { uid: string; token: string } {
  for (const content of emailsTo(email).reverse()) {
    const match = content.match(/reset-password\/([^/\s"'<>]+)\/([^\s"'<>/]+)/);
    if (match !== null) return { uid: match[1], token: match[2] };
  }
  throw new Error(`No password reset email found for ${email}`);
}

/** Today's date in the seed timezone, as YYYY-MM-DD. */
export function todayInSeedTimezone(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: SEED_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function shiftDate(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Most recent Sunday strictly before today (seeded history covers it). */
export function lastSunday(): string {
  const today = todayInSeedTimezone();
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay(); // Sunday = 0
  return shiftDate(today, weekday === 0 ? -7 : -weekday);
}

/** Last day of the previous month. */
export function lastDayOfPreviousMonth(): string {
  return shiftDate(`${todayInSeedTimezone().slice(0, 7)}-01`, -1);
}

/**
 * Run the periodic report job as if the clock read `localTime` on
 * `localDate` in the seed timezone. The default 22:30 is after every
 * daily (22:00), weekly (Sun 22:10), and monthly (last day 22:20) trigger.
 */
export function runReportScheduler(localDate: string, localTime = '22:30'): string {
  const offset = new Intl.DateTimeFormat('en-US', {
    timeZone: SEED_TIMEZONE,
    timeZoneName: 'longOffset',
  })
    .formatToParts(new Date(`${localDate}T12:00:00Z`))
    .find((part) => part.type === 'timeZoneName')
    ?.value.replace('GMT', '') || '+00:00';
  return runManage(['generate_due_reports', '--now', `${localDate}T${localTime}:00${offset}`]);
}

export const isRealMode = E2E_MODE === 'real';

export const test = base;
export { expect };
