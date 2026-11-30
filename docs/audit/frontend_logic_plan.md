# Frontend Plan: Auth Flow, State, Recorder, Data Loading

Part of the 2026-11-14 audit. The index, evidence labels, and suggested order
of work are in `../../../food_app/docs/audit/README.md`.

Scope: `src/services/`, `src/stores/`, `src/hooks/`, the logic in pages and
components, and build configuration. Layout and visual issues are in
[frontend_ui_ux_plan.md](frontend_ui_ux_plan.md).

`make lint` passes: `tsc -b` is clean and ESLint reports 0 errors and 3
hook-dependency warnings. Two of them, in `useVoiceRecorder.ts`, are the
stale-callback problem described in FE-06.

## Summary

| ID | Severity | Problem | Evidence |
|---|---|---|---|
| FE-01 | High | A 401 mid-session causes an endless redirect loop | Reproduced |
| FE-02 | High | A shared loading flag unmounts the whole page | Reproduced (duplicate requests) |
| FE-03 | High | Meal data is not cleared on logout | Confirmed in code |
| FE-04 | High | "Today" comes from the server's UTC date; delete window mismatch | Confirmed in code |
| FE-05 | High | Press-and-hold can leave the microphone recording | Confirmed in code, not run |
| FE-06 | High | The recorder never cleans up; a cancelled recording can upload | Confirmed in code, not run |
| FE-07 | Medium | Month navigation skips months | Reproduced |
| FE-08 | Medium | A timeout followed by retry can create duplicate meals | Reported |
| FE-09 | Medium | One shared error and loading flag for all meal requests | Confirmed in code |
| FE-10 | Medium | Slow responses can overwrite newer ones | Reported |
| FE-11 | Medium | Profile save errors are unhandled | Reported |
| FE-12 | Medium | A production build silently points at localhost | Confirmed in code |
| FE-13 | Medium | No MFA or password-reset screens | Confirmed |
| FE-14 | Medium | Raw and English-only error messages | Reported |
| FE-15 | Medium | The monthly view shows wrong figures | Confirmed in code |
| FE-16 | Low | Dependency and build clean-up | Reported |
| FE-17 | Low | Smaller items | Reported |

Checked and found sound: the `Token` authorization header matches Knox; the
statistics page builds dates and ISO weeks from local calendar parts; the
logger does not print tokens and is off in production; logout clears auth
state even when the server call fails; `public/_redirects` is a correct SPA
fallback.

One reviewer claim was tested and dropped: route changes do not re-run the
auth check (no `/auth/profile/` request is sent on in-app navigation).

---

## FE-01: A 401 mid-session causes an endless redirect loop (High)

**Where**: `src/services/api.ts:96-100`, `src/stores/authStore.ts:303-309`
and `:338-343`, `src/App.tsx` (the `/auth` route).

**What happens**

1. A request returns 401. The interceptor removes `food_app_auth_token` and
   sets `window.location.href = '/auth'`.
2. The persisted Zustand entry `food-app-auth` still says
   `isAuthenticated: true`, so `/auth` redirects to `/dashboard`.
3. `initializeAuth` finds no token and returns early without clearing
   `isAuthenticated`.
4. The dashboard sends requests with no token. They return 401. Go to 1.

**Reproduced**: with the data endpoints answering 401, the page made 69
navigations between `/auth` and `/dashboard` in 8 seconds and ended with
`token: null` and `isAuthenticated: true` in storage.

**When users hit it**: the token lasts 10 hours. Anyone who leaves a tab
open past that and then clicks something gets the loop, and so does anyone
logged out from another device. The only way out is clearing site data.

**Why the existing test passes**: `e2e/mock/auth.spec.ts` expires the token
and then reloads the page, which goes through `initializeAuth`'s `catch`
block and clears the state. Also, the mock API checks the token only on
`/auth/profile/`; the real backend rejects every request.

**Fix plan**

1. Add `forceLogout()` to the auth store: remove the token, set `user`,
   `token`, and `isAuthenticated` to empty, and reset the meal store (FE-03).
2. Call it from the 401 interceptor. Skip the redirect when the failed
   request was a login or registration call, and when already on `/auth`.
3. In `initializeAuth`, the no-token branch must also clear `user`, `token`,
   and `isAuthenticated`.
4. Keep the token in one place. Persist only the token (or nothing) from the
   store; do not persist `user`, which contains the health context.
5. Add a `storage` event listener so logging out in one tab logs out the
   others.

**Tests**

- Make the mock API reject every authenticated endpoint when the token is
  invalid (`requireAuth` on all handlers), so it matches the backend.
- New mock test: sign in, expire the token, click the Statistics link,
  expect the login form and exactly one navigation to `/auth`.

---

## FE-02: A shared loading flag unmounts the whole page (High)

