# Frontend Plan: Interface, Phone View, Accessibility, Design

Part of the 2026-11-14 audit. The index, evidence labels, and suggested order
of work are in `../../../food_app/docs/audit/README.md`. Logic bugs are in
[frontend_logic_plan.md](frontend_logic_plan.md).

## How the interface was checked

The app was run with the mocked API and every screen was captured at four
widths: 1440 px (desktop), 820 px (tablet), 390 px and 360 px (phones), in
English and Ukrainian. Each capture also recorded horizontal overflow,
interactive elements smaller than 40 px, inputs with text under 16 px, and
text under 12 px. A reviewer read all component code for issues that
screenshots cannot show.

Not checked: real phones, Safari, iOS, screen readers, and dark-mode
devices. Items that depend on those say so.

Selected screenshots are in [screenshots/](screenshots/).

## Is it modern? Overall assessment

**What works**: the app is clean and consistent at a basic level. Auth pages
are tidy and translate well. The header collapses to icons on phones. Every
chart resizes with its container. There are no browser `alert` or `confirm`
dialogs. No screen overflows sideways except the statistics page. Ukrainian
strings exist for every key.

**Where it falls short of a current mobile-first product**

- The phone layout is the desktop layout stacked in one column. The
  dashboard is 4,969 px tall at 360 px wide (about eight screens), with the
  meal list at the very bottom and no navigation bar.
