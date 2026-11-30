# E2E tests (Playwright)

Browser tests for every user flow. Each test runs twice: desktop Chrome and
a phone viewport (Pixel 7). One config (`playwright.config.ts`), three modes:

| Mode | Command | Backend | OpenAI (GPT + Whisper) | Tests run |
|---|---|---|---|---|
| **mock** | `make e2e` | none: `/api` is answered inside the browser by `support/mock-api.ts` | not used | `e2e/mock/` (every flow, error paths, edge cases) |
| **fake** | `make e2e-fake` | real Django from `../food_app` on a throwaway SQLite DB | canned answers (`LLM_FAKE_MODE=true`), free | `e2e/fullstack/` |
| **real** | `make e2e-real` | same as fake | **real calls, costs money** | `e2e/fullstack/` tests tagged `@real`, desktop only |

## Which mode to run

| You changed | Run |
|---|---|
| Anything in this repo | `make check` and `make e2e` |
| API calls, payloads, auth, or anything backend-driven | also `make e2e-fake` |
| Something that changes paid-service usage (meal analysis, transcription, health-context parsing, report generation) | also `make e2e-real`, after agreeing on the cost |
| The backend (`../food_app`) | `make e2e-frontend-fake` from the backend repo (same as `make e2e-fake` here) |

`AGENTS.md` has the same table as the rule for AI agents.

## First run

Mock mode needs only this repo:

```bash
npm install          # includes @playwright/test
make e2e-install     # once per machine: downloads Playwright's Chromium
make e2e             # ~45 s
```

Fake and real modes also need the backend:

1. Clone the backend **next to** this repo, so it is at `../food_app`
   (or set `E2E_BACKEND_DIR=/path/to/food_app`).
2. Install [uv](https://docs.astral.sh/uv/) and run `make install` in the
   backend repo.
3. Fake mode needs nothing else: `scripts/e2e_backend.sh` sets every
   required Django setting itself, so no backend `.env` is needed.
4. Real mode additionally needs `OPEN_AI_API_KEY=...` in `../food_app/.env`.

Then `make e2e-fake` (~2 min) or `make e2e-real`.

Playwright starts and stops all servers itself. It uses its own ports
(frontend **5174**, backend **8001**), so tests can run while
`make dev-all` (5173/8000) is up. Full-stack runs never touch your dev
database: each run wipes and recreates `../food_app/.e2e/` (SQLite DB and
captured emails).

### Real mode options

- Real monthly reports fan out into many LLM calls, so the monthly test is
  skipped unless you opt in: `E2E_REPORTS_INCLUDE_MONTHLY=true make e2e-real`.
- Real mode runs on desktop only; phone layout is already covered by the
  other modes, and the paid backend path is the same.

## Running a subset

`make e2e` is `npx playwright test`; set `E2E_MODE=fake` or `E2E_MODE=real`
for the other modes. Useful flags:

| Goal | Command |
|---|---|
| One file | `npx playwright test e2e/mock/auth.spec.ts` |
| Tests whose title matches | `npx playwright test -g "sign out"` |
| One viewport | `npx playwright test --project=desktop` (or `mobile`) |
| Watch the browser | `npx playwright test --headed` |
| Step through with the inspector | `npx playwright test --debug -g "sign out"` |
| Interactive UI (pick, rerun, time-travel) | `make e2e-ui` |
| Check for flaky tests | `npx playwright test --repeat-each=3` |
| List tests without running | `npx playwright test --list` |
| Full-stack subset | `E2E_MODE=fake npx playwright test e2e/fullstack/reports.spec.ts` |

## Results and debugging

- Console output lists every test. Tests marked `test.fixme` show as
  skipped (see Known bugs).
- HTML report: `npx playwright show-report playwright-report/<mode>`.
- Each failed test keeps a screenshot and a trace in
  `test-results/<mode>/<test-name>/`. Open the trace (DOM snapshots,
  network, console for every step):
  `npx playwright show-trace test-results/<mode>/<test-name>/trace.zip`.
- Full-stack backend output is printed with a `[WebServer]` prefix.
  Captured emails are in `../food_app/.e2e/emails/`.

## How things are faked

- **Microphone**: Chromium's fake audio device plays a WAV file. Mock and
  fake modes generate `e2e/.generated/tone-then-silence.wav` (1.5 s tone,
  then 4.5 s silence; Chromium loops it), which also triggers the
  recorder's 3-second silence auto-stop. Real mode plays a real English
  speech sample from
  `../food_app/tests_fucntional/meal_voice_input_e2e/input_artifacts/2/`.
- **API (mock mode)**: `support/mock-api.ts` keeps users, meals and
  reports in memory, so create, list, undo and delete behave like the real
  backend. Responses mirror the **real backend's** JSON (for example meals
  have `items`), not `src/types`. If the backend changes a payload, update
  the mock to match.
