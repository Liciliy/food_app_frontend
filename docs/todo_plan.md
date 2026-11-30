# Frontend TODO plan (2026-11-14)

Plans and proposals for every item in `TODO.md` and `STRATEGIC_GOALS.md`.
Written after reading the current code. Nothing here has been implemented by
this document.

`TODO.md` is stale: many unchecked items are already built. This file gives
the real status of each item, with the place in the code, so you can tick them
off.

The backend half is in `../food_app/docs/todo_plan.md`. Items that need both
repos are planned once there or here and cross-referenced. Audit plans are in
`docs/audit/` (`FE-`, `UI-`) and `../food_app/docs/audit/` (`SEC-`, `API-`,
`AI-`).

Other agents are fixing audit items in this repo right now: FE-01 to FE-03
(401 loop, loading flag, logout clearing), FE-13 (MFA screens), the error
boundary and the statistics layout fixes. Do not rely on line numbers in
`authStore.ts`, `api.ts`, `StatisticsPage.tsx`, `AuthGuard.tsx` or the chart
files. Do not edit those areas until the fixes land.

## How to read this file

| Label | Meaning |
|---|---|
| Done | Already in the code. Where is given. |
| In progress (ID) | Covered by an audit fix being written now. No new plan. |
| Open | Not built. A plan or proposal follows. If the audit already has the plan, it is referenced and not repeated. |
| Open, reword | Not built, and the TODO text is wrong or out of date. |

Effort: S = under half a day, M = 1 to 2 days, L = more.

Terms:

- **Mock mode**: `make e2e`. Playwright with the API answered inside the
  browser by `e2e/support/mock-api.ts`.
- **Fake mode**: `make e2e-fake`. Playwright against the real backend with
  canned LLM answers. Free.
- **Real mode**: `make e2e-real`. Real OpenAI. Costs money; ask first.
- **Handoff**: the backend steps for an API change (`make api-generate`, a
  guide in `../food_app/docs/`, an entry in
  `frontend_latest_updates_handoff.md`). The backend owns them.

Required checks for every change here (`AGENTS.md`): `make check` and
`make e2e`; also `make e2e-fake` when the change touches API calls or auth.
The mock API must be updated to match the real backend. New copy needs keys in
both `src/i18n/locales/en/` and `uk/`. ESLint must stay at 0 errors. No new
dependency without the owner's yes (flagged below).

## Status overview

| # | Item (source) | Status |
|---|---|---|
| F1 | Update profile (`PUT/PATCH /auth/profile/update/`) | Open, partly built |
| F2 | Profile page shows user info | Open |
| F3 | Better error for unverified email on login | Done |
| F4 | Loading states and skeletons | Open (UI-11) |
| F5 | Toast notifications | Open |
| V1 | Audio upload to `/meals/voice/` | Done, reword (real path differs) |
| V2 | Meal type selector | Open, reword |
| V3 | Display AI-analyzed meal data | Done |
| V4 | Meal list with filtering | Open, partly built |
| V5 | Meal detail view | Open, reword (partly built) |
| V6 | Reduce max recording to 1 minute | Open |
| V7 | Press / release recording behavior | Open, reword (partly built) |
| V8 | Send recording immediately | Done |
| V9 | Auto-trim silence at the end | Open |
| V10 | Dismiss / delete within 15 minutes | Done, reword (window is 3 hours) |
| V11 | Edit within 5 minutes | Open (backend ME1 first) |
| S1 | Dashboard overview | Done |
| S2 | Daily statistics page | Done |
| S3 | Weekly statistics with daily breakdown | Done |
| S4 | Monthly statistics with trends | Done (wrong figures fixed by FE-15) |
| S5 | Line charts for calorie trends | Done |
| S6 | Pie charts for macro breakdown | Done |
| S7 | Custom date range | Open (needs backend) |
| S8 | Chart of when I ate today | Done |
| S9 | Heat map of what I ate | Open |
| S10 | Pie per day per food, by calories | Open |
| S11 | Pie charts for fat, protein, carbs per food | Open (merged with S10) |
| X1 | Session management page | Open (backend SEC-10 first) |
| X2 | Revoke a specific session | Open (merged with X1) |
| X3 | Logout from all devices | Open |
| X4 | MFA/TOTP setup and management | Done (no QR code; no change-primary control) |
| X5 | Password change | Open |
| U1 | Dark mode | Open (after UI-14) |
| U2 | PWA preparation | Open (UI-15) |
| U3 | Offline support basics | Open, defer |
| U4 | Push notification preparation | Open, defer (merged with N1) |
| U5 | Mobile-optimized navigation | Open (UI-03) |
| U6 | Animations and transitions | Done |
| Q1 | Unit tests for components | Open, reword (new dependency) |
| Q2 | Integration tests for auth flow | Done |
| Q3 | E2E tests with Playwright/Cypress | Done |
| Q4 | Error boundary components | Done |
| Q5 | Comprehensive error handling | Open; FE-09, FE-11 and error codes done; store messages still English; UI-11 open |
| D1 | Final production API on `backend.meal-hunter.uk` | Done (backend side) |
| D2 | Environment configuration | Done, one gap (FE-12) |
| D3 | Bundle splitting | Open |
| D4 | Docker setup | Open, optional, not recommended |
| D5 | CI/CD pipeline | Open, optional |
| N1 | Smart meal-recording reminders (STRATEGIC) | Open (proposal) |
| N2 | Dynamic UI configuration and presets (STRATEGIC) | Open (proposal) |
| N3 | Smart nutrition target calculation (STRATEGIC) | Open (proposal) |

