# Plan: dashboard-landing-page

## Context

[_spec/dashboard-landing-page.md](_spec/dashboard-landing-page.md) describes a public Dashboard, served at the site root, that shows totals from every use case. Its look follows the approved mock-up ("Landing: Dashboard" in the design canvas). The repo has no app code yet, and the Supabase database doesn't exist yet.

User decisions (2026-12-12):
- **Data:** build the page and its logic now with **built-in sample data**, clearly labelled. Supabase gets connected later, in the database feature.
- **Config:** a committed `public/js/config.js` for the Supabase URL and anon key. It holds empty placeholders for now and isn't used yet.
- **Tests:** a **browser test page** in `./tests` (no npm, no Node runner; Node here is v14).
- Save this plan in the `_plan/` folder.

Defaults for the spec's open questions, from the mock-up: keep both hour cards; "Most used AI tools" counts all statuses; departments with 0 `In use` hours are hidden; data loads once (no timer). Where users land after login, and the logged-in "Dashboard" nav link, belong to the login feature. `CLAUDE.md` isn't touched (the user updates it later).

Work happens on the current branch `claude/feature/dashboard-landing-page`. Nothing gets committed.

## Files to create

```
_plan/dashboard-landing-page.md   copy of this plan
netlify.toml                      [build] publish = "public"  (config only, no build command)
public/_redirects                 /* /index.html 200
public/index.html                 the Dashboard page
public/css/styles.css             palette variables, base, layout, components
public/js/config.js               SUPABASE_URL / SUPABASE_ANON_KEY placeholders (unused for now)
public/js/dashboard-logic.js      pure functions, no DOM
public/js/sample-data.js          sample rows, no text fields
public/js/dashboard.js            loading → render / error + retry
tests/index.html                  browser test runner page
tests/test-helpers.js             tiny test() / assertEqual() helper
tests/dashboard-logic.test.js     tests from the spec's Testing Guidelines
```

All JS files are **classic scripts** that put one namespace object on `window` (e.g. `window.DashboardLogic`), not ES modules. That way `public/index.html` and `tests/index.html` both work when opened straight from disk (`file://`), with no local server.

## Implementation

### 1. `public/js/dashboard-logic.js` (pure, testable)
- `formatHours(n)`: rounds to at most 1 decimal and drops a trailing `.0`: `18.5 → "18.5 h"`, `7 → "7 h"`, `0.1+0.2 → "0.3 h"`.
- `computeTotals(rows)`: input rows `{ status, ai_tool, department, hours, author }`. Returns a **totals object**:
  `{ inUseHours, inUseCount, allHours, total, people, departments, byStatus, byDepartment, byTool }`.
  - `byStatus`: always `Idea, Testing, In use, Rejected` in that order, 0 when missing.
  - `byDepartment`: only `In use` rows, summed per department, sorted highest first, departments with 0 dropped.
  - `byTool`: counts per tool across all statuses.
  - `people` = distinct `author`; `departments` = distinct non-null department.
  - Sums are rounded to avoid float noise (0.1 + 0.2).
- `departmentBars(byDepartment)`: adds `widthPercent` relative to the highest value (100% for the top one).
- `rankTools(byTool)`: groups tools with equal counts, highest first, giving `[{ rank, tools: ["Gemini","Other"], count, label: "Gemini, Other" , countLabel: "1 each" }]`.

The totals object is the contract. The future `dashboard_totals()` SQL function can return this same shape, so `computeTotals` then drops out and rendering stays the same.

### 2. `public/js/sample-data.js`
`window.SAMPLE_USE_CASES`: 14 anonymous rows that reproduce the mock-up exactly: 18.5 h In use (5 rows: Customer Support 7, Engineering 6.5, Marketing 3, Finance 2), 32 h total, 6 people, 4 departments, statuses 4 / 3 / 5 / 2, tools ChatGPT 5, Claude 4, Copilot 3, Gemini 1, Other 1. No title, problem, name or comment fields (spec requirement 15).

