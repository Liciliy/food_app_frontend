# Agent Guide

React 19 + Vite + TypeScript frontend for the Food Tracker (Meal Hunter).
Deployed on Cloudflare Pages at `https://meal-hunter.uk`.
Optimize for small diffs and low token spend.

## Primary Workflow

- Use `make` targets instead of raw `npm`/`npx` commands.
- Validate every source change with `make check` (tsc + ESLint + build),
  then run the required E2E tests below. A change is not done until they
  pass.
- ESLint must stay at 0 errors. Do not silence rules with `any`,
  `@ts-ignore`, or disable comments; type the value instead.
- Read the nearest owning file first; avoid broad repo exploration.

## Testing (Mandatory)

Playwright E2E tests run every flow on desktop and a phone viewport. Details:
`e2e/README.md`. First run on a machine: `make e2e-install`.

| When | Run | Cost |
|---|---|---|
| Every frontend change | `make check` and `make e2e` (mocked API) | free, ~1 min |
| Change touches API calls, payloads, auth, or backend-driven behavior | also `make e2e-fake` (real backend, fake LLM) | free, ~2 min |
| Change affects paid-service usage (meal analysis, transcription, health context parsing, report generation) | also `make e2e-real` | **costs money**: ask the user first |

- Report the actual pass/fail output. Never mark a change done with failing
  tests, and never "fix" a test by weakening its assertion without saying so.
- New or changed UI behavior needs new or updated tests in `e2e/mock/`;
  backend-dependent behavior also in `e2e/fullstack/`.
- The mock API (`e2e/support/mock-api.ts`) mirrors the real backend's
  response shapes, not `src/types`. If the backend changes a payload, update
  the mock to match it.
- Known bugs are tests marked `test.fail(true, 'BUG: ...')`. When you fix
  one, Playwright reports it as "passed unexpectedly": remove the
  `test.fail` line in the same change.
- Prefer accessible selectors (role, label, text). Add `data-testid` only
  when an element has no accessible name.

## Repo Layout

- Pages and routing: `src/pages`, `src/App.tsx`.
- Reusable UI: `src/components`; hooks: `src/hooks`.
- Network calls: `src/services` only. Auth token helpers live in
  `src/services/api.ts` (`getStoredToken`, `storeToken`, `removeToken`).
- Cross-page state: thin Zustand stores in `src/stores`.
- Shared types: `src/types/index.ts`.
- User-facing copy: i18n keys in `src/i18n/locales/{en,uk}/*.json`.
  Add every new key to both locales.

## Backend API Contract

- The backend is the sibling repo `../food_app` (Django REST API). Both
  repos must be cloned side by side in the same parent directory.
  It is the source of truth for endpoints and payloads.
- Before implementing a backend-driven feature, read:
  1. `../food_app/docs/frontend_latest_updates_handoff.md`
  2. The matching `../food_app/docs/frontend_<feature>_guide.md`
     (index: `../food_app/docs/README.md`)
  3. `../food_app/docs/api/openapi.yaml` for exact schemas.
- Do not copy backend guides or the OpenAPI spec into this repo.
- If a guide disagrees with backend code, trust the backend code and report
  the mismatch.

## Git Commits

- Commits are authored by the repository owner only. Do not add
  `Co-Authored-By` trailers, "Generated with" lines, or any other AI
  attribution to commit messages or PR descriptions.
- Commit or push only when the user asks. Group unrelated changes into
  separate commits with short imperative subjects.

## Deployment And Config

- Cloudflare Pages only. SPA fallback is `public/_redirects`; keep it when
  touching routes.
- API base URL comes from `VITE_API_BASE_URL`
  (production: `https://backend.meal-hunter.uk/api`).
- Tailwind config must stay `tailwind.config.cjs` (package is ESM).
- Deploys happen on push to the connected branch. Never push unless asked.
