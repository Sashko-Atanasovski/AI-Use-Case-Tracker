# Spec for public-dashboard-real-data

branch: claude/feature/public-dashboard-real-data

## Summary

The public dashboard (`public/index.html`) still shows sample numbers from `js/sample-data.js`, with a "Sample data: numbers are not real yet" badge. This feature makes it show real totals from the Supabase database, for logged-out and logged-in visitors alike. The agreed design (see `_spec/dashboard-landing-page.md` and the "Page designs" section of `CLAUDE.md`) stays exactly as it is. Logged-out visitors must still never be able to read individual use cases.

## Functional Requirements

1. The public dashboard loads its numbers from the Supabase database instead of `js/sample-data.js`, whether the visitor is logged out or logged in.
2. Every value is calculated from all use cases of all users, with the same rules as today:
   - **Hours saved / week**: the sum of `hours_saved_per_week` for status `In use` only, with the note "Sum of the N use cases with status In use".
   - **Hours logged / week, all statuses**: the sum over all use cases, with the note "Sum of all N use cases, including ideas".
   - **Use cases logged**: the total count, plus how many distinct people logged them and how many departments they come from.
   - **Use cases by status**: all four statuses, always in the order Idea, Testing, In use, Rejected, with 0 for a status that has no use cases.
   - **Hours saved by department**: the `In use` hours per department, highest first, with bars relative to the highest value.
   - **Most used AI tools**: the count per tool (all statuses), highest first, with tied tools sharing one line.
3. The numbers match what the manager's Team dashboard (`manager-dashboard.html`) shows for the same data.
4. Logged-out visitors get the totals through a database function or view that returns **only aggregated totals**: no rows, ids, titles, problems, author names, emails or manager comments. This must be true in the network response too, not just on the page.
5. A logged-out visitor still cannot read `use_cases` or `profiles` directly with the anon key. The existing RLS policies and grants stay as they are.
6. The "Sample data: numbers are not real yet" badge and its HTML comment are removed from `index.html`.
7. `js/sample-data.js` is no longer loaded by `index.html`.
8. The page keeps the existing states:
   - a loading state in each card instead of zeros;
   - an empty state when there are no use cases (zeros, and "No use cases logged yet" / "No hours saved yet" messages);
   - an error message with a Retry button when the data cannot be loaded, never stale or made-up numbers.
9. The function or view, its grants and any related policies are stored as a new SQL migration in `supabase/migrations/`, so the database can be rebuilt from the repo.
10. The `index.html` entry in the "Page designs" section of `CLAUDE.md`, and the README's "Pages" section, are updated to say the dashboard shows real data.

## Technical Constraints

- The feature is built only with HTML, CSS and JavaScript (vanilla).
- No other programming language, framework or build tool may be used without asking the user for permission first.
- Data comes from Supabase through `supabase-js` (already loaded from the CDN), using only the anon/publishable key from `js/config.js`. The `service_role` key is never used.
- The existing calculation and rendering code is reused where possible (`js/dashboard-logic.js` `computeTotals`, `departmentBars` and `rankTools`; `js/dashboard.js` cards and states). The manager dashboard keeps working.
- If the database function runs with elevated rights (`security definer`), it must have a fixed `search_path`, return aggregates only, and be executable only by the roles that need it.
- SQL comments must not contain apostrophes, because the Supabase SQL editor misparses them.
- The page must still work as a Netlify deep link (`public/_redirects`) and when opened from `file://` for local checks.

## Design

Dark mode with a greenish color palette. Use these colors (as CSS variables):

| Role           | Variable                | Color     |
| -------------- | ----------------------- | --------- |
| Background     | `--color-bg`            | `#0d1512` |
| Surface / card | `--color-surface`       | `#14211b` |
| Raised surface | `--color-surface-2`     | `#1b2c24` |
| Border         | `--color-border`        | `#2a4236` |
| Text           | `--color-text`          | `#e3efe8` |
| Muted text     | `--color-text-muted`    | `#9bb5a8` |
| Primary        | `--color-primary`       | `#3ddc84` |
| Primary hover  | `--color-primary-hover` | `#2fbf70` |
| Accent         | `--color-accent`        | `#a3e635` |
| Warning        | `--color-warning`       | `#e6b450` |
| Error          | `--color-error`         | `#ef6b6b` |