**Where**: `src/components/auth/AuthGuard.tsx:22-41`, `authStore.ts`
(`isLoading` is set by `initializeAuth`, `logout`, `updateProfile`, and
`uploadHealthContextVoice`).

**What happens**: `AuthGuard` replaces its children with a spinner whenever
the store's `isLoading` is true.

- At start-up the dashboard mounts (persisted state says authenticated),
  starts its requests, is unmounted while the token is validated, then
  mounts again and repeats every request. Measured in the dev server: each
  dashboard endpoint was called 4 times and `/auth/profile/` twice. React's
  dev-mode double effects account for half of that, so expect 2 calls each
  in a production build.
- On the profile page, pressing Save unmounts the form. If the save fails,
  the page remounts from stored data and the typed text is gone. An
  in-progress voice note is lost the same way.

**Fix plan**

1. Add `isInitializing` to the auth store, true only during the first token
   validation. `AuthGuard` shows the spinner for that flag alone.
2. Start in the initializing state when a token exists, so children do not
   mount before validation finishes.
3. Give `updateProfile`, `uploadHealthContextVoice`, and `logout` their own
   flags (`isSavingProfile`, and so on) used by the buttons that trigger
   them.
4. Run `initializeAuth` once at the app root rather than in each guard.

**Tests**: a mock test that counts requests to `/food/meals/dashboard/`
after sign-in (expect 1 in a production preview, 2 in dev); a profile test
where the save fails and the typed text is still in the field.

---

## FE-03: Meal data is not cleared on logout (High)

**Where**: `src/stores/mealStore.ts` (there is `resetUploadState` at `:485`
but no full reset), `authStore.ts:203-224`.

**What happens**: logout clears only the auth store. Meals, stats, and
dashboard data stay in memory. When another user signs in on the same
browser, the first user's timeline and meals are shown until the new
requests finish. If a request fails, they stay. A request already in flight
at logout also writes its result into the store afterwards.

**Fix plan**: add `reset()` to the meal store that restores the initial
state, and call it from `logout`, `forceLogout`, and a successful login.
Keep a session counter in the store; each fetch notes the counter when it
starts and discards its result if the counter changed.

**Tests**: sign in as user A, sign out, delay user B's requests, sign in as
B, and assert none of A's meal descriptions are visible.

---

## FE-04: "Today" comes from the server's UTC date (High)

**Where**: `src/services/mealService.ts` (`getDailyStats`, `getWeeklyStats`,
`getMonthlyStats`, `getDashboardOverview`, `getMeals` called without dates
from `DashboardPage` and `RecentMeals`), `src/components/meals/DayTimeline.tsx:126-131`.

**What happens**

- The dashboard does not send a date, so the backend uses its own UTC date.
  The statistics page does send local dates, so the two pages can disagree
  about "today". The backend side of this is API-01.
- `canDeleteMeal` measures the 3-hour window from `consumed_at`. The backend
  measures it from `created_at` (`services.py:265`). Say "I had lunch at
  noon" at 8 pm and the delete button never appears, although the server
  would allow it. A meal logged yesterday with a recent consumed time shows
  the button, and the click fails. The error is displayed in the voice card,
  not near the timeline (FE-09).

**Fix plan**

1. In `DashboardPage`, pass the local date, ISO week, and month, using the
   helpers already in `StatisticsPage`. Move those helpers to `src/utils`
   and delete the incorrect unused ones there (`formatDateForAPI`,
   `getWeekNumber`).
2. After API-01 ships: send the browser's time zone to the profile when it
   differs from the stored one, and use the backend's `date` in the
   dashboard response.
3. Use `meal.created_at` in `canDeleteMeal`. The backend already returns
   the field (`MealSerializer`), but the `Meal` interface in
   `src/types/index.ts` does not declare it; add it there.

**Tests**: the existing "just after midnight" statistics test, repeated for
the dashboard; a timeline test with a meal created now and consumed 8 hours
ago that expects the delete button.

---

## FE-05: Press-and-hold can leave the microphone recording (High)

**Where**: `src/components/meals/VoiceRecorder.tsx:193-241, 268-274`,
`src/hooks/useVoiceRecorder.ts:132, 194`.

**What happens** (from the code; not run on a device): holding the button
calls `startRecording('hold')`, which waits for `getUserMedia`. On first use
that is the browser's permission prompt. If the user lets go while the
prompt is open, `stopRecording()` does nothing, because the recording flag
is set only after `getUserMedia` returns (`:194`). Recording then starts in
hold mode, which has no silence detection, and a click only stops toggle
mode. The microphone stays on until the 5-minute limit.

**Fix plan**

1. Keep a `stopRequestedRef`. Set it in `stopRecording` and on pointer-up
   while a start is pending. When `getUserMedia` resolves and the flag is
   set, stop the stream's tracks and return without recording.