### 3. `public/js/dashboard.js`
- `loadTotals()` returns a Promise. For now it resolves `computeTotals(SAMPLE_USE_CASES)` after a short delay, so the loading state can be seen. For manual checks only: `?state=error` rejects and `?state=empty` uses `[]`.
- On start, each card shows a loading placeholder (a skeleton bar plus "Loading…" for screen readers), never zeros.
- On success it renders all 6 cards and handles empty states: "No use cases logged yet" in the department and tool cards, and "No hours saved yet" when nothing is `In use`.
- On error it shows a short message plus a **Retry** button (≥ 44px) that calls `load()` again. It shows no numbers.
- DOM is written with `textContent` / `createElement`, never `innerHTML` with data.
- A small "Sample data" badge near the heading makes clear the numbers aren't real yet.

### 4. `public/index.html`
- Mobile-first `<meta viewport>`, plus Google Fonts (Inter, Space Grotesk) as in the mock-up.
- Header: logo SVG plus "AI Use-Case Tracker"; "Dashboard" link with `aria-current="page"`; "Log in" button linking to `/login.html`. The login page comes in a later feature; until then Netlify serves the Dashboard there.
- Main: eyebrow line, `<h1>AI Use Case Tracker</h1>`, intro sentence, a "Totals" section (3 cards) and a "Breakdown" section (status, department, tools). No "Using AI at work?" band.
- Footer: "Source on GitHub" → `https://github.com/Sashko-Atanasovski/AI-Use-Case-Tracker`.
- Scripts in this order: `config.js`, `dashboard-logic.js`, `sample-data.js`, `dashboard.js`.

### 5. `public/css/styles.css`
- `:root` with the exact 11 palette variables from the spec. They're the only colour source.
- Cards: `--color-surface`, 1px `--color-border`, 16px radius. Status tiles use `--color-surface-2`; status label colours are Idea = text, Testing = warning, In use = primary, Rejected = error. Big numbers are 48px Space Grotesk, and Hours saved uses `--color-primary`.
- Department bars: 8px, `--color-primary` on a `--color-surface-2` track, rounded.
- Layout: 1 column below 640px (the nav hides the "Dashboard" link and keeps the logo and "Log in"); 2 columns at 640–1023px; at ≥ 1024px, 3 total cards in one row and 3 breakdown cards in one row. Long department names wrap (`min-width: 0`, `overflow-wrap: anywhere`). No horizontal scroll at 360px. Nav links, "Log in" and Retry are at least 44px tall.

### 6. Tests (`tests/`)
`tests/index.html` loads `../public/js/dashboard-logic.js`, `test-helpers.js` and `dashboard-logic.test.js`, then lists each test as pass/fail in the palette colours, with a summary line. Cases:
- Totals from a small fixed list: In-use hours, all hours, count, distinct people, distinct departments.
- Statuses always come back as all four in order, with 0s.
- Departments: In-use only, sorted highest first, bar widths relative to the highest.
- Tool ranking groups ties on one line ("Gemini, Other · 1 each"), including the case where every tool ties.
- Empty list: all zeros, empty department and tool arrays, no exceptions.
- `formatHours`: `18.5`, `7`, `0.1 + 0.2`, `0`.
- Error path: `dashboard.js` is given a rejecting loader, then the test checks that the error message and Retry render and no numbers do. To make this testable, `dashboard.js` exposes `renderDashboard(root, loader)`.

The spec's anon-key RLS test (logged-out `select` on `use_cases` returns no rows) waits for the database feature. I'll note it as deferred.

### 7. Save the plan
Copy this plan to `_plan/dashboard-landing-page.md`. The repo already has an empty folder named `_paln` (looks like a typo); I'll leave it alone and mention it.

## Verification
1. Open `tests/index.html` in a browser: every test passes.
2. Open `public/index.html`: the numbers match the mock-up (18.5 h, 32 h, 14 · 6 people · 4 departments, 4/3/5/2, Customer Support 7 h … Finance 2 h, tools ChatGPT 5 … "Gemini, Other · 1 each"), and the loading state shows briefly first.
3. `?state=empty` shows zeros and the "No use cases logged yet" messages. `?state=error` shows the message and Retry, with no numbers.
4. DevTools device toolbar at 360, 768 and 1280 px: 1 / 2 / 3-column layouts, no horizontal scroll at 360, tap targets ≥ 44px.
5. Search the source for any colour literals outside `:root`, and check that no title, problem, name or comment fields exist in the sample data.
6. `git status`: only new files on `claude/feature/dashboard-landing-page`, nothing committed.
