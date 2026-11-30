# Frontend Audit and Fix Plans (2026-11-14)

Two plans for this repo, from a review of the frontend and the backend
together:

| File | Covers | Findings |
|---|---|---|
| [frontend_logic_plan.md](frontend_logic_plan.md) | Auth flow, stores, recorder, data loading, build config | FE-01 to FE-17 |
| [frontend_ui_ux_plan.md](frontend_ui_ux_plan.md) | Layout, phone view, accessibility, translations, design | UI-01 to UI-20 |
| [screenshots/](screenshots/) | Evidence images referenced by the UI plan | |

The overview lives in the backend repo, next to the backend plans:
`../../../food_app/docs/audit/README.md`. It has the ten most important
problems across both repos, the suggested order of work, the meaning of the
evidence labels (Reproduced, Confirmed in code, Reported), and the decisions
that need the owner.

IDs starting with `SEC-`, `API-`, and `AI-` refer to the backend plans in
that folder.

## Start here

1. **FE-01**: a token that expires mid-session traps the user in a redirect
   loop. Reproduced.
2. **FE-03**: meal data is not cleared on logout.
3. **UI-01, UI-02**: the statistics page scrolls sideways on tablets and
   small phones, and timeline cards overlap.
4. **FE-04** with backend **API-01**: "today" is computed in UTC.

## Working on these

Follow `AGENTS.md`: `make check` and `make e2e` for every change, plus
`make e2e-fake` when a change touches API calls or auth. Several fixes need
the mock API (`e2e/support/mock-api.ts`) updated to behave like the real
backend; FE-01 lists the first such change.