2. Let a click stop a recording in either mode.
3. Guard `startRecording` against being called while a start is pending or
   a recording is active.

**Test**: needs a real phone and a desktop browser with the permission
reset. In Playwright, delay `getUserMedia` with an init script and release
the pointer before it resolves.

---

## FE-06: The recorder never cleans up (High)

**Where**: `src/hooks/useVoiceRecorder.ts`. The file has no `useEffect`.

**What happens** (from the code; not run)

- If the component unmounts while recording (a route change, or the remount
  in FE-02), the stream, the `MediaRecorder`, the timers, and the
  `AudioContext` keep running. The browser's microphone indicator stays on.
- If `new MediaRecorder` throws, or `onerror` fires, the stream's tracks are
  not stopped.
- Cancelling during a recording stops the recorder and clears the chunks,
  but `onstop` fires afterwards, builds a blob, and sets it.
  `VoiceRecorder` uploads any new blob automatically, so a recording the
  user cancelled can be sent and logged as a meal.
- The timer callback reads `state.isPaused` from the render in which the
  recording started (the cause of two lint warnings). Pause and resume are
  not used by any screen today.

**Fix plan**

1. Add one `cleanup()` that stops the recorder, stops all tracks, clears
   timers, and closes the audio context. Call it from every error path, from
   `resetRecording`, and from an unmount effect.
2. Give each recording a session id held in a ref. `onstop` ignores its
   result when the id is no longer current.
3. Enforce a minimum length (for example 0.5 seconds and a non-empty blob)
   before upload, with a message.
4. Remove `pauseRecording` and `resumeRecording`, or fix them with refs.

**Tests**: with Chromium's fake microphone, start a recording, navigate
away, and assert the tracks ended (`track.readyState`); start, cancel, and
assert no upload request was made.

---

## FE-07: Month navigation skips months (Medium)

**Where**: `src/pages/StatisticsPage.tsx:244-257`:
`newDate.setMonth(newDate.getMonth() + delta)`.

**Reproduced** with the clock set to 31 January 2026: "next" shows March,
then "previous" shows February. February cannot be reached going forward.

**Fix**: set the day to 1 before changing the month in the month view.

**Test**: pin the clock to the 31st and step forward and back through three
months.

---

## FE-08: A timeout followed by retry can create duplicate meals (Medium, Reported)

**What happens**: uploads time out in the browser after 60 seconds, but the
server may still finish and save the meal. The "Retry analysis" button sends
the same audio again. The store's upload actions rely on a render flag, not
an in-flight check, so two fast calls can both go through.

**Fix plan**: generate a `client_request_id` per recording or text
submission and reuse it on retry (backend side: API-06). On a timeout, tell
the user the meal may still be processing and refresh the meal list before
offering retry. Add an in-flight guard inside the store actions.

---

## FE-09: One shared error and loading flag (Medium)

**Where**: `src/stores/mealStore.ts:339-436`: six fetch actions each call
`set({ isLoading: true, error: null })`.

**What happens**

- Four requests start together on the dashboard. The first to finish turns
  `isLoading` off for all of them.
- The only place that renders the store's `error` is the voice recorder
  card. A failed meal-list request appears there as "Failed to fetch
  meals", and any new request clears an upload error before the user has
  read it. Delete failures in the timeline show up there too.

**Fix plan**: keep `{ status, error }` per resource (`dashboard`, `daily`,
`weekly`, `monthly`, `meals`, `upload`, `mutation`). Each widget reads its
own. Add a small `ErrorState` component with a Retry button (UI-11).

---

## FE-10: Slow responses can overwrite newer ones (Medium, Reported)

**What happens**: quick clicks on previous and next send overlapping
requests, and whichever arrives last wins, so the heading and the charts can
show different periods. The statistics page and the dashboard share the same
`dailyStats` and `weeklyStats` slots, so after browsing another date the
dashboard briefly shows that date's meals as today. Opening report A then B
quickly can leave A's detail on screen.

**Fix plan**: a request counter per slot (ignore a response whose number is
not the latest), or `AbortController`. Give the dashboard its own "today"
slots, separate from the statistics page's selected period.

---

## FE-11: Profile save errors are unhandled (Medium, Reported)

**Where**: `src/pages/ProfilePage.tsx` (`handleSave`, `handleVoiceUpload`).

The store actions rethrow after setting the error. `handleSave` has no
`try/catch`, and `handleVoiceUpload` has `finally` but no `catch`, so every
failure is also an unhandled promise rejection. Add `catch` blocks; the
banner already shows the store error. Fix together with FE-02.

---

## FE-12: A production build silently points at localhost (Medium)

**Where**: `src/services/api.ts:25`:
`import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api'`.

If the variable is missing in the Cloudflare Pages build, the site ships
with the localhost URL and every request fails as a network error.