Counts (51 items), updated after the audit fixes: Done 19 (X4 and Q4 added),
Open 32 (includes
partly built and reword items). The 14 checked items at the top of `TODO.md`
are not counted.

---

# Part 1: items from `TODO.md`

## Better UX

### F1 and F2. Profile editing and profile info (Open, S-M)

Verified: `src/pages/ProfilePage.tsx` shows health-context text, a voice note,
and the parsed `health_context_structured`. It does not show the user's name
or email, and cannot change them. `AuthService.updateProfile`
(`src/services/authService.ts`) calls `profile/update/` and is used only for
the health context. The `User` type in `src/types/index.ts` has `first_name`,
`last_name`, `email`.

Plan (one change, two items):

1. Add an "Account" card at the top of `ProfilePage`: email (read only),
   first name and last name (editable), save button. Use `react-hook-form` and
   `zod` as `RegisterForm.tsx` does.
2. Send only changed fields to `updateProfile`; update the user in
   `authStore` from the response.
3. Do not let the user change email yet. The backend allows an email change
   without verification (SEC-05, in the audit, not started). Show email as read
   only until SEC-05 is done.
4. Add `profile.account*` keys to both locales.
5. Handle save errors (FE-11: profile save errors are unhandled) in the same
   change; show a message next to the form.
Tests: mock mode in `e2e/mock/profile.spec.ts` (edit name, see it in the
header, error case); fullstack in `e2e/fullstack/profile-and-stats.spec.ts`.
Run: `make check`, `make e2e`, `make e2e-fake`. Needs from backend: nothing
new (endpoint exists). Risk: the profile page and `authStore` are in the area
being changed by FE-01 to FE-03; start after they land. Depends on FE-11.
Overlap: the audit decisions list asks for a per-user calorie goal (FE-15);
the goals form (N3) also goes on this page.

### F3. Better error message for unverified email on login (Done)

Evidence: `LoginForm.tsx` detects a verification error
(`isVerificationError`) and shows a resend button
(`verification.resend` keys); `authStore` has resend logic.
Weak point: detection is a string match on `'verify'` in the error text,
which breaks with translated or reworded backend messages. FE-14 (raw and
English-only errors) is the place to replace it with an error code. Tick off.

### F4. Loading states and skeletons (Open)

The plan is `UI-11` in `docs/audit/frontend_ui_ux_plan.md` (no skeleton
components exist; `grep` finds only `LoadingSpinner`). Follow it. FE-02 and
FE-09 (shared loading flag) are the logic half and must land first.

### F5. Toast notifications (Open, S-M)

Verified: no toast component or library (the string "toast" appears only in
`locales/en/meals.json`). Errors and success messages are inline per
component (`VoiceRecorder.tsx` has its own success banner and timers).
Approaches:

| Approach | Notes |
|---|---|
| A. Small own `ToastProvider` (React context, one container, `role="status"` / `aria-live`) | No dependency. About 100 lines. |
| B. Library (for example `sonner`) | Better polish. New dependency: needs the owner's yes. |

Recommendation: A. First slice: provider plus use it for save success on the
profile page and for network errors from `api.ts`. Do not migrate the recorder
banner now. Keep messages as i18n keys (FE-14). Tests: mock mode asserts the
toast text and that it disappears. Depends on FE-14 for good error text.

## Voice recording and meals

### V1. Audio upload (Done, reword)

The TODO names `/meals/voice/`. The real endpoint is
`POST /api/food/voice-inputs/upload/`: `MealService.uploadVoiceRecording` in
`src/services/mealService.ts`. Typed text uses
`POST /api/food/voice-inputs/text/` (`submitTextMeal`, text tab in
`VoiceRecorder.tsx`). Tests: `e2e/mock/voice-meal.spec.ts`,
`e2e/mock/text-meal.spec.ts`, `e2e/fullstack/meals.spec.ts`.
Known issues are in the audit (FE-05, FE-06, FE-08, UI-17).

### V2. Meal type selector (Open, reword)

The backend decides `meal_type` itself: from the LLM and from time extraction
(`_process_text_submission`, `meal_type_determination` log event). The upload
and text endpoints accept no `meal_type`. A selector before recording would
need a backend change and adds a step to a flow that is built to be one tap.
Suggested rewording: "Let the user correct the meal type after logging."
That is the backend item ME1 (PATCH `meal_type`), then a small dropdown in the
meal detail card. Do it with V11. Question: do you want a selector before
recording at all? Recommendation: no.

### V3. Display AI-analyzed meal data (Done)

Evidence: `MealCard.tsx` (calories, macros, items), `MicronutrientsSection.tsx`,
`DayTimeline.tsx` detail card, `MealHistoryList.tsx`. UI problems (raw values,
debug line `consumed_at_raw`, 10 px text) are UI-13 and UI-10.