- The look is default Tailwind: one blue, gray cards, emoji as icons, no
  dark mode, no brand identity. The name differs between places ("Food
  Tracker", "Food Tracking App", and the Meal Hunter domain), and the
  favicon is green while the interface is blue.
- It cannot be installed to a phone's home screen (no manifest or icons).
- Loading shows text or zeros rather than skeletons, and most widgets have
  no error state.
- Keyboard and screen-reader support is thin: a voice recording cannot be
  started from the keyboard, and timeline meals are not focusable.

## Summary

| ID | Severity | Problem | Evidence |
|---|---|---|---|
| UI-01 | High | The statistics page scrolls sideways on tablets and small phones | Measured |
| UI-02 | High | Timeline cards overlap, and the detail card is clipped on phones | Seen in screenshots |
| UI-03 | High | The phone dashboard is eight screens long with no navigation | Measured |
| UI-04 | Medium | A signed-out visit to a protected page shows a squeezed login | Seen in screenshots |
| UI-05 | High | Recording and timeline meals cannot be used from the keyboard | Reproduced, and confirmed in code |
| UI-06 | Medium | Screen readers get almost no state information | Confirmed in code |
| UI-07 | Medium | The language switcher shows no active language for regional locales | Reproduced |
| UI-08 | Medium | Many tap targets are under 44 px | Measured |
| UI-09 | Medium | Two text areas zoom the page on iOS | Measured (font size) |
| UI-10 | Low | 10 px text on the dashboard | Measured |
| UI-11 | Medium | Weak loading states; almost no error states | Confirmed in code |
| UI-12 | Medium | Charts mislead: future days as zero, missing target line | Seen in screenshots |
| UI-13 | Medium | Untranslated and raw values in the interface | Seen in screenshots |
| UI-14 | Medium | No design tokens; colours contradict each other | Confirmed in code |
| UI-15 | Medium | Not installable; no theme colour or icons | Confirmed in code |
| UI-16 | Medium | Low-contrast coloured text | Reported (computed from colours) |
| UI-17 | Medium | Hold-to-record lacks touch safeguards | Confirmed in code, needs a phone |
| UI-18 | Low | Motion, focus rings, nested links | Reported |
| UI-19 | Medium | Three files are over the 600-line limit | Confirmed |
| UI-20 | Low | Recharts size warnings in the console | Observed |

---

## UI-01: The statistics page scrolls sideways (High)

**Where**: `src/pages/StatisticsPage.tsx:368` (controls wrapper) and
`:408-437` (period navigation row with `min-w-[200px]` at `:417`).

**Measured**

| Width | Language | Sideways overflow |
|---|---|---|
| 820 px | English | 82 px |
| 820 px | Ukrainian | 127 px |
| 360 px | English | 1 px |
| 360 px | Ukrainian | 14 px |
| 390 px, 1440 px | both | none |

The "Today" button is pushed outside the card and the whole page scrolls
horizontally. It is worst between 640 and 1023 px, where the wrapper
switches to one row (`sm:flex-row`) holding three groups that need about
800 px. Screenshots: `ui-01-stats-nav-overflow-820px.jpg`,
`ui-01-stats-nav-overflow-360px.jpg`.

**Fix plan**

1. Wrapper: `flex flex-col gap-3 lg:flex-row lg:items-center
   lg:justify-between`, so the single row starts at 1024 px.
2. Navigation row: `flex w-full items-center gap-1 lg:w-auto`. Replace
   `min-w-[200px]` with `min-w-0 flex-1 text-center` and let the label wrap.
3. Below `sm`, show "Today" as an icon button with an `aria-label`.

**Test**: the uncommitted `e2e/mock/layout.spec.ts` already has a "no page
scrolls sideways" test. It passes because it runs only at the two project
widths (desktop and Pixel 7, 412 px) and only in English, which are exactly
the cases that do not overflow. Extend it to also set the viewport to 360 px
and 820 px, and to repeat in Ukrainian.

---

## UI-02: Timeline cards overlap and the detail card is clipped (High)

**Where**: `src/components/meals/DayTimeline.tsx:307` (fixed
`height: '700px'`), `:328-356` (absolute positioning and offsets),
`:404-428` (macro labels).

**Seen**

- Two meals six minutes apart: the second card covers the first completely.
  Only the top card can be read or tapped
  (`ui-02-timeline-overlap-desktop.jpg`).
- At 360 px the expanded card is cut off on the right ("Fat7" is clipped)
  and covers the hour labels (`ui-02-timeline-popup-360px.jpg`).
- On desktop the macro labels in compact cards are truncated to "P.", "C.",
  "F.".
- The box is always 700 px tall, including when the day is empty.
- The description tooltip appears only on mouse hover.

**Fix plan**

1. Below `lg`, replace the ruler with a plain list: one row per meal with
   time, type, calories, and macros, expanding in place. Lists cannot
   overlap and cost no fixed height.
2. At `lg` and above, keep the ruler but group meals that are within about
   30 minutes into one stacked marker that opens a list.
3. Render the expanded card in normal flow (or a popover anchored inside
   the column with `max-w-full`), not as a centred absolute box.
4. Drop the hover tooltip; the expanded card already shows the description.
5. Make each row a `<button>` with `aria-expanded` (UI-05).

**Tests**: two meals five minutes apart are both visible and clickable at
both viewports; the expanded card's right edge is inside the viewport.

---

## UI-03: The phone dashboard is eight screens long (High)

**Where**: `src/pages/DashboardPage.tsx` (section order), no shared layout.

**Measured**: 4,969 px tall at 360 px wide with three meals; 3,207 px when
empty. Order on a phone: recorder, stat cards, 700 px timeline, two charts,
weekly chart, recent meals. Screenshots: `ui-03-phone-dashboard-part1.jpg`
and `part2.jpg`.

Other gaps on phones: no navigation bar (three icon buttons in the header
are the only way around), no language switcher or sign-out on the statistics
and profile pages, and "Back to Dashboard" uses `window.history.back()`
(`StatisticsPage.tsx:355`), which leaves the app after a direct visit or
refresh.

**Fix plan**

1. Add an `AppShell` component used by all three signed-in pages: a header
   with title and user menu (language, sign out), and on phones a fixed
   bottom tab bar (Today, Statistics, Profile) with
   `pb-[env(safe-area-inset-bottom)]`.
2. Phone dashboard order: compact recorder, today's totals, today's meals
   (the list from UI-02), then one collapsed "Today's charts" section. Move
   the weekly trend to the statistics page only.
3. Merge "Recent Meals" and the timeline list on phones; they show much the
   same data.
4. Shorten the recorder instructions to one line with a "How it works"
   toggle. They take about 200 px on every visit.
5. Replace `history.back()` with `<Link to="/dashboard">`.
6. Use `min-h-dvh` in place of `min-h-screen`, and add `viewport-fit=cover`
   to the viewport tag.

**Tests**: bottom navigation reaches each page on the phone project; the
dashboard height at 360 px stays under a chosen budget (for example
2,500 px with three meals).

---

## UI-04: A signed-out visit shows a squeezed login (Medium)

**Where**: `src/components/auth/AuthGuard.tsx:36-41`, `src/App.tsx`.

**Seen**: opening `/dashboard` while signed out renders the auth page
inside the guard's centred container, so its gradient background is a
narrow strip on gray, and the address bar still says `/dashboard`
(`ui-04-signed-out-on-dashboard.jpg`). The guard's fallback text is
hard-coded English.

**Fix**: when not authenticated, render
`<Navigate to="/auth" replace state={{ from: location }} />`, and send the
user back to `from` after login. Remove the `fallback` prop.

---

## UI-05: Keyboard users cannot record or open timeline meals (High)

**Reproduced**: with the microphone button focused, pressing Enter starts
nothing. Recording starts only from pointer events
(`VoiceRecorder.tsx:422-425`); the click handler (`:268-274`) only stops a
recording.

**Confirmed in code**: timeline meals are `<div onClick>` with no role,
`tabIndex`, or key handler (`DayTimeline.tsx:371`). The expanded card's
close button has no accessible name.

**Fix plan**

1. In the click handler, when idle and the click came from the keyboard
   (`event.detail === 0`), start a toggle recording. Add
   `aria-pressed={isRecording}`.
2. Make timeline rows real buttons. Add `aria-label` to the close and
   delete icon buttons and `aria-hidden` to their icons.

**Tests**: Enter on the focused button shows "Recording..."; Tab reaches a
timeline meal and Enter opens it.

---

## UI-06: Screen readers get almost no state information (Medium)

**Confirmed in code**

- `<html lang="en">` never changes. Measured: with Ukrainian active, the
  attribute is still `en`. The page title is English only.
- No live regions: recording, analysing, success, the undo countdown, and
  error banners are not announced.
- `InputField.tsx:51` builds the input id with `Math.random()` on every
  render and sets neither `aria-invalid` nor `aria-describedby`.
- Tab-style controls (auth tabs, voice and text, analytics and reports,
  period) and accordions expose no selected or expanded state.
- Charts and progress rings have no text alternative.

**Fix plan**

1. In `src/i18n/index.ts`: on `languageChanged`, set
   `document.documentElement.lang`. Set the document title per route.
2. `InputField`: `useId()`, `aria-invalid`, and `aria-describedby` pointing
   at the error text. Add `autoComplete` values on the auth forms.
3. Add `role="alert"` to error banners and `role="status"` with
   `aria-live="polite"` to progress and success messages.
4. Build one `Tabs` component (`tablist`, `tab`, `aria-selected`) and one
   `Disclosure` (`aria-expanded`, `aria-controls`) and use them everywhere.
5. Wrap each chart in a `figure` with an `aria-label` that states the key
   numbers. Give rings `role="progressbar"` and value attributes.

---

## UI-07: The language switcher shows no active language (Medium)

**Reproduced**: with the stored language set to `uk-UA` (what a browser
reports for Ukrainian), the page renders in Ukrainian but both language
buttons have `aria-pressed="false"`.

**Causes**

- `src/i18n/index.ts` sets neither `supportedLngs` nor
  `load: 'languageOnly'`, so `i18n.language` can be `uk-UA`, which
  `LanguageSwitcher.tsx:22-23` does not find in its table.
- The active style is `bg-primary-100`, which is not defined in
  `tailwind.config.cjs` (UI-14), so there is no visible highlight even for
  plain `uk`.
- The buttons show only flag emoji, which display as letter pairs on
  Windows.

**Fix**: add `supportedLngs: ['en', 'uk']`, `nonExplicitSupportedLngs:
true`, and `load: 'languageOnly'`; use `i18n.resolvedLanguage` in the
switcher; show "EN" and "UK" text labels; define the missing colour. Move
the switcher into the user menu from UI-03.

---

## UI-08: Many tap targets are under 44 px (Medium)

**Measured at 360 px**

| Element | Size |
|---|---|
| Timeline detail: delete and close icons | 24 × 24 |
| Timeline delete confirm and cancel | about 24 high |
| Language buttons | 36 × 36 |
| Statistics previous and next | 36 × 36 |
| Statistics tabs (view and period) | 36 to 37 high |
| "Today" button | 34 high |
| Password show and hide | 36 × 36 |
| Primary buttons (Submit meal, Save, Sign Up) | 36 high |
| "Sign in here" text link | 20 high |

**Fix**: raise the `Button` component's default height to 44 px on touch
screens (`min-h-11`), give icon buttons `min-h-11 min-w-11`, and use the
shared `Tabs` component from UI-06 with the same minimum.

---

## UI-09: Two text areas zoom the page on iOS (Medium)

**Measured**: the meal text area (`VoiceRecorder.tsx:572`) and the health
context text area (`ProfilePage.tsx:135`) render at 14 px. iOS Safari zooms
the page when focusing a field with text under 16 px. The resend-email
input in `LoginForm.tsx` has the same class. Not confirmed on a device.

**Fix**: `text-base` on all three (or `text-base sm:text-sm`).

---

## UI-10: 10 px text on the dashboard (Low)

**Measured**: 28 text elements at 10 px on the dashboard (timeline hour
labels and macro chips) and several at 10 to 11 px in the charts. Raise the
minimum to 12 px; the list layout from UI-02 removes most of them.

---

## UI-11: Weak loading states; almost no error states (Medium)

**Confirmed in code**

- The statistics body is replaced by one spinner on every period change, so
  the page collapses and re-expands (`StatisticsPage.tsx:441-444`).
- Charts show pulsing text while loading. The timeline shows plain text in
  a tall box.
- Dashboard charts, the timeline, recent meals, and statistics analytics
  have no error state. After a failed request they show zeros or "no
  meals", which looks the same as an empty day. `DashboardStats` shows a
  message with no retry.
- Errors from any meal request appear inside the voice recorder card
  (FE-09).

**Fix plan**: per-resource state from FE-09; a shared `Skeleton` that
matches each card's final size; an `ErrorState` with a Retry button in each
card; keep the previous data on screen (dimmed) while a new period loads.

**Tests**: with a failed stats request, the card shows the error and Retry
works; the recorder card shows no error.

---

## UI-12: Charts mislead (Medium)

**Seen**

- The weekly trend draws days that have not happened yet as 0 kcal, so the
  line drops to zero every week until Sunday.
- "Daily average" divides by 7 (or the days in the month) even
  mid-period: on a Wednesday, 3,470 kcal over three days is shown as 496
  per day. "Tracking: 7 days" is shown when three days have data. The
  monthly "daily variance from goal" showed −1,635 kcal for the same
  reason. Backend side: API-12.
- "Today's Nutrition" has the caption "Target line at 100%" but no line is
  drawn (`DailyNutritionChart.tsx:194`; there is no `ReferenceLine`). The
  protein bar is cut off at the 150% axis limit. Targets are fixed values.
- The weekday radar is small, with axis numbers overlapping in the centre.
- The "Days in Month: 31" card carries no information.

**Fix plan**: stop the trend line at today (use `null` for future days);
compute averages over elapsed or logged days and label which; draw the
100% reference line and let the axis extend past the largest value; replace
the radar with a plain bar chart of weekday averages; replace "Days in
Month" with "Days logged: N of M".

---

## UI-13: Untranslated and raw values in the interface (Medium)

**Seen**

| Where | Shown | Should be |
|---|---|---|
| Dashboard "Today's Meals" card | `2026-10-14` | A localised date |
| Reports list | `weekly · 2026-W42` | "Week 42, 12 to 18 Oct" |
| Report placeholder | `Period: 2026-10-01 to 2026-10-31` | Localised dates |
| Reports list, Ukrainian | "1 збережених звітів" | Correct plural form |
| Report body, Ukrainian | English flags and disclaimer from the backend | Translated; needs a backend change (codes, or a language parameter) |
| Meal cards | "2 nutrient rows across 0 item groups" | Plain wording, or hide when empty |
| Profile | `iron_support` | A readable label |
| Email verification failure | "Not found." | A translated explanation |
| Weekly trend | "meals" in lower case beside "Total" | Consistent capitalisation |
| Timeline and history | "P", "C", "F" | Translated abbreviations |
| Meal card | A line showing `consumed_at_raw` | Remove; it is debug output |
| `MealHistoryList` heading | "N items" for a count of meals | A meals-count key |

**Reported, from the code**: `MealCard` shows only the English food name
even in Ukrainian; several values use `.toFixed()` so decimals show a point
where Ukrainian uses a comma; three counters build plurals by hand or have
no plural forms.

**Fix plan**: route every date and number through the existing helpers in
`src/utils` (`formatDate`, `formatShortDate`, `formatCalories`,
`formatGrams`); add a `formatPeriodKey` helper; use i18next plural keys for
every count; choose food names by `i18n.resolvedLanguage`; map backend
error codes to translated messages (FE-14).

---

## UI-14: No design tokens; colours contradict each other (Medium)

**Confirmed in code**

- `tailwind.config.cjs` defines `primary` at 50, 500, 600, 700 and
  `secondary` at 50, 100, 500, 600. The code also uses `primary-100`,
  `primary-300`, `secondary-200`, and `secondary-700`, which produce no
  style. Results: no highlight on the active language, a faint
  selected-report state, and a `.btn-secondary` class that references
  undefined colours.
- Macro colours differ by component: fat is green in the charts and meal
  history, red in meal cards and the timeline. Carbs are yellow in some
  places and amber in others.
- Card corners are `rounded-lg`, `rounded-xl`, or `rounded-2xl` depending
  on the page; padding and shadows vary; the weekly chart changes padding
  between loading and loaded, so it jumps.
- Colours are written as hex values in each chart file.
- `Inter` is named in `index.css` but never loaded, so the system font is
  used.
- Emoji serve as icons beside Lucide icons, and look different on each
  platform.
- There is no dark mode.

**Fix plan**

1. Define tokens as CSS variables in `index.css` and map them in the
   Tailwind config: a full primary scale, surface, border, and text
   colours, and semantic colours for calories, protein, carbs, fat, and
   each meal type. Export the same values for chart code from one module.
2. Build `Card`, `Tabs`, `StatTile`, and `ChartCard` components with one
   radius, padding, and shadow. Replace the per-page markup. Delete the
   unused `.btn-*`, `.input-field`, and `.card` classes.
3. Replace emoji with Lucide icons.
4. Either load Inter (self-hosted) or remove it from the font stack.
5. Choose the product name and brand colour (owner decision), and apply
   them to the title, auth page, favicon, and manifest.
6. Add dark mode once the tokens exist: `darkMode: 'media'` and a second
   set of variable values.

---

## UI-15: Not installable; no theme colour or icons (Medium)

**Confirmed**: `index.html` has a favicon, a viewport tag, a description,
and a title. `public/` holds `favicon.svg`, `vite.svg`, and `_redirects`.
There is no web manifest, no `theme-color`, and no `apple-touch-icon`.

**Fix**: add `manifest.webmanifest` (name, short name, `display:
standalone`, theme and background colours, 192 and 512 px icons plus a
maskable one), `<meta name="theme-color">`, an `apple-touch-icon`, and
`viewport-fit=cover`. A service worker is optional; leave offline support
for later.

---

## UI-16: Low-contrast coloured text (Medium, Reported)

Ratios below were computed from the colour values, not measured on screen.
WCAG AA asks for 4.5:1 for small text.

| Where | Colours | Ratio |
|---|---|---|
| Dashboard stat cards | `orange-600` on `orange-50`, `green-600` on `green-50`, then 70 to 80% opacity | about 2.5 to 3.3 |
| Macro pie labels | white on yellow and on green | about 1.9 and 2.3 |
| Nutrition summary values | yellow `#eab308` on a pale tint | about 1.9 |
| Meal history macros | `yellow-500`, `green-500` on `gray-50` | about 1.9 and 2.3 |
| Reports badge | white 11 px on `amber-500` | about 2.1 |
| Chart average label | `#9ca3af`, 10 px | about 2.5 |

**Fix**: use the 700 or 800 shade for text on tinted backgrounds, remove
`opacity-*` from text, and use dark labels outside pie slices. Do this as
part of the token work in UI-14 and check the pairs with a contrast tool.

Status that relies on colour alone (meals-per-day bars, the goal ring,
medium versus low report flags) needs a word or a distinct icon as well.

---

## UI-17: Hold-to-record lacks touch safeguards (Medium)

**Confirmed in code; needs a real phone**: the record button
(`VoiceRecorder.tsx:422-426`) has pointer handlers and `select-none` only.
A long press on a phone can open the context menu or start a scroll, and
the browser then sends `pointercancel`, which stops the recording.

**Fix**: add `touch-none`, `[-webkit-touch-callout:none]`, an
`onContextMenu` handler that prevents the default, and
`setPointerCapture(event.pointerId)` on pointer down. Test on iOS Safari
and Android Chrome together with FE-05.

---

## UI-18: Motion, focus rings, nested links (Low, Reported)

| Problem | Fix |
|---|---|
| Animations ignore the reduced-motion setting. | A global `prefers-reduced-motion` rule in `index.css`. |
| `Button` shows a focus ring on mouse click; several raw buttons have inconsistent focus styles. | `focus-visible:` styles in the shared components. |
| `<Link><Button>` nests a button inside a link (dashboard header, profile, verify page): two tab stops and invalid HTML. | Give `Button` an `as` prop, or style the `Link`. |
| The language dropdown uses `listbox` with button options, and has no Escape or arrow-key handling. | Use a native `select` or a proper menu. |
| The audio visualiser canvas is exposed to assistive technology. | `aria-hidden`. |

---

## UI-19: Three files are over the 600-line limit (Medium)

`StatisticsPage.tsx` is 1,082 lines and contains 13 components, about 20
state variables, and the data loading. `DayTimeline.tsx` is 686 lines and
`VoiceRecorder.tsx` is 615.

**Fix plan** (do it alongside the related fixes, not as a separate rewrite)

- Statistics: `pages/statistics/AnalyticsView.tsx`, `ReportsView.tsx`,
  `components/reports/*`, and a `useReports` hook.
- Timeline: split when replacing it with the list (UI-02).
- Recorder: separate the voice tab, the text tab, and the result banner.
- Shared pieces duplicated today: the meal-type style map (three copies),
  the macro bars (two copies), the chart loading card (seven copies).

---

## UI-20: Recharts size warnings (Low)

**Observed**: about 150 console warnings per session, "The width(-1) and
height(-1) of chart should be greater than 0". Charts mount while their
container has no size yet. Give each chart wrapper a fixed height and
`min-w-0`, or pass `initialDimension` to `ResponsiveContainer`. The
`ChartCard` component from UI-14 is the place to do it once.

## Regression tests to add

- The existing sideways-scroll test in `e2e/mock/layout.spec.ts`, extended
  to 360 px, 820 px, and Ukrainian (UI-01).
- Tap-target and input-font checks on the phone project (the measurement
  script used for this audit can be turned into a helper).
- An accessibility scan with `@axe-core/playwright` on each page. This
  needs a new dev dependency, so ask before adding it.
- Keyboard tests for recording and the timeline (UI-05).