**Fix**: in `vite.config.ts`, throw during a production build when
`VITE_API_BASE_URL` is empty. Keep the localhost default for dev only.

---

## FE-13: No MFA or password-reset screens (Medium)

The frontend has no "forgot password" link, no reset page, and no MFA step.
The backend's reset endpoint is broken (SEC-02) and its MFA is not enforced
(SEC-01). Build these only after the owner decisions listed in the audit
README:

- Reset: a link on the login form, a request form, and a
  `/reset-password/:uid/:token` page.
- MFA: a code step in `LoginForm` when login returns an ephemeral token,
  and an enrolment section on the profile page.

---

## FE-14: Raw and English-only error messages (Medium, Reported)

Network failures show Axios text such as "Network Error" or "timeout of
60000ms exceeded". Messages built in the stores ("Meal logged! 420 calories
recorded.", "Failed to fetch meals.") and in `useVoiceRecorder`
("Microphone access denied...") are English strings, so they appear
untranslated in the Ukrainian interface. `ApiError` carries no status or
code.

**Fix plan**: add `status` and `code` to `ApiError` in the interceptor
(`network`, `timeout`, `server`, plus backend codes such as
`transcription_unavailable` from AI-08). Stores keep codes and values;
components translate them with i18n keys in both locales.

---

## FE-15: The monthly view shows wrong figures (Medium)

**Where**: `src/pages/StatisticsPage.tsx:512-516`,
`src/components/charts/CalorieGoalProgress.tsx:48-50, 78-79`.

- `MealTypeBreakdown` in the month view is given `dailyStats`, but the
  month view loads only monthly and weekly data (`:144-145`). The chart
  shows whichever single day was loaded last.
- `CalorieGoalProgress` computes the expected intake as the goal times
  today's day of the month, whatever month is selected. For a past month it
  compares a whole month against a partial target.
- Progress between 80% and 89% falls into the red branch, the same colour
  as overeating.
- The goal is fixed at 2,000 kcal for every user.
- The insight texts use fixed thresholds and fire for a day or week that is
  still in progress ("low calories" at 10 am).

**Fix plan**: have the backend return a meal-type breakdown in monthly
stats, or compute it from the month's meals. Pass the selected month to
`CalorieGoalProgress` and use days elapsed for the current month and all
days for past months. Use three clear bands (under, on track, over). Add a
per-user goal to the profile if the owner wants one, and suppress insights
for unfinished periods.

---

## FE-16: Dependency and build clean-up (Low, Reported)

| Item | Action |
|---|---|
| `@tailwindcss/postcss` v4 is installed next to `tailwindcss` v3. Only v3 is used. | Remove the v4 package, or plan a real v4 migration. |
| `@types/react-router-dom` v5 with React Router v6, which ships its own types. | Remove it. |
| Vite 4 is past end of life. | Upgrade Vite and `@vitejs/plugin-react` together; run `make check` and `make e2e`. |
| No error boundary. A render error in one chart blanks the whole app. | Add a top-level boundary with a reload action, and one around each chart card. |
| All pages and Recharts load in one bundle. | Lazy-load `StatisticsPage`, `ProfilePage`, and the chart modules. |
| React Router logs two v7 future-flag warnings. | Set the `future` flags on the router. |

---

## FE-17: Smaller items (Low, Reported)

| Problem | Fix |
|---|---|
| `AudioVisualizer` closes an already closed `AudioContext`, and creates a second context beside the hook's. | Check `state !== 'closed'`; share one context. |
| The MIME fallback is a hard-coded `audio/mp4` with no support check, and the blob type comes from the request, not `recorder.mimeType`. | Probe an ordered list; use `recorder.mimeType`; show "browser not supported" when `MediaRecorder` is missing. Test on Safari and iOS. |
| The Undo button stays, with a frozen countdown, after a failed undo. | Hide it on failure and show the error beside it. |
| `Meal` declares `total_protein`, `total_carbs`, `total_fat`, which the backend does not send. | Generate types from the OpenAPI spec, or correct by hand. |
| `getLocalClientTimestamp` exists in both `mealService.ts` and `mealStore.ts`. | Keep one. |
| The "now" line on the timeline is computed once and does not move. | Update it every minute. |
| The persisted auth entry stores the user object, including health context, in `localStorage`. | Persist the token only (FE-01). |

## Test coverage to add

There is no unit-test runner; all coverage is Playwright. Not covered today:
a 401 in the middle of a session, logout followed by a different login,
cross-tab logout, any real microphone behaviour (the voice specs use
Chromium's fake device but do not test cancel, unmount, or permission
timing), request timeouts, overlapping period navigation, month navigation
from the 31st, the delete-window rule, and a browser whose local date
differs from UTC on the dashboard. Consider adding Vitest for the date
helpers and the stores; those are quick to test without a browser.
