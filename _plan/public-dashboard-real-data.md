# Plan: public-dashboard-real-data

## Context

[_spec/public-dashboard-real-data.md](_spec/public-dashboard-real-data.md): the public dashboard (`public/index.html`) still renders fake numbers from `js/sample-data.js`, under a "Sample data" badge. It should show real totals from Supabase to everyone, including logged-out visitors, without ever exposing individual use cases, and keep the agreed design.

User decisions (2026-12-14):

- **One database function, `public.dashboard_totals()`,** returns the finished totals as JSON. No rows leave the database.
- **The manager Team dashboard switches to the same function**, so both dashboards have one source of truth. Its cards, tables and charts stay the same.
- **`sample-data.js` moves to `tests/`** as a test fixture. The public site no longer ships fake numbers, and the `?state=` preview switches go away.

Other defaults: numbers load once when the page opens, as today. Department names and the "by N people" count stay public; departments are already readable by anon. No other anon grants.

Work happens on `claude/feature/public-dashboard-real-data`, which already has the spec commit. Nothing gets committed; you commit with `/commit`.

## Files

```text
supabase/migrations/20261215120000_dashboard_totals.sql   new   the function + execute grants
public/js/dashboard-logic.js        edit  + normalizeTotals(raw)
public/js/dashboard.js              edit  loadTotals(client) calls the RPC; ?state= simulation removed
public/js/use-case-service.js       edit  dashboardRows() -> dashboardTotals() (RPC)
public/js/use-case-logic.js         edit  remove the now-unused toDashboardRows
public/js/manager-dashboard.js      edit  load via service.dashboardTotals()
public/index.html                   edit  remove badge + comment + sample-data.js script
public/css/styles.css               edit  remove the unused .badge rule
public/js/sample-data.js  ->  tests/sample-data.js   moved (git mv), header says test fixture
tests/index.html                    edit  fixture path
tests/dashboard-logic.test.js       edit  normalizeTotals + loadTotals tests
tests/use-case-service.test.js      edit  dashboardTotals test
tests/use-case-logic.test.js        edit  drop the toDashboardRows test
tests/employee-manager-ui.test.js   edit  manager dashboard stub returns totals
tests/public-dashboard-real-data.test.sql  new   SQL editor PASS/FAIL checks
CLAUDE.md, README.md, the spec, _plan/public-dashboard-real-data.md  docs
```

## 1. Migration: `public.dashboard_totals()`

- `language sql stable security definer set search_path = ''`, returning `jsonb` in exactly the shape that `DashboardLogic.computeTotals` returns ([public/js/dashboard-logic.js](public/js/dashboard-logic.js)):
  - `inUseHours`, `inUseCount`, `allHours`, `total`, `people` (distinct `user_id`), `departments` (distinct `department_id`). Hours use `round(…, 2)` and `coalesce(…, 0)`.
  - `byStatus`: all four statuses in the order Idea, Testing, In use, Rejected, built from `unnest(array[…]) with ordinality` left joined to the counts, so a missing status shows 0.
  - `byDepartment`: `[{department, hours}]` of `In use` rows joined to `departments`, keeping only hours > 0, sorted by hours desc then name.
  - `byTool`: `[{tool, count}]` over all statuses, in the fixed tool order (`array_position`).
  - Empty arrays come back as `[]`, not null.
- `revoke execute … from public; grant execute … to anon, authenticated;`. RLS, table grants and policies are unchanged.
- Comments contain no apostrophes.

## 2. Frontend

- **`DashboardLogic.normalizeTotals(raw)`:** pure. It turns the RPC JSON into the exact `computeTotals` shape and enforces the same rules, so the rendering does not depend on how the SQL orders things:
  - numbers are coerced with the existing `toHours` / `roundSum`;
  - all four statuses are filled in;
  - departments with 0 hours are dropped, then sorted;
  - known tools come first, in order.

  Anything that is not an object throws (shown as the error state).
