/**
 * In-browser fake of the Django API for mock mode.
 *
 * Intercepts every request to MOCK_API_BASE_URL and answers from in-memory
 * state, so create -> list -> revert/delete behave like the real backend.
 * Response and error shapes mirror the real backend (see mock-data.ts).
 *
 * Tests can:
 * - seed state: api.addMeal(...), api.addReport(...), api.user = ...
 * - inject failures: api.failNext('POST', '/food/voice-inputs/text/', 500)
 * - delay responses: api.delayNext('POST', '/food/voice-inputs/upload/', 2000)
 * - drop the connection: api.abortNext('POST', '/food/voice-inputs/text/')
 * - inspect traffic: api.requests (method, path, query, body)
 * Any endpoint without a handler fails the test (see fixtures.ts).
 */
import type { BrowserContext, Request, Route } from '@playwright/test';
import { MOCK_API_BASE_URL, SEED_PASSWORD } from './env';
import {
  MockSecurity,
  type MfaMethodName,
  type MfaMethodState,
  type MfaPolicy,
} from './mock-security';
import {
  addDays,
  buildMeal,
  buildUser,
  dailyStats,
  isoWeek,
  localDate,
  monthlyStats,
  reportPayload,
  weekBoundsFromKey,
  weeklyStats,
  type BackendMeal,
  type BackendUser,
  type MealSpec,
  type ReportSpec,
} from './mock-data';

export { MOCK_APP_CODE, MOCK_APP_SECRET, MOCK_EMAIL_CODE, MOCK_OTPAUTH_URI } from './mock-security';
export type { MfaMethodName, MfaPolicy } from './mock-security';

export const MOCK_TOKEN = 'mock-token';
export const MOCK_TRANSCRIPTION = 'I had a bowl of oatmeal with banana and peanut butter.';
export const MOCK_VERIFICATION_KEY = 'mock-verification-key';
export interface JsonResponse {
  status: number;
  body?: unknown;
}

interface Override extends JsonResponse {
  method: string;
  path: string;
  delayMs: number;
  /** Drop the connection instead of answering (a network failure). */
  abort?: boolean;
}

export interface RecordedRequest {
  method: string;
  path: string;
  query: URLSearchParams;
  body: unknown;
  /** The Authorization header the browser sent, or null. */
  authorization: string | null;
}

export interface Account {
  password: string;
  verified: boolean;
  user: BackendUser;
  mfaMethods?: MfaMethodState[];
  backupCodes?: string[];
}

/** Endpoints that work without a token (everything else answers 401). */
const PUBLIC_PATHS = /^\/auth\/(login|login\/code|login\/code\/resend|registration|registration\/verify-email|registration\/resend-email|password\/reset|password\/reset\/confirm)\/$/;

export type Handler = (request: RecordedRequest, match: RegExpMatchArray) => JsonResponse;

export class MockApi {
  user: BackendUser = buildUser();
  readonly accounts = new Map<string, Account>();
  readonly meals: BackendMeal[] = [];
  readonly reports: ReportSpec[] = [];
  readonly requests: RecordedRequest[] = [];
  readonly unhandled: string[] = [];
  /** Health-context parse result for the next profile update or voice upload. */
  nextParseStatus: 'ok' | 'failed' = 'ok';
  private readonly security = new MockSecurity({
    accounts: this.accounts,
    currentUser: () => this.user,
    newId: () => this.nextId++,
    loginResponse: (account) => this.loginResponse(account),
    invalidateToken: () => {
      this.tokenValid = false;
    },
  });
  private tokenValid = true;
  private nextId = 1000;
  private nowOffsetMs = 0;
  private overrides: Override[] = [];
  private readonly handlers: [string, RegExp, Handler][];

  constructor() {
    this.accounts.set(this.user.email, {
      password: SEED_PASSWORD,
      verified: true,
      user: this.user,
    });
    this.handlers = [...this.buildHandlers(), ...this.security.handlers()];
  }

  async install(context: BrowserContext): Promise<void> {
    await context.route(`${MOCK_API_BASE_URL}/**`, (route) => this.handle(route));
  }

  /** The mock's notion of "now"; follows a pinned browser clock (pinTime). */
  now(): Date {
    return new Date(Date.now() + this.nowOffsetMs);
  }

  setNow(instant: Date): void {
    this.nowOffsetMs = instant.getTime() - Date.now();
  }

  // ===== seeding helpers =====

  addMeal(spec: MealSpec): BackendMeal {
    const meal = buildMeal(this.nextId++, spec);
    this.meals.push(meal);
    return meal;
  }