### V4. Meal list with filtering (Open, partly built, M)

Built: `RecentMeals.tsx` (last meals on the dashboard) and `MealHistoryList.tsx`
(meals of one day, shown only on the daily statistics view,
`StatisticsPage.tsx`). `MealService.getMeals(params)` exists in the service
and the store, but no screen offers a list across days with filters. Not
verified: which filter parameters the backend list endpoint accepts
(`views/filters.py` in the backend has them; read it first).
Plan:

1. Backend first: the list endpoint is unbounded and has N+1 queries
   (API-11). Add pagination there. Handoff steps.
2. New page `/meals` (route in `App.tsx`, protected like the others) with a
   filter bar (date range, meal type, text search if the backend supports it),
   a paged list of `MealCard`, and "load more".
3. State in the URL query string so refresh and back work.
4. Link from the dashboard "Recent meals" title.
Effort: M. Tests: mock mode filters; fullstack list after seeding
(`manage.py seed_e2e_data` gives about 5 weeks of meals). Depends on API-11,
FE-09, FE-10 (stale responses overwrite newer ones), and U5 (navigation, so
the page is reachable on phones).
Overlap: S7 (custom date range) uses the same filter bar.

### V5. Meal detail view (Open, reword, S)

Built in part: the timeline detail card in `DayTimeline.tsx` and the
expandable `MealCard`. `MealService.getMealById` exists, but no route uses it.
Question: do you need a shareable `/meals/:id` page? Recommendation: only as
part of V4/V11 (the edit form needs a home). First slice: a `/meals/:id` page
that renders `MealCard` (full) plus delete (V10) and, later, edit (V11).
Fixes the phone problem where the timeline detail card is clipped (UI-02).

### V6. Reduce max recording to 1 minute (Open, S)

Verified: `MAX_RECORDING_DURATION = 5 * 60` in `src/hooks/useVoiceRecorder.ts`
and a second `const maxDuration = 5 * 60` in `VoiceRecorder.tsx`, and the
help text key `voiceRecorder.maxDuration`.
Steps: one exported constant in the hook (60 s), import it in the component
(remove the duplicate), update the progress bar and the text in both locales,
update tests that assume 5 minutes. Show a warning at 50 s.
Why it matters: the backend has no audio size cap (API-04) and Whisper cost
grows with duration; a client limit alone is not enough, the backend cap must
exist too. Question: 60 s for hold and toggle, and for the profile voice note
(`ProfilePage` uses the same hook)? Recommendation: keep the profile note at a
longer limit; make the limit a parameter of the hook.
Depends on FE-05 and FE-06 (recorder cleanup, in the audit) if you want to
avoid merge conflicts in `useVoiceRecorder.ts`.

### V7. Press and release behavior (Open, reword)

The TODO text is ambiguous. Current behavior (`VoiceRecorder.tsx`
`handlePressStart/End`): hold the button more than 300 ms and release to stop
("hold" mode); a quick tap starts "toggle" mode, which stops on a second tap
or after 3 seconds of silence once speech started (`SILENCE_DURATION` in
`useVoiceRecorder.ts`). So "tap, then stop by silence or tap" is built.
What is not built is silence stop in hold mode (silence detection runs in
toggle mode only), which is probably not wanted.
Question for the owner: write the intended behavior in one sentence. If it is
what exists now, tick it off. Known bugs in this flow: FE-05, FE-06, UI-17
(touch safeguards); fix those, not this.

### V8. Send recording immediately (Done)

Evidence: the auto-submit `useEffect` in `VoiceRecorder.tsx` (calls
`uploadVoiceRecording` as soon as `audioBlob` exists; a manual upload button
remains as a fallback after failure). Issue: FE-08 (a retry after a timeout
can create a duplicate meal).

### V9. Auto-trim silence at the end (Open, S-M)

Now the toggle mode stops after 3 seconds of silence and keeps those seconds
in the file (`useVoiceRecorder.ts`).
Approaches:

| Approach | Notes |
|---|---|
| A. Shorter silence window (for example 1.5 s) and a quiet-start check | One constant. Not real trimming but removes most of the tail. Risk: cuts people who pause mid-sentence. |
| B. Trim in the browser: decode with Web Audio, cut the tail, re-encode to WAV | Real trim. WAV files are large (limit and upload time); more code. |
| C. Trim on the server with ffmpeg | New system dependency on the VM. Backend work. |
| D. Record in short chunks and drop trailing silent chunks | `MediaRecorder` timeslice; trailing chunks of a compressed stream cut cleanly only on chunk bounds. Medium complexity. |

Recommendation: A now. The saving is a few seconds of Whisper time per meal
(billed by duration; no price invented). Revisit B only if users complain.
Question: is the delay after you stop talking the real issue (speed), or
cost? Tests: the e2e support file `e2e/.generated/tone-then-silence.wav`
already exists for silence tests.

### V10. Dismiss or delete a meal (Done, reword)