- **Time**: `page.clock` pins the browser clock where a test depends on the
  date or on timers (5-minute recording limit, 3-hour delete window, week
  views). `pinTime()` pins the mock API's "now" to the same instant.
- **LLM (fake mode)**: the backend's `LLM_FAKE_MODE` returns canned,
  schema-valid answers (a meal is always 420 kcal; transcription is
  "I had a bowl of oatmeal with banana and peanut butter."; report
  summaries start with "Fake nutrition summary for"). Parsing, token
  tracking and database writes still run for real.
- **Periodic reports (fake/real)**: tests seed a fresh user with about 5
  weeks of meals (`manage.py seed_e2e_data`; every 6th day is left empty),
  then run the report job as if it were a given date and time
  (`manage.py generate_due_reports --now ...`).
- **Emails (fake/real)**: the backend writes emails to files; the
  registration test reads the verification link from there.

## Writing tests

### Mock mode (`e2e/mock/*.spec.ts`)

```ts
import { expect, test } from '../support/fixtures';

test('a backend error is shown and the text is kept', async ({ page, api, signIn }) => {
  api.failNext('POST', '/food/voice-inputs/text/', 500, { detail: 'Analysis service unavailable' });

  await signIn(page);                            // stores a session, opens /dashboard
  await page.getByRole('button', { name: 'Text' }).click();
  await page.getByLabel('Describe your meal').fill('Soup');
  await page.getByRole('button', { name: 'Submit meal' }).click();

  await expect(page.getByText('Analysis service unavailable')).toBeVisible();
  await expect(page.getByLabel('Describe your meal')).toHaveValue('Soup');
  expect(api.requestsTo('POST', '/food/voice-inputs/text/')).toHaveLength(1);
});
```

Fixtures and helpers (`support/fixtures.ts`):

- `api`: a fresh `MockApi` per test with a verified user (`api.user`,
  password `E2e-Pass-123!`) and 10 days of meal history.
- `signIn(page, path?)`: stores a session the way a real login does, then
  opens `path` (default `/dashboard`). To test the login form itself, use
  `fillLogin()` and `loginSubmit()`.
- `pinTime(page, api, date)`: pins the browser clock and the mock's "now",
  and re-seeds history relative to it. Use `PINNED_WEDNESDAY` for anything
  week-based. Call it before `signIn`.

`MockApi` (`support/mock-api.ts`):

| Method | Use |
|---|---|
| `addMeal(spec)`, `addMealHoursAgo(hours, spec?)` | seed meals |
| `addReport(spec)` | seed a generated report (`isRead`, `summary`, `missingDates`) |
| `addUnverifiedAccount(email, password)` | an account that cannot log in yet |
| `expireToken()` | make the stored session invalid (401) |
| `failNext(method, path, status, body?)` | next matching request fails |
| `delayNext(method, path, ms)` | next matching request is slow |
| `abortNext(method, path)` | next matching request fails like a lost connection |
| `enableMfa(['email' \| 'app'])` | turn on two-factor for the seeded user; returns the backup codes (codes the mock accepts: `MOCK_EMAIL_CODE`, `MOCK_APP_CODE`) |
| `expireEphemeralTokens()` | make a pending MFA login challenge expire |
| `mfaPolicy`, `emailedMfaCodes` | the config flags the profile reads; how many codes were "emailed" |
| `lastResetLink` (`uid`, `token`), `resetEmailsSent` | what the mock "emailed" for a password reset |
| `nextParseStatus` | `'ok'` or `'failed'` for the next health-context save or voice note |
| `requests`, `requestsTo(method, path)` | inspect what the app sent |
| `now()`, `meals`, `reports`, `user` | read or adjust state directly |

Paths are relative to `/api`, e.g. `/food/voice-inputs/text/`. A request
with no handler fails the test with "requests without a mock handler", so
when the app starts calling a new endpoint, add a handler in
`buildHandlers()` that returns the backend's real response shape.

