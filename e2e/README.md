# E2E tests (Playwright)

Browser tests for every user flow, run on desktop Chrome and a phone
viewport (Pixel 7). One config, three modes:

| Mode | Command | Backend | LLM / Whisper | Tests |
|---|---|---|---|---|
| mock | `make e2e` | none: `/api` is answered in the browser by `support/mock-api.ts` | n/a | `mock/` (all flows, error paths, edge cases) |
| fake | `make e2e-fake` | real Django from `../food_app`, isolated SQLite DB | canned responses (`LLM_FAKE_MODE=true`) | `fullstack/` |
| real | `make e2e-real` | same as fake | **real OpenAI, costs money** | `fullstack/` tests tagged `@real`, desktop only |

Run the mock suite for every change. See `AGENTS.md` for when the other
modes are required.

## Prerequisites

- `make e2e-install` once per machine (downloads Playwright's Chromium).
- Fake/real modes: the backend repo cloned next to this one
  (`../food_app`) with `uv` and its `.env` set up. Real mode also needs
  `OPEN_AI_API_KEY` in that `.env`.

The tests use their own ports (frontend 5174, backend 8001), so they can run
while `make dev-all` (5173/8000) is up. Full-stack runs never touch the dev
database: `../food_app/scripts/e2e_backend.sh` starts a fresh SQLite DB in
`../food_app/.e2e/` each run.

## How things are faked

- **Microphone**: Chromium's fake audio device plays a WAV file.
  Mock/fake modes generate `e2e/.generated/tone-then-silence.wav`
  (1.5 s tone, 4.5 s silence), which also triggers the recorder's
  3-second silence auto-stop. Real mode plays a real English speech sample
  from the backend's test artifacts.
- **Time**: `page.clock` pins the browser clock where a test depends on the
  date or timers (5-minute recording limit, 3-hour delete window, week
  views). `pinTime()` in `support/fixtures.ts` pins the mock API's "now"
  to the same instant.
- **Periodic reports** (fake/real): tests seed a fresh user with ~5 weeks
  of meals (`manage.py seed_e2e_data`), then run the report job as if it
  were a given date and time (`manage.py generate_due_reports --now ...`).
  See `support/backend.ts`.
- **Emails** (fake/real): the backend writes emails to
  `../food_app/.e2e/emails/`; the registration test reads the verification
  link from there.

## Layout

```
playwright.config.ts      mode selection, projects, web servers
e2e/support/env.ts        ports, paths, mode
e2e/support/mock-api.ts   in-memory backend for mock mode
e2e/support/mock-data.ts  payload builders (real backend shapes)
e2e/support/fixtures.ts   mock-mode fixtures: api, signIn, pinTime
e2e/support/backend.ts    full-stack helpers: seed, sign in, scheduler, emails
e2e/mock/*.spec.ts        mock-mode specs
e2e/fullstack/*.spec.ts   fake/real-mode specs (@real = paid subset)
```

## Known bugs

Tests marked `test.fail(true, 'BUG: ...')` describe correct behavior that
the app does not have yet. They pass while the bug exists and fail with
"passed unexpectedly" once it is fixed; then delete the `test.fail` line.

Timing-dependent bugs use `test.fixme(...)` instead (skipped, so the suite
never flakes). Currently: releasing the record button after the 5-minute
auto-stop can start a second recording (see `mock/voice-meal.spec.ts`).

## Debugging

- `make e2e-ui` opens Playwright's UI mode.
- Failed tests keep a trace: `npx playwright show-trace test-results/<mode>/<test>/trace.zip`.
- HTML report: `npx playwright show-report playwright-report/<mode>`.
- Run one file or test: `npx playwright test e2e/mock/auth.spec.ts -g "sign out"`.