The TODO says 15 minutes. The real window is 3 hours in both repos.
Evidence: `DELETE_WINDOW_SECONDS = 3 * 60 * 60` and `canDeleteMeal` in
`DayTimeline.tsx`; `MealService.deleteMeal` calls
`DELETE /api/food/meals/{id}/delete/`; backend
`MEAL_DELETE_WINDOW_SECONDS = 10800` in `food_logging/constants.py`. The
5-second Undo button after logging (`REVERT_BUTTON_DISPLAY_SECONDS` in
`VoiceRecorder.tsx`) calls `revertMeal`; the backend revert window is 20
seconds. Tests: `e2e/mock/timeline-delete.spec.ts`.
Issue: the client computes the window from a UTC "now" (FE-04); fix there.
Tick off with the reworded text, and decide whether 3 hours is what you want
(question carried from backend ME1).

### V11. Edit a meal in the first minutes (Open, L with backend)

Backend does not have edit yet: see ME1 in `../food_app/docs/todo_plan.md`
(PATCH endpoints, edit window, edit log). Frontend plan, after ME1 ships:

1. `MealService.updateMeal(id, patch)` and `updateFoodItem(mealId, itemId,
   patch)`.
2. An edit mode in the meal detail (V5): editable item rows (name, quantity,
   unit, calories, protein, carbs, fat), a meal type dropdown, a time field.
   Totals recalculate on the server; update the store from the response.
3. Show an "edited" badge from `is_user_edited`.
4. Disable edit and show the reason once the window passed (the backend sends
   400; also compute it locally from `created_at`).
5. Update `e2e/support/mock-api.ts` to mirror the real PATCH shapes.
Tests: mock mode (edit, validation error, window expired); fullstack
(edit then totals change). Run: `make check`, `make e2e`, `make e2e-fake`.
No paid calls. Needs the same window decision as backend ME1.
Depends on: backend ME1, V5, F5 (toasts), U5.

## Statistics and analytics

### S1 to S6, S8. Built features (Done)

| Item | Evidence |
|---|---|
| Dashboard overview (today, week) | `DashboardPage.tsx`, `components/meals/DashboardStats.tsx`; backend `GET /food/meals/dashboard/` |
| Daily statistics | `StatisticsPage.tsx` period `'day'`; `getDailyStats`; `MealTypeBreakdown`, `MealHistoryList` |
| Weekly with daily breakdown | period `'week'`; `WeeklyCalorieTrend`, `WeekdayComparison`, `MealPatternChart` |
| Monthly with trends | period `'month'`; `getMonthlyStats`. Figures are wrong in places: FE-15 |
| Line charts for calorie trends | `charts/WeeklyCalorieTrend.tsx`, `DailyNutritionChart.tsx` (Recharts; whether each is a line or a bar chart was not verified, check before ticking if it matters) |
| Pie chart for macros | `charts/MacroDistributionChart.tsx` |
| Chart of when I ate today | `meals/DayTimeline.tsx` (vertical time ruler with meals), and `MealPatternChart` for the week |
Chart problems (future days drawn as zero, missing target line, sideways
scroll) are UI-01, UI-12, UI-20 and the statistics layout fixes in progress.

### S7. Custom date range (Open, M)

Backend stats exist only for one day, one ISO week or one month
(`stats/daily|weekly|monthly`). A range needs a backend endpoint
(`stats/range/?start=&end=`, with a cap on length and time zone handling from
API-01), plus a range picker. Recommendation: do not build until the
filter bar of V4 exists; reuse it. First slice: a "last 7 / 30 / 90 days"
preset row, which needs the same backend endpoint. Handoff steps in backend.
Overlap: V4. Depends on API-01, API-12 (averages divide by the full period).

### S9, S10, S11. Food charts (Open, M)

One group. Data: the daily stats response already returns `meals`, each with
nested `items` (backend `daily_stats` returns `MealSerializer(meals)`), and the
`Meal` type has `items?: FoodItem[]`. So the daily pie needs no backend change.
For a multi-day heat map the weekly and monthly responses were not verified to
include items; likely a backend addition (an endpoint that returns per-food
totals for a period).

Proposal:

| Chart | Data | Notes |
|---|---|---|
| Pie per day, slice = food item, size = calories | `dailyStats.meals[].items[].calories_total` | Group items with the same `name_in_english`; cap at 8 slices plus "other". |
| Same for fat, protein, carbs | `protein_grams`, `carbs_grams`, `fat_grams` | One component with a metric switch (a toggle), not four charts. |
| Heat map of what I ate over a period | Needs per-food counts per day | Rows = top foods, columns = days. Recharts has no heat map; draw a CSS grid with colour steps. Backend endpoint first. |

Recommendation: ship the daily pie with the metric switch first (S, frontend
only), place it on the statistics daily view. Follow `STRATEGIC`-style
caution about colour: use the shared tokens from UI-14 and check contrast
(UI-16). Heat map later, after a backend `stats/foods/` endpoint exists.
Tests: mock mode with items in `e2e/support/mock-data.ts`. Needs i18n keys.
Beware: `StatisticsPage.tsx` is over the 600 line limit (UI-19); put new charts
in `src/components/charts/` and do not grow the page.

## Security features

### X1, X2. Session list and revoke (Open, M, backend first)