  /** A meal eaten `hoursAgo` hours before now (real time). */
  addMealHoursAgo(hoursAgo: number, spec: Partial<MealSpec> = {}): BackendMeal {
    return this.addMeal({
      description: 'Seeded meal',
      ...spec,
      consumedAt: new Date(this.now().getTime() - hoursAgo * 3_600_000),
    });
  }

  addReport(spec: Omit<ReportSpec, 'id'>): ReportSpec {
    const report = { ...spec, id: this.nextId++ };
    this.reports.push(report);
    return report;
  }

  addUnverifiedAccount(email: string, password: string): void {
    this.accounts.set(email, {
      password,
      verified: false,
      user: buildUser({ id: this.nextId++, email }),
    });
  }

  /** Keep the account's user in step with profile updates. */
  private syncAccountUser(): void {
    const account = this.accounts.get(this.user.email);
    if (account !== undefined) {
      account.user = this.user;
    }
  }

  private loginResponse(account: Account): JsonResponse {
    this.user = account.user;
    this.tokenValid = true;
    return { status: 200, body: { token: MOCK_TOKEN, user: this.user, expiry: '2099-01-01T00:00:00Z' } };
  }

  /** Turn MFA on for an account (default: the seeded user) as if enrolled. */
  enableMfa(methods: MfaMethodName[] = ['email'], email: string = this.user.email): string[] {
    return this.security.enableMfa(methods, email);
  }

  /** Make every issued ephemeral login token invalid, like a 15 minute expiry. */
  expireEphemeralTokens(): void {
    this.security.expireEphemeralTokens();
  }

  activeMfaMethods(email: string = this.user.email): MfaMethodName[] {
    return this.security.activeMfaMethods(email);
  }

  /** MFA codes the mock "emailed" (login, resend, enrolment, re-request). */
  get emailedMfaCodes(): number {
    return this.security.emailedMfaCodes;
  }

  /** What the mock "emailed" for the last password reset request. */
  get lastResetLink(): { uid: string; token: string } | null {
    return this.security.lastResetLink;
  }

  get resetEmailsSent(): number {
    return this.security.resetEmailsSent;
  }

  /** The config flags the profile reads; tests may change them. */
  get mfaPolicy(): MfaPolicy {
    return this.security.mfaPolicy;
  }

  /** Make the stored token invalid, like an expired Knox token. */
  expireToken(): void {
    this.tokenValid = false;
  }

  failNext(method: string, path: string, status: number, body: unknown = { detail: 'Mock server error' }): void {
    this.overrides.push({ method, path, status, body, delayMs: 0 });
  }

  /** The next matching request fails like a lost connection (no response). */
  abortNext(method: string, path: string): void {
    this.overrides.push({ method, path, status: 0, delayMs: 0, abort: true });
  }

  delayNext(method: string, path: string, delayMs: number): void {
    this.overrides.push({ method, path, status: 0, delayMs });
  }

  requestsTo(method: string, path: string): RecordedRequest[] {
    return this.requests.filter((request) => request.method === method && request.path === path);
  }

  // ===== routing =====