### Full-stack mode (`e2e/fullstack/*.spec.ts`)

```ts
import { expect, isRealMode, runReportScheduler, lastSunday, seedAccount, signInAs, test } from '../support/backend';
// Also: seedAccount(label, timezone), emailedMfaCodes / waitForNewMfaCode (MFA code emails)
// and latestResetLinkParts (password reset link) read the backend's captured emails.

test('weekly report appears after the Sunday job @real', async ({ page, request }) => {
  const account = seedAccount('weekly');          // fresh user, ~5 weeks of meals
  runReportScheduler(lastSunday());               // as if it were Sunday 22:30
  await signInAs(page, request, account, '/statistics');
  await page.getByRole('button', { name: /^Reports/ }).click();
  if (!isRealMode) {
    await expect(page.getByText(/Fake nutrition summary/).first()).toBeVisible();
  }
});
```

Helpers (`support/backend.ts`): `seedAccount(label)`,
`signInAs(page, request, account, path?)`, `apiLogin()`,
`runReportScheduler(date, time = '22:30')`, `lastSunday()`,
`lastDayOfPreviousMonth()`, `latestVerificationKey(email)`,
`runManage(args)` for any other `manage.py` command, `isRealMode`, and
`API_URL` for calling the backend directly with `request`.

- Add `@real` to the title only if the test exercises a paid path (LLM or
  Whisper). In real mode, assert shape ("a meal was logged"), not exact
  values.
- Seed a new account per test. Tests share one database and run one at a
  time; never rely on another test's data.

### Conventions

- Find elements the way a user does: `getByRole`, `getByLabel`,
  `getByText`. Add a `data-testid` only when an element has no accessible
  name (example: `timeline-meal` in `DayTimeline.tsx`).
- Every test runs on both viewports. If a layout differs on the phone, use
  a selector that works on both rather than skipping a viewport.
- Assert lasting results (a request was sent, a meal is listed) rather
  than short-lived banners, which hide after a few seconds.
- Pin time with `pinTime` or `page.clock.install` whenever the result
  depends on the date, the weekday or a timer.
- Check new or changed tests with `--repeat-each=3` before committing.

## Known bugs

- `test.fail(true, 'BUG: ...')` marks a test for correct behavior the app
  does not have yet. It passes while the bug exists and fails with "passed
  unexpectedly" once it is fixed; then delete the `test.fail` line.
- `test.fixme(...)` marks a timing-dependent bug; it is skipped so the
  suite never flakes. Current one: releasing the record button after the
  5-minute auto-stop can start a second recording
  (`mock/voice-meal.spec.ts`).

## Troubleshooting

| Symptom | Fix |
|---|---|
| `Executable doesn't exist ... chromium` | `make e2e-install` |
| `http://localhost:5174 is already used` / port 8001 busy | an earlier run is still alive: `lsof -i :5174 -i :8001`, then stop it |
| Full-stack mode: backend never becomes ready | run `../food_app/scripts/e2e_backend.sh serve` by hand to see the error; check `uv` and `make install` in the backend |
| Real mode: OpenAI auth errors | set `OPEN_AI_API_KEY` in `../food_app/.env` |
| "requests without a mock handler" | the app called an endpoint the mock does not know; add a handler in `support/mock-api.ts` |
| A test passes alone but fails in the full run | it depends on timing or shared state; pin time and wait for lasting results (see Conventions), then verify with `--repeat-each=3` |
| `Browserslist: caniuse-lite is old` | harmless; `npx update-browserslist-db@latest` silences it |

## Layout

```
playwright.config.ts       modes, viewports, web servers
e2e/support/env.ts         ports, paths, mode, seed credentials
e2e/support/global-setup.ts  generates the fake-microphone WAV
e2e/support/mock-api.ts    in-memory backend for mock mode
e2e/support/mock-data.ts   payload builders (real backend shapes), date helpers
e2e/support/fixtures.ts    mock-mode fixtures: api, signIn, pinTime
e2e/support/backend.ts     full-stack helpers: seed, sign in, scheduler, emails
e2e/mock/*.spec.ts         mock-mode specs
e2e/fullstack/*.spec.ts    fake/real-mode specs (@real = paid subset)
e2e/.generated/            generated files (gitignored)
```