Backend routes exist: `GET /api/auth/tokens/` and `DELETE /api/auth/tokens/{id}/`
(`UserTokenViewSet`). But SEC-10 (reported, not verified) says the list does not
expose an id the delete accepts, and the device name fields do not exist on the
model. So the backend must be fixed or rebuilt first; planning the UI before
that is wasted.
After the backend: a "Sessions" card on the profile page: list (device, last
used, "this device" marker), a revoke button per row with confirm, and the
effect on a revoked current session handled by the 401 flow (FE-01). Tests:
mock mode plus fullstack. Depends on SEC-10, SEC-04 (token expiry),
FE-01. Needs: the account area from F1.

### X3. Logout from all devices (Open, S)

Backend `POST /api/auth/logout-all/` exists (`logout_all_devices`). The
frontend has no call. Steps: `AuthService.logoutAll()`, a button in the
profile "Security" card with a confirm dialog, then clear local state the same
way a normal logout does (FE-03 is changing that; reuse its reset function).
Tests: mock mode. Depends on FE-01, FE-03. Overlap: X1 (put both in one
Security card).

### X4. MFA/TOTP (Done, two leftovers)

Done by the audit fixes: a code step at login (`MfaCodeForm.tsx`) and a
"Two-factor authentication" card on the profile page
(`src/components/profile/TwoFactorSection.tsx`) that enables and disables the
email and authenticator-app methods and shows and regenerates backup codes.
Tests: `e2e/mock/mfa-login.spec.ts`, `mfa-enrolment.spec.ts`, and
`e2e/fullstack/account-security.spec.ts`. Safe to tick off.

Leftovers:

1. No QR code for the authenticator app: the secret and `otpauth://` link
   are shown as copyable text. A QR code needs a new dependency (for example
   `qrcode.react`); the owner has to approve it.
2. No "change primary method" control. The backend supports it; it matters
   only for users with both methods enabled.

### X5. Password change (Open, S)

Backend `POST /api/auth/password/change/` exists
(`CustomPasswordChangeView` in `authentication/urls.py`). The frontend has no
call. SEC-04 says tokens survive a password change; the backend decision on
that (revoke other sessions) changes what the UI says. Steps:
`AuthService.changePassword`, a form in the Security card (old, new, repeat;
`zod` rules same as registration), success toast (F5), and handle "other
sessions were signed out" if the backend does that. Tests: mock mode. Depends
on SEC-04 and, for the page, F1. Password reset screens are FE-13 (in
progress), not this item.

Update after the audit fixes: SEC-04 is done. The backend now revokes all
tokens on a password change and returns a new `token` and `expiry` in the
response, so the form must store that token (`storeToken`) or the next
request returns 401. Password reset (FE-13) is done, so the reset password
rules and the show/hide control in `ResetPasswordPage.tsx` can be reused.

## UI/UX improvements

### U1. Dark mode (Open, M, after tokens)

Verified: no `dark:` classes anywhere in `src`. UI-14 (no design tokens;
colours written as hex per chart) blocks it: dark mode on top of scattered
colours multiplies the bugs.
Approaches:

| Approach | Notes |
|---|---|
| A. Tailwind `darkMode: 'class'` with `dark:` variants on every component | Lots of edits; easy to miss spots. |
| B. CSS variables for semantic colours (surface, text, border, brand, chart colours) defined in `index.css`, Tailwind maps to them; dark values redefine the variables | One place to change; charts read the same variables. Same work as UI-14's token step. |

Recommendation: B, done as the second half of the UI-14 token work: (1) tokens
and replace hard-coded colours, (2) dark values plus a toggle (system default,
manual override stored in `localStorage` in a try/catch). Add `color-scheme`
and `theme-color` (UI-15). Check contrast in both themes (UI-16). Tests: a
mock mode test that the toggle changes `data-theme`, and one screenshot check
at phone width. Effort M after UI-14. Question: system-following only, or a
manual switch too? Recommendation: both.
Overlap: UI-14, UI-15, UI-16. No backend need.

### U2. PWA preparation (Open, S for the first slice)

Plan is UI-15: `manifest.webmanifest`, `theme-color`, `apple-touch-icon`,
icons (192, 512, maskable), `viewport-fit=cover`. Verified `public/` holds only
`favicon.svg`, `vite.svg`, `_redirects`. Keep `_redirects` (SPA fallback).
No service worker in this slice. A service worker is needed only for offline or
push (U3, U4). Needs the owner for the product name and icon art (UI-14 asks
"Food Tracker" vs "Meal Hunter").

### U3. Offline support basics (Open, defer)

Value is low today: meal analysis needs the network and the server is the
source of truth. A narrow useful slice would be: keep a recorded clip when the
upload fails and retry later (IndexedDB), which also helps FE-08. That needs a
service worker or a retry queue and a way to avoid duplicate meals (an
idempotency key; backend API-06). Recommendation: do not start; revisit after
API-06 and U2. Question: is "log a meal with no signal" a real need?

### U4. Push notification preparation (Open, defer; merged with N1)

Web push needs a service worker, a VAPID key and a backend job (see backend
R3). iOS supports it only for installed web apps. Recommendation: email first
(backend R3), then push. The only frontend preparation worth doing now is U2.

### U5. Mobile-optimized navigation (Open, M)