- **Keep the agreed design unchanged.** The source is the "Landing: Dashboard" frame on the design canvas (https://claude.ai/artifact/Rt8kbV2otfHotTAzbGjLXB), as described in `_spec/dashboard-landing-page.md` and the `index.html` entry in `CLAUDE.md` "Page designs".
- The only visible change is that the "Sample data" badge disappears. Cards, order, texts, fonts, colours, bars, spacing and the responsive layout stay as they are.

## Possible Edge Cases

- No use cases in the database: all zeros, four status tiles at 0, and the empty messages in the department and tool cards.
- Use cases exist but none is `In use`: "Hours saved / week" is `0 h` and the department card shows "No hours saved yet".
- A department has no `In use` use cases: it is hidden in "Hours saved by department", as today.
- Decimal hours add up to long numbers (for example 0.1 + 0.2): shown with at most one decimal place.
- Several tools tie, or every tool has the same count.
- One person logged several use cases: they count once in "by N people".
- The Supabase URL or anon key is not configured (`config.js` placeholders): the page shows the error state with Retry, not a blank page or sample numbers.
- Network error, timeout, or the function is missing because the migration was not run: the error state with Retry.
- A logged-in visitor with an expired session: the dashboard still loads, because it is public.
- A logged-in employee opens the dashboard: they see the company-wide totals, not only their own.
- Many departments, or very long department names, on a 360px screen: no horizontal scroll.

## Acceptance Criteria

- [ ] Logged out, `index.html` shows totals that match a hand calculation from the database (for example the seed data).
- [ ] Logged in as an employee and as a manager, it shows the same company-wide totals.
- [ ] The public numbers match the manager's Team dashboard for the same data.
- [ ] The network response for the public totals contains no titles, problems, names, emails, comments or row ids.
- [ ] With the anon key, a direct `select` on `use_cases` and `profiles` is still refused or returns no rows.
- [ ] The "Sample data" badge is gone and `js/sample-data.js` is no longer loaded by the page.
- [ ] Loading, empty and error (with Retry) states work as described.
- [ ] The layout and look are unchanged apart from the badge, at 360px, 768px and 1280px.
- [ ] The new SQL is a migration in `supabase/migrations/`, with comments that contain no apostrophes.
- [ ] `CLAUDE.md` "Page designs" and the README are updated.
- [ ] Only HTML, CSS and vanilla JavaScript (plus `supabase-js`) are used, with no build tool.
- [ ] The dark green palette is applied through the CSS variables listed above.

## Open Questions

- What should the database return: one function (for example `public_dashboard_totals()`) that returns the finished totals as JSON, or anonymous rows (status, tool, department name, hours, and an anonymised author key) that the page totals with the existing `computeTotals`? The first exposes less. The second reuses more code.
- Should the manager's Team dashboard switch to the same function, so both dashboards always use one source of truth, or keep reading rows directly as it does now?
- Is it acceptable for logged-out visitors to see the department names and the number of distinct people (the "by N people in M departments" note), or should those be hidden publicly?
- Should `js/sample-data.js` be deleted from the repo, or kept for the browser tests and `?state=empty` / `?state=error` manual checks?
- Should the numbers load only once when the page opens (as today), or refresh on a timer or when the tab regains focus?
- Should logged-out visitors get the totals only from the function, with no other new anon grants? (This is the current plan.)
- The seed data (`claude/feature/seed-data-10-use-cases`) is not merged into `main` yet. Should this feature wait for it, so the numbers can be checked against the 14 demo use cases (18.5 h In use)?

## Testing Guidelines

Create a test file(s) in the ./tests folder for the new feature and create meaningful tests for the following cases, without going too heavy:

- Browser tests (added to `tests/index.html`) with a fake Supabase client:
  - the page shows the totals returned by the database, including In-use hours, all-status hours, the four status counts, departments and tools;
  - an empty result shows all zeros and the empty messages;
  - a failed request shows the error message and Retry, and Retry loads again;
  - no sample data is used, and the badge is not on the page.
- A SQL test file, run in the SQL editor in the style of `tests/supabase-database-setup.test.sql`, that prints PASS/FAIL rows for:
  - as anon, the totals function works and its result matches totals computed directly from `use_cases`;
  - as anon, a direct `select` on `use_cases` and `profiles` is refused or returns no rows;
  - the result contains only aggregates (no titles, names, comments or ids);
  - only `In use` rows count towards hours saved, and empty statuses show 0.
- Manual check: open `index.html` logged out and logged in, and compare with `manager-dashboard.html`.