- **`dashboard.js`:** `loadTotals(client)` uses `client || SupabaseClient.get()`.
  - If there is no client (not configured, or supabase-js missing), it rejects.
  - Otherwise it calls `client.rpc('dashboard_totals')`. An `error` rejects; otherwise it returns `normalizeTotals(data)`.
  - The `?state=` / sample code is removed. `renderDashboard` and its loading, empty and error states with Retry are reused unchanged.
- **`use-case-service.js`:** `dashboardTotals()` is `call(() => client.rpc('dashboard_totals')).then(normalizeTotals)`, which reuses `call()`/`toError` for the error messages. `dashboardRows` and `DASHBOARD_COLUMNS` are removed.
- **`manager-dashboard.js`:** `load()` uses `service.dashboardTotals()` instead of `computeTotals(toDashboardRows(...))`. Nothing else changes.
- **`index.html`:** remove the badge `<p>`, its HTML comment and the `sample-data.js` script. Remove the `.badge` CSS rule, which nothing else uses.

## 3. Tests

- **Browser** (`tests/index.html` loads `sample-data.js` from `tests/` now):
  - `normalizeTotals(computeTotals(SAMPLE))` deep-equals `computeTotals(SAMPLE)`;
  - unsorted or partial input gets all four statuses, sorted departments with zeros dropped, and tools in order;
  - string numbers are coerced, and `null` throws;
  - `loadTotals(fakeClient)` calls `rpc('dashboard_totals')` and returns the normalised totals; an RPC error or a null client rejects;
  - `renderDashboard` with the `loadTotals` result shows 18.5 h / 32 h / 14;
  - `UseCaseService.dashboardTotals` calls the RPC and maps errors;
  - the manager dashboard tests stub `dashboardTotals` with `computeTotals(...)`; they still expect 4.5 h, 3 tables and the charts;
  - the `toDashboardRows` test is removed.
- **SQL** (`tests/public-dashboard-real-data.test.sql`, same helpers and output as [tests/supabase-database-setup.test.sql](tests/supabase-database-setup.test.sql), with a leftover-cleanup preamble):
  - Read the totals as postgres, then insert a test department, 1 test user and 3 use cases: In use 2 h, In use 0.5 h, Idea 3 h.
  - The deltas must be right: inUseHours +2.5, allHours +5.5, total +3, inUseCount +2, Idea +1, people +1, departments +1. The test department appears with 2.5 h.
  - As **anon** (`set local role anon`): the function works; a `select` on `use_cases` and on `profiles` is refused (42501); the top-level keys are exactly the 9 expected; `byStatus` has 4 entries in order; department items have only `department` and `hours`.
  - Clean up the test rows and helpers.

## 4. Docs

- **CLAUDE.md:**
  - "Page designs": the `index.html` entry says the data comes from `dashboard_totals()` and there is no badge; the manager-dashboard entry says it uses the same function.
  - Security model: add "Anyone can call `dashboard_totals()`; it returns aggregates only".
- **README:** the Pages entry for `index.html`, the new migration, and the new SQL test in the Tests section.
- **Spec:** record the decisions in Open Questions. Copy this plan to `_plan/`.

## Verification

1. Run `node --check` on every changed JS file. Run `tests/index.html` headless in Edge: everything passes.
2. Screenshot `index.html` against a fake client and compare it with the current design at 360 and 1280px. The only difference should be the missing badge.
3. You, in the Supabase SQL editor:
   - apply the migration;
   - run `tests/public-dashboard-real-data.test.sql`: all PASS;
   - run the earlier SQL tests: they still pass.
4. You, in the browser:
   - open `index.html` logged out: real totals, for example 18.5 h once the 14-row seed is applied;
   - log in as a manager: `manager-dashboard.html` shows the same numbers;
   - DevTools Network: the `rpc/dashboard_totals` response holds only totals.
5. `git status`: changes only on `claude/feature/public-dashboard-real-data`, uncommitted.