Plan is UI-03: an `AppShell` with a bottom tab bar (Today, Statistics,
Profile) on phones, a user menu with language and sign out, and the shorter
phone dashboard. This also gives a home for V4's `/meals` link and the new
Security card. Follow the audit; do it after the statistics layout fixes now in
progress, since both touch the same pages.

### U6. Animations and transitions (Done)

`transition` and `animate-` classes are used in about 20 files (buttons, cards,
spinners). The `prefers-reduced-motion` rule (UI-18) is now in
`src/index.css`, with a test in `e2e/mock/ui-polish.spec.ts`. Safe to tick
off.

## Testing and quality

### Q1. Unit tests for components (Open, reword)

Verified: no unit test runner (`package.json` has Playwright only; no Vitest or
Jest). Playwright already covers every flow on desktop and a phone viewport.
Adding Vitest plus Testing Library is a new set of dev dependencies: needs the
owner's yes.
Recommendation: reword to "unit tests for pure logic". The worthwhile targets
are small: date and week helpers (`getWeekString`, `getMonthString` in
`StatisticsPage.tsx`, and FE-07 month navigation bug), `src/utils/index.ts`
formatters, and the store reducers. Do this only if a bug in those recurs;
otherwise skip. If approved: Vitest (works with Vite), `make test-unit` target,
add to the mandatory matrix in `AGENTS.md`. Question: do you want this?

### Q2. Integration tests for auth flow (Done)

Evidence: `e2e/mock/auth.spec.ts` (register, login, verify, resend, errors) and
`e2e/fullstack/auth.spec.ts` (real backend). Known bugs are tests marked
`test.fail(true, 'BUG: ...')` per `e2e/README.md`.

### Q3. E2E tests (Done)

Evidence: Playwright, `playwright.config.ts`, `e2e/mock/*.spec.ts` (10 files),
`e2e/fullstack/*.spec.ts` (4 files), `e2e/README.md`; make targets `e2e`,
`e2e-fake`, `e2e-real`, `e2e-ui`. Cypress was not chosen; remove it from the
wording.

### Q4. Error boundary (Done)

Done by the audit fixes: `src/components/common/ErrorBoundary.tsx` and
`ErrorFallback.tsx`. A page-level boundary with a reload button wraps the app
in `src/main.tsx`, and widget boundaries with "Try again" wrap the timeline
and each chart on the dashboard and statistics pages. Test:
`e2e/mock/error-boundary.spec.ts`. Safe to tick off.

### Q5. Comprehensive error handling (Open)

Split across audit items: FE-09 (one shared error flag), FE-14 (raw and
English-only messages; use error codes), UI-11 (no error states), FE-11
(profile save errors), FE-10 (stale responses). Suggested order inside that
work: FE-09, then FE-14 with F5 toasts, then UI-11. No new plan. Reword the
TODO to "Done when every request failure shows a translated message in the
place the user was looking at", and add a mock-mode test per page for a 500
and for a 503 (the backend will return 503 for OpenAI outages, AI-08).

## Deployment

### D1. Production API on `backend.meal-hunter.uk` (Done)

The backend repo's instructions and docs state production is deployed at
`https://backend.meal-hunter.uk` (Nginx, Gunicorn, MySQL;
`docs/deployment/` in the backend), and its TODO records outages on
2026-10-06 and 2026-10-11 on that deployment. I did not open the live site.
Tick off.

### D2. Environment configuration (Done, one gap)

Evidence: `.env.example`, `.env.development`, `.env.production` exist;
`src/services/api.ts` reads `VITE_API_BASE_URL`. Gap: `.env.production`
contains no `VITE_API_BASE_URL` line (only `VITE_DEBUG`), and `api.ts` falls
back to `http://localhost:8000/api`. Production works only if the Cloudflare
Pages project sets that variable. I could not check the dashboard (not
verified). This is FE-12; fix by failing the build when the variable is
missing in production mode (`vite.config.ts` check) and by adding the value to
`.env.production`.

### D3. Bundle splitting (Open, S-M)

Verified: `src/App.tsx` imports all pages directly; no `React.lazy` or
`Suspense` anywhere; `vite.config.ts` has only the React plugin, no
`manualChunks`. Plan as in the TODO, in this order:

1. `React.lazy` for `StatisticsPage` and `ProfilePage` in `App.tsx`, wrapped in
   `Suspense` with `LoadingSpinner` as fallback. Keep `AuthPage` and
   `DashboardPage` eager (first screens).
2. `build.rollupOptions.output.manualChunks` for `recharts`, `react`/
   `react-dom`/`react-router-dom`, and `i18next` family.
3. The dashboard also uses Recharts, so the chart chunk still loads on the
   first visit. Lazy-load the dashboard charts too (a `ChartsSection`
   component behind `lazy`) or accept the chunk.
4. Check deep-link refresh with `public/_redirects` and a lazy route.
Done when: `make build` shows no chunk-size warning and all routes load.
Tests: `make check`, `make e2e` (the layout specs hit every route); add a
mock-mode test that opens `/statistics` directly. Combine with FE-16
(Vite 4 is past end of life; upgrading Vite changes the config format little
but test it separately). Risk: a failed chunk load after a new deploy
(old tab, new hashes); add an error boundary reload (Q4 covers it).

### D4. Docker setup (Open, optional, not recommended)