  private async handle(route: Route): Promise<void> {
    const request = route.request();
    const recorded = this.record(request);
    const overrideIndex = this.overrides.findIndex(
      (entry) => entry.method === recorded.method && entry.path === recorded.path,
    );
    const override = overrideIndex >= 0 ? this.overrides.splice(overrideIndex, 1)[0] : null;
    if (override !== null && override.delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, override.delayMs));
    }

    if (override?.abort === true) {
      await route.abort('failed');
      return;
    }

    let response: JsonResponse;
    if (override !== null && override.status > 0) {
      response = { status: override.status, body: override.body };
    } else if (recorded.method === 'OPTIONS') {
      response = { status: 204 };
    } else {
      response = this.dispatch(recorded);
    }

    await route.fulfill({
      status: response.status,
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': '*',
        'access-control-allow-methods': '*',
        'content-type': 'application/json',
      },
      body: response.body === undefined ? '' : JSON.stringify(response.body),
    });
  }

  private record(request: Request): RecordedRequest {
    const url = new URL(request.url());
    const path = url.pathname.replace(/^\/api/, '');
    let body: unknown = null;
    const contentType = request.headers()['content-type'] ?? '';
    if (contentType.includes('application/json')) {
      body = request.postDataJSON();
    } else if (contentType.includes('multipart/form-data')) {
      body = request.postData() ?? '';
    }
    const recorded = {
      method: request.method(),
      path,
      query: url.searchParams,
      body,
      authorization: request.headers()['authorization'] ?? null,
    };
    if (recorded.method !== 'OPTIONS') {
      this.requests.push(recorded);
    }
    return recorded;
  }

  private dispatch(request: RecordedRequest): JsonResponse {
    // Like the real backend, every endpoint except sign-in and registration
    // needs a valid `Authorization: Token ...` header.
    if (!PUBLIC_PATHS.test(request.path) && !this.isAuthorized(request)) {
      return { status: 401, body: { detail: 'Invalid token.' } };
    }
    for (const [method, pattern, handler] of this.handlers) {
      const match = request.path.match(pattern);
      if (method === request.method && match !== null) {
        return handler(request, match);
      }
    }
    this.unhandled.push(`${request.method} ${request.path}`);
    return { status: 501, body: { detail: `No mock for ${request.method} ${request.path}` } };
  }

  private isAuthorized(request: RecordedRequest): boolean {
    return this.tokenValid && request.authorization === `Token ${MOCK_TOKEN}`;
  }

  private requireAuth(): JsonResponse | null {
    return this.tokenValid ? null : { status: 401, body: { detail: 'Invalid token.' } };
  }

  private mealsOn(date: string): BackendMeal[] {
    return this.meals.filter((meal) => localDate(new Date(meal.consumed_at)) === date);
  }

  private mealsBetween(start: string, end: string): BackendMeal[] {
    return this.meals.filter((meal) => {
      const date = localDate(new Date(meal.consumed_at));
      return date >= start && date <= end;
    });
  }

  private createMeal(description: string): JsonResponse {
    const meal = this.addMeal({ description, consumedAt: this.now() });
    return {
      status: 201,
      body: {
        voice_input_id: meal.id,
        analysis: {
          id: meal.id,
          user: 1,
          voice_input: meal.id,
          model_name: 'mock-model',
          confidence_score: 0.82,
          status: 'success',
          analysis_latency_ms: 1200,
        },
        meal,
      },
    };
  }

  private removeMeal(id: number, kind: 'reverted' | 'deleted'): JsonResponse {
    const index = this.meals.findIndex((meal) => meal.id === id);
    if (index < 0) {
      return { status: 404, body: { detail: 'Not found.' } };
    }
    const [meal] = this.meals.splice(index, 1);
    const stamp = new Date().toISOString();
    return {
      status: 200,
      body: {
        message: `Meal successfully ${kind}.`,
        meal_id: id,
        voice_input_id: meal.id,
        llm_analysis_id: meal.id,
        time_extraction_id: meal.id,
        food_items_deleted: meal.items.length,
        [kind === 'reverted' ? 'reverted_at' : 'deleted_at']: stamp,
      },
    };
  }

  private periodReport(type: ReportSpec['reportType'], periodKey: string, start: string, end: string): JsonResponse {
    const stored = this.reports.find((report) => report.reportType === type && report.periodKey === periodKey);
    if (stored !== undefined) {
      return { status: 200, body: reportPayload(stored, this.mealsBetween(start, end)) };
    }
    const hasMeals = this.mealsBetween(start, end).length > 0;
    return {
      status: 200,
      body: {
        report_available: false,
        report_type: type,
        period_key: periodKey,
        period_start: start,
        period_end: end,
        placeholder: hasMeals
          ? { reason: 'not_generated_yet', message: 'No generated report is available for this period yet.' }
          : { reason: 'no_logged_meals', message: 'No generated report exists because no meals were logged for this period.' },
      },
    };
  }

  private reportSummary(report: ReportSpec): Record<string, unknown> {
    return {
      id: report.id,
      report_type: report.reportType,
      period_key: report.periodKey,
      period_start: report.periodStart,
      period_end: report.periodEnd,
      timezone_name: 'Europe/Kyiv',
      is_read: report.isRead,
      read_at: report.isRead ? '2026-01-02T08:00:00Z' : null,
      generated_at: '2026-01-01T20:00:00Z',
      report_preview: report.summary,
    };
  }

  private buildHandlers(): [string, RegExp, Handler][] {
    const today = (): string => localDate(this.now());
    return [
      // ===== auth =====
      ['POST', /^\/auth\/login\/$/, ({ body }) => {
        const { email, password } = body as { email: string; password: string };
        const account = this.accounts.get(email);
        if (account === undefined || account.password !== password) {
          return { status: 400, body: { non_field_errors: ['Unable to log in with provided credentials.'] } };
        }
        if (!account.verified) {
          return { status: 400, body: { non_field_errors: ['E-mail is not verified.'] } };
        }
        const challenge = this.security.challengeFor(email, account);
        if (challenge !== null) {
          return challenge;
        }
        return this.loginResponse(account);
      }],
      ['POST', /^\/auth\/logout\/$/, () => ({ status: 204 })],
      ['POST', /^\/auth\/registration\/$/, ({ body }) => {
        const data = body as { email: string; password1: string; first_name: string; last_name: string };
        if (this.accounts.has(data.email)) {
          return { status: 400, body: { email: ['A user is already registered with this e-mail address.'] } };
        }
        this.accounts.set(data.email, {
          password: data.password1,
          verified: false,
          user: buildUser({ id: this.nextId++, email: data.email, first_name: data.first_name, last_name: data.last_name }),
        });
        return { status: 201, body: { detail: 'Verification e-mail sent.' } };
      }],
      ['POST', /^\/auth\/registration\/verify-email\/$/, ({ body }) => {
        if ((body as { key: string }).key !== MOCK_VERIFICATION_KEY) {
          return { status: 404, body: { detail: 'Not found.' } };
        }
        for (const account of this.accounts.values()) {
          account.verified = true;
        }
        return { status: 200, body: { detail: 'ok' } };
      }],
      ['POST', /^\/auth\/registration\/resend-email\/$/, () => ({ status: 200, body: { detail: 'ok' } })],
      ['GET', /^\/auth\/profile\/$/, () => this.requireAuth() ?? { status: 200, body: this.user }],
      ['PATCH', /^\/auth\/profile\/update\/$/, ({ body }) => {
        const denied = this.requireAuth();
        if (denied !== null) return denied;
        // `email` is read-only on the real backend; unknown fields are ignored.
        const update = { ...(body as Partial<BackendUser>) };
        delete update.email;
        if (typeof update.health_context === 'string' && update.health_context.length > 5000) {
          return {
            status: 400,
            body: { health_context: ['Ensure this field has no more than 5000 characters.'] },
          };
        }
        const hasText = typeof update.health_context === 'string' && update.health_context.length > 0;
        const isParsed = hasText && this.nextParseStatus === 'ok';
        this.user = {
          ...this.user,
          ...update,
          health_context_structured: isParsed
            ? { profile_summary: 'Mock parsed health context.', dietary_patterns: ['vegetarian'], health_focus: ['iron_support'] }
            : this.user.health_context_structured,
          health_context_parse_status: update.health_context === undefined
            ? this.user.health_context_parse_status
            : (hasText ? this.nextParseStatus : 'ok'),
        };
        this.syncAccountUser();
        return { status: 200, body: this.user };
      }],
      ['POST', /^\/auth\/profile\/health-context\/voice\/$/, () => {
        const isParsed = this.nextParseStatus === 'ok';
        this.user = {
          ...this.user,
          health_context: MOCK_TRANSCRIPTION,
          health_context_structured: isParsed
            ? { profile_summary: 'Mock voice health context.', health_focus: ['heart_health'] }
            : this.user.health_context_structured,
          health_context_parse_status: this.nextParseStatus,
        };
        this.syncAccountUser();
        return { status: 200, body: { transcription: { text: MOCK_TRANSCRIPTION }, profile: this.user } };
      }],

      // ===== meals =====
      ['POST', /^\/food\/voice-inputs\/text\/$/, ({ body }) => {
        const text = String((body as { text?: string }).text ?? '').trim();
        return text.length === 0 ? { status: 400, body: { detail: 'No text provided.' } } : this.createMeal(text);
      }],
      ['POST', /^\/food\/voice-inputs\/upload\/$/, () => this.createMeal(MOCK_TRANSCRIPTION)],
      ['GET', /^\/food\/meals\/$/, ({ query }) => {
        const date = query.get('date');
        const meals = date === null ? this.meals : this.mealsOn(date);
        return { status: 200, body: [...meals].sort((a, b) => b.consumed_at.localeCompare(a.consumed_at)) };
      }],
      ['GET', /^\/food\/meals\/dashboard\/$/, () => {
        const week = isoWeek(today());
        const month = today().slice(0, 7);
        const sum = (meals: BackendMeal[]): number => meals.reduce((total, meal) => total + Number(meal.total_calories), 0);
        const weekMeals = this.mealsBetween(week.start, week.end);
        const monthMeals = this.meals.filter((meal) => localDate(new Date(meal.consumed_at)).startsWith(month));
        return {
          status: 200,
          body: {
            today: { date: today(), calories: sum(this.mealsOn(today())), meal_count: this.mealsOn(today()).length },
            this_week: { week_start: week.start, week_end: week.end, calories: sum(weekMeals), meal_count: weekMeals.length, average_daily_calories: sum(weekMeals) / 7 },
            this_month: { month, calories: sum(monthMeals), meal_count: monthMeals.length },
          },
        };
      }],
      ['GET', /^\/food\/meals\/stats\/daily\/$/, ({ query }) => {
        const date = query.get('date') ?? today();
        return { status: 200, body: dailyStats(date, this.mealsOn(date)) };
      }],
      ['GET', /^\/food\/meals\/stats\/weekly\/$/, ({ query }) => {
        const key = query.get('week') ?? isoWeek(today()).key;
        const { start } = weekBoundsFromKey(key);
        return { status: 200, body: weeklyStats(key, start, (date) => this.mealsOn(date)) };
      }],
      ['GET', /^\/food\/meals\/stats\/monthly\/$/, ({ query }) => {
        const month = query.get('month') ?? today().slice(0, 7);
        const meals = this.meals.filter((meal) => localDate(new Date(meal.consumed_at)).startsWith(month));
        return { status: 200, body: monthlyStats(month, meals) };
      }],
      ['GET', /^\/food\/meals\/(\d+)\/$/, (_request, match) => {
        const meal = this.meals.find((entry) => entry.id === Number(match[1]));
        return meal === undefined ? { status: 404, body: { detail: 'Not found.' } } : { status: 200, body: meal };
      }],
      ['POST', /^\/food\/meals\/(\d+)\/revert\/$/, (_request, match) => this.removeMeal(Number(match[1]), 'reverted')],
      ['DELETE', /^\/food\/meals\/(\d+)\/delete\/$/, (_request, match) => this.removeMeal(Number(match[1]), 'deleted')],

      // ===== reports =====
      ['GET', /^\/food\/meals\/reports\/daily\/$/, ({ query }) => {
        const date = query.get('date') ?? today();
        return this.periodReport('daily', date, date, date);
      }],
      ['GET', /^\/food\/meals\/reports\/weekly\/$/, ({ query }) => {
        const key = query.get('week') ?? isoWeek(today()).key;
        const { start, end } = weekBoundsFromKey(key);
        return this.periodReport('weekly', key, start, end);
      }],
      ['GET', /^\/food\/meals\/reports\/monthly\/$/, ({ query }) => {
        const month = query.get('month') ?? today().slice(0, 7);
        const [year, monthNumber] = month.split('-').map(Number);
        const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
        return this.periodReport('monthly', month, `${month}-01`, `${month}-${String(lastDay).padStart(2, '0')}`);
      }],
      ['GET', /^\/food\/meals\/reports\/generated\/$/, ({ query }) => {
        const unreadOnly = query.get('unread_only') === 'true';
        const results = this.reports
          .filter((report) => !unreadOnly || !report.isRead)
          .sort((a, b) => b.id - a.id)
          .map((report) => this.reportSummary(report));
        return { status: 200, body: { count: results.length, next: null, previous: null, results } };
      }],
      ['GET', /^\/food\/meals\/reports\/generated\/(\d+)\/$/, (_request, match) => {
        const report = this.reports.find((entry) => entry.id === Number(match[1]));
        if (report === undefined) return { status: 404, body: { detail: 'Not found.' } };
        return {
          status: 200,
          body: {
            ...this.reportSummary(report),
            report_payload: reportPayload(report, this.mealsBetween(report.periodStart, report.periodEnd)),
          },
        };
      }],
      ['POST', /^\/food\/meals\/reports\/generated\/(\d+)\/mark-read\/$/, (_request, match) => {
        const report = this.reports.find((entry) => entry.id === Number(match[1]));
        if (report === undefined) return { status: 404, body: { detail: 'Not found.' } };
        report.isRead = true;
        return { status: 200, body: { id: report.id, is_read: true, read_at: new Date().toISOString() } };
      }],
    ];
  }
}

/** Default mock world: a verified user with some history. */
export function seedDefaultHistory(api: MockApi): void {
  api.meals.length = 0;
  const today = localDate(api.now());
  for (let offset = 1; offset <= 10; offset += 1) {
    const day = addDays(today, -offset);
    api.addMeal({ description: 'Oatmeal with berries', consumedAt: new Date(`${day}T08:30:00+03:00`), mealType: 'breakfast', calories: 420 });
    api.addMeal({ description: 'Lentil soup', consumedAt: new Date(`${day}T13:00:00+03:00`), mealType: 'lunch', calories: 560 });
  }
}