The app is static files on Cloudflare Pages. Docker would add nothing to the
deploy and little to development (`make` targets and `npm` already work). The
backend has its own deploy. Recommendation: remove the item. Exception: a
container only if you want to run `make e2e-fake` (needs both repos and
Python) in a clean machine; CI (D5) can do that with two checkouts instead.

### D5. CI/CD pipeline (Open, optional, S-M)

Cloudflare Pages already builds and deploys on push. What is missing is a
check before merge. Proposal:

| Job | Runs | Cost |
|---|---|---|
| `make check` (tsc, ESLint, build) | every push and pull request | free |
| `make e2e` (mock mode, Playwright) | every pull request | free |
| `make e2e-fake` (needs the backend repo checked out beside it) | on demand or nightly | free, needs both repos and Python |
| `make e2e-real` | never in CI | costs money |
Recommendation: GitHub Actions (if the repo is on GitHub; not verified) with
the first two jobs. Cache `node_modules` and Playwright's Chromium. Questions:
where is the repo hosted, and are free CI minutes enough? Cloudflare's own
build must keep working with `npm run build`.

---

# Part 2: strategic goals (proposals)

## N1. Smart meal-recording reminders

Value: the app nudges the user at the times they usually eat, so fewer meals go
unlogged. Merged with U4 (push) and backend R3 (notifications).

Approaches:

| Approach | Needs | Cost |
|---|---|---|
| A. Fixed reminder times the user sets | Settings screen, a backend job | none |
| B. Learned times from history: the backend computes each user's usual meal hours from `Meal.consumed_at` in their time zone (API-01) | Backend job | none (no LLM, a query) |
| C. Local notifications only (browser tab open) | Notification API | none; unreliable when the app is closed |
| D. Web push | Service worker, VAPID, backend | none; iOS only for installed apps |

Recommendation: A, then B, delivered by email first (backend R3) and by push
later (D). Learned times need no LLM, so the per-user cost is zero; emails per
user per day equal the enabled reminders (at most 4 if all meal slots are on).
Smallest slice: a "Reminders" card on the profile page with 3 optional times
and an on/off switch, stored through the backend `NotificationPreference`
(backend R3). The frontend only needs the form and the permission flow.
Needs from the backend: preferences endpoints, the stored time zone (API-01),
a scheduler job. Questions: email or push first? Quiet hours? Is an opt-in
default acceptable? Depends on U2 for push; on F1/F5 for the settings UI.

## N2. Dynamic UI configuration and presets

Value: a new user sees a calm screen; a power user sees every chart. The
interface fits the person, and phones are not overloaded (UI-03 shows the
phone dashboard is eight screens long).

Approaches:

| Approach | Effort | Notes |
|---|---|---|
| A. Three fixed presets (Light, Medium, Overloaded) that show or hide dashboard sections | M | Needs the dashboard split into named widgets. Preset stored per user. |
| B. A. plus individual toggles for each widget | M-L | Settings page with a checklist. |
| C. Drag and drop layout | L | Needs a library (for example `react-grid-layout`, new dependency; owner's yes), touch handling, saved layouts, and breaks on phones. |
| D. Intro questionnaire that picks a preset | S on top of A | Two or three questions at first login. |

Recommendation: A, then D, then B. Do not build C unless users ask; on phones a
fixed order beats free placement.
Smallest first slice: refactor `DashboardPage.tsx` into widget components with
a registry (id, component, visible in preset), implement `Light` (recorder,
today totals, today's meals) and `Medium` (adds charts) and `Overloaded` (all
current content), and store the choice. Storage: start with `localStorage`
(try/catch) so no backend is needed; move to a backend `ui_preferences` JSON
field on the user so it follows the person across devices (small backend
change with handoff steps). Tests: mock mode per preset; phone layout check.
Cost: none (no LLM). Questions: sync across devices from day one? Is the
questionnaire worth a screen at registration?
Depends on U5 (AppShell and the phone dashboard order), UI-14 (tokens), UI-19
(file splits). Do it after those, or the widget refactor fights them.

## N3. Smart nutrition target calculation (merged with backend R1)

Value: the user sees what is left to eat today (calories, fat, carbs, protein)
and gets norms that fit their body and goal, not a fixed 2,000 kcal.

Verified today: `CalorieGoalProgress` takes `dailyGoal = 2000` by default and
`StatisticsPage` passes the literal `2000`. There is no user field for goals,
weight, activity or goal type on the backend.

Approaches (the backend plan R1 has the details):

| Approach | Notes |
|---|---|
| A. Manual goals form (calories, protein, carbs, fat) | Simple. Solves the hard-coded value. |
| B. Questionnaire (weight, height, age, activity, goal) and a standard formula in code | Deterministic, explainable. Optional LLM sentence to explain. |
| C. LLM calculates the norms from the questionnaire | Less predictable for health numbers; harder to test. Only with a formula check and a disclaimer. |

Recommendation: A first, then B. For voice input of weight, reuse the pattern
of the existing health-context voice note
(`ProfilePage` plus `POST /auth/profile/health-context/voice/`).
Smallest useful slice (frontend part): a "Remaining today" card on the
dashboard computed in the browser from `dailyStats` totals and the goals from
the profile (`remaining = goal - eaten`, never below zero; show "over by" in
a neutral colour), plus a goals form on the profile page. Backend part: goal
fields on the user and in the profile and dashboard responses (R1 slice).
Then the onboarding questionnaire after registration, skippable.
Running cost: A none. B none. LLM voice parsing of a spoken goal or weight is
1 call per submission; an LLM explanation is 1 call per recalculation. The
original idea of dynamic daily recalculation by LLM would be 1 call per user
per day at least; not recommended at first.
Needs from the backend: goals fields, profile endpoint changes, a weight entry
(backend R9) for B. Handoff steps in the backend.
Questions: show goals for micronutrients too (the report job already has
`NUTRIENT_TARGETS`)? Medical wording: how strong should the disclaimer be?
Which goal types (lose, maintain, gain) at launch?
Depends on F1 (account area) and on the backend. Decision already open in the
audit README: a per-user calorie goal (FE-15).

---

## Suggested order of work

| Order | Item | Effort | Why now |
|---|---|---|---|
| 1 | Let the audit fixes land (FE-01 to FE-03, FE-13, error boundary Q4, statistics layout) | n/a | They change the files most items below touch. |
| 2 | D2 fix (FE-12: fail the build without the API URL) | S | A silent production misconfiguration risk. |
| 3 | V6 recording limit 60 s, V9 option A | S | Cuts cost and wait; tiny diffs. Pair with backend API-04. |
| 4 | U5 AppShell and phone navigation (UI-03), U2 manifest (UI-15) | M | Biggest phone-experience gain; gives homes for later screens. |
| 5 | F1/F2 account card, X3 logout all, X5 password change (one Security and Account area) | M | Backend endpoints exist; mostly forms. |
| 6 | F5 toasts with Q5 error handling (FE-09, FE-14, UI-11, F4) | M | Needed by every later feature for feedback. |
| 7 | D3 bundle splitting | S-M | Easy win; do before adding more charts. |
| 8 | S10/S11 daily food pie | S | Frontend-only; data already in the daily response. |
| 9 | N3 slice: goals form and "remaining today" (with backend R1) | M | Removes the hard-coded 2,000 kcal; unlocks goals in reports. |
| 10 | V4 meal list page (after API-11), S7 date range | M | Needs backend pagination first. |
| 11 | V5, V2, V11 meal detail and editing (after backend ME1) | L | Highest product value; needs the backend. |
| 12 | U1 dark mode (after UI-14 tokens) | M | Only after the colour tokens exist. |
| 13 | D5 CI for `make check` and `make e2e` | S-M | Protects all of the above. Can move earlier if you often forget runs. |
| 14 | N1 reminders (with backend R3), N2 presets, X1/X2 sessions (after SEC-10) | M-L each | Product bets; decide by user feedback. |
| 15 | Q1, U3, U4, D4 | n/a | Defer or drop (see each section). |

## Items that look done: safe to tick off in `TODO.md`

| Item | Evidence |
|---|---|
| Better error messages for unverified email on login | `src/components/auth/LoginForm.tsx` (`isVerificationError`, resend button), `authStore.ts` |
| Audio upload (path in TODO is outdated) | `MealService.uploadVoiceRecording` to `POST /food/voice-inputs/upload/`; `e2e/mock/voice-meal.spec.ts` |
| Display AI-analyzed meal data | `MealCard.tsx`, `MicronutrientsSection.tsx`, `DayTimeline.tsx` |
| Send recording right after it ends | auto-submit `useEffect` in `VoiceRecorder.tsx` |
| Dismiss/delete processed record (window is 3 hours, not 15 minutes) | `DayTimeline.tsx` (`DELETE_WINDOW_SECONDS`, `canDeleteMeal`), `MealService.deleteMeal`; backend `MEAL_DELETE_WINDOW_SECONDS`; `e2e/mock/timeline-delete.spec.ts` |
| Undo right after logging (not on the TODO list, same area) | `VoiceRecorder.tsx` `handleRevert`, `MealService.revertMeal` |
| Dashboard overview | `DashboardPage.tsx`, `DashboardStats.tsx` |
| Daily, weekly, monthly statistics | `StatisticsPage.tsx` periods `day`, `week`, `month` |
| Line charts for calorie trends | `charts/WeeklyCalorieTrend.tsx`, `DailyNutritionChart.tsx` (line vs bar not verified) |
| Pie charts for macro breakdown | `charts/MacroDistributionChart.tsx` |
| Chart of when I ate today | `meals/DayTimeline.tsx`, `charts/MealPatternChart.tsx` |
| Animations and transitions (basic) | transition and animate classes in about 20 files; reduced-motion is UI-18 |
| Integration tests for auth flow | `e2e/mock/auth.spec.ts`, `e2e/fullstack/auth.spec.ts` |
| E2E tests | `playwright.config.ts`, `e2e/`, `make e2e`, `make e2e-fake` |
| Final production API deployment | Backend docs and instructions name `https://backend.meal-hunter.uk` as live (not checked from here) |
| Environment configuration | `.env.example`, `.env.development`, `.env.production` (see D2 for the gap) |

After the audit work lands also tick: MFA/TOTP (SEC-01, FE-13) and Error
boundary components (FE-16 list).
