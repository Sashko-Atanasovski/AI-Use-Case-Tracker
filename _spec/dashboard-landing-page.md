# Spec for dashboard-landing-page

branch: claude/feature/dashboard-landing-page

## Summary

A public Dashboard page that is the app's landing page: the first thing anyone sees at the site root, before logging in. It shows totals for every use case logged by every user: hours saved per week, how many use cases there are per status, hours saved by department and the most used AI tools. It shows how much time the company saves with AI and leads visitors to log in. The pages for logging and reviewing use cases stay behind login.

## Functional Requirements

1. The Dashboard is served at the site root (`/`) and opens without logging in.
2. The header shows the app logo and name, a "Dashboard" link marked as the current page, and a "Log in" button that goes to the login page.
3. Logged-in users can also open the Dashboard from a "Dashboard" link in their own navigation.
4. Above the cards, the page shows a small line ("Totals from every use case, logged by every employee"), the heading **"AI Use Case Tracker"**, and a short intro sentence.
5. Every value on the page is calculated from all use cases of all users, never only the current user's.
6. **Hours saved / week** card: the sum of `hours_saved_per_week` for use cases with status `In use` only, with the note "Sum of the N use cases with status In use".
7. **Hours logged / week, all statuses** card: the sum of `hours_saved_per_week` for all use cases, whatever their status, with the note "Sum of all N use cases, including ideas".
8. **Use cases logged** card: the total number of use cases, plus how many distinct people logged them and how many departments they come from.
9. **Use cases by status** card: one count each for `Idea`, `Testing`, `In use` and `Rejected`, always in that order, and showing 0 when a status has no use cases.
10. **Hours saved by department** card: for each department, the sum of `hours_saved_per_week` of its `In use` use cases. Highest first, each with its value in hours and a bar whose length is relative to the highest value.
11. **Most used AI tools** card: the number of use cases per `ai_tool` (all statuses), ranked highest first. Tools with the same count share a rank and appear on one line (e.g. "Gemini, Other · 1 each").
12. Hours are shown with at most one decimal place and an "h" unit (e.g. `18.5 h`, `7 h`).
13. While the data loads, the page shows a loading state in each card instead of zeros.
14. If the data cannot be loaded, the page shows a short error message and a way to retry. It never shows made-up or stale numbers as if they were real.
15. The page never shows a single use case's title, problem, author name or manager comment. It shows only totals.
16. The footer links to the project's GitHub repo.

## Technical Constraints

- The feature is built only with HTML, CSS and JavaScript (vanilla).
- No other programming language, framework or build tool may be used without asking the user for permission first.
- Data comes from Supabase through `supabase-js`, using only the anon/publishable key. The `service_role` key is never used.
- Row Level Security on `use_cases` stays as it is: logged-out visitors must not be able to read rows. Totals reach the page only through a database function or view that returns totals and nothing else (to be designed with the user, see Open Questions). It is stored as SQL under `supabase/migrations/`.
- The page must work on Netlify as a deep link (`public/_redirects` with `/* /index.html 200`).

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

Feature-specific UI notes:

- Approved mock-up: the "Landing: Dashboard" frame on the design canvas https://claude.ai/artifact/Rt8kbV2otfHotTAzbGjLXB. There is no "Using AI at work?" log-in band at the bottom; the "Log in" button is only in the header.
- Headings use Space Grotesk, body text uses Inter. The big numbers are 48px Space Grotesk. The "Hours saved / week" number uses `--color-primary`.
- Cards use `--color-surface`, a 1px `--color-border` border and 16px rounded corners. The small status tiles inside the status card use `--color-surface-2`.
- Status colours (the label always shows the status name too, so meaning never depends on colour alone): Idea = `--color-text`, Testing = `--color-warning`, In use = `--color-primary`, Rejected = `--color-error`.
- Department bars: 8px tall, `--color-primary` on a `--color-surface-2` track, rounded ends. Values are written in text colour next to the department name.
- Responsive, mobile-first, with `<meta name="viewport" content="width=device-width, initial-scale=1">`:

| Device | Width      | Layout                                                                 |
| ------ | ---------- | ---------------------------------------------------------------------- |
| Phone  | < 640px    | All cards in one column; header shows logo and "Log in", nav collapses |
| Tablet | 640–1023px | Total cards and breakdown cards in two columns                         |
| Laptop | ≥ 1024px   | Three total cards in one row, three breakdown cards in one row         |

- No horizontal page scroll at 360px wide. Tap targets (nav links, "Log in", retry) are at least 44px.

## Possible Edge Cases

- No use cases at all: every number shows 0 or `0 h`, the status card shows four zeros, and the department and tool cards show "No use cases logged yet" instead of empty bars.
- No use case is `In use`: "Hours saved / week" shows `0 h`, and every department bar is empty or the card shows "No hours saved yet".
- A department has no `In use` use cases (see Open Questions on whether it is listed).
- A department exists but no one is in it, or a use case has no department.
- Decimal hours that add up to long numbers (e.g. 0.1 + 0.2) must still show one decimal place.
- `hours_saved_per_week` of 0 counts toward the use case count but adds nothing to the hours.
- Several tools tie for a rank; every tool has the same count.
- A user who has logged several use cases counts as one person in "by N people".
- Network or Supabase error, or the request times out.
- A logged-in visitor's session has expired: the Dashboard still loads, because it is public.
- Very long department names wrap without pushing the value off the card on a 360px screen.

## Acceptance Criteria

- [ ] Opening the site root while logged out shows the Dashboard without redirecting to login.
- [ ] The heading reads "AI Use Case Tracker" and sits above the cards.
- [ ] Every number matches a hand calculation from all users' use cases in the seed data.
- [ ] "Hours saved / week" counts only `In use` use cases; "Hours logged / week, all statuses" counts every use case.
- [ ] All four statuses always appear, including those with 0 use cases.
- [ ] Departments and tools are ranked highest first, and tied tools share one line.
- [ ] No title, problem, author name or comment from any use case appears on the page or in the network response.
- [ ] A logged-out visitor still cannot read `use_cases` rows directly through the anon key (RLS is unchanged).
- [ ] The "Log in" button goes to the login page; logged-in users have a "Dashboard" link in their navigation.
- [ ] There is no "Using AI at work?" band.
- [ ] Loading, empty and error states are shown as described.
- [ ] The layout follows the phone/tablet/laptop table, with no horizontal scroll at 360px, and tap targets are at least 44px.
- [ ] Only HTML, CSS and vanilla JavaScript (plus `supabase-js`) are used, with no build tool.
- [ ] The dark green palette is applied through the CSS variables listed above.

## Open Questions

- How do logged-out visitors get the totals? A Postgres function such as `dashboard_totals()` callable by the anon role, or a view that only returns totals? This waits for the database work the user plans to do later.
- Keep both hour cards ("In use only" and "all statuses"), or only one?
- Should "Hours saved by department" list departments with 0 `In use` hours, or hide them?
- Should "Most used AI tools" count all statuses (current design) or only `In use`?
- After logging in, where does the user land: the Dashboard, or their own "My use cases" page (employees) / Review page (managers)?
- Do the numbers load only once when the page opens, or refresh on a timer?
- `CLAUDE.md` still describes the dashboard as a manager-only page; the user will update it later.

## Testing Guidelines

Create a test file(s) in the ./tests folder for the new feature and create meaningful tests for the following cases, without going too heavy:

- Totals from a small fixed list of use cases: In-use hours, all-status hours, use case count, distinct people and departments.
- Status counts always include all four statuses, with 0 for missing ones.
- Hours by department use only `In use` rows, are sorted highest first, and bar widths are relative to the highest value.
- Tool ranking groups tied counts on one line.
- Empty list: all zeros and the "No use cases logged yet" messages, with no errors.
- Hour formatting: `18.5` → `18.5 h`, `7` → `7 h`, `0.1 + 0.2` → `0.3 h`.
- A failed data request shows the error message and a retry, not zeros.
- As a logged-out visitor with the anon key, the totals load and a direct `select` on `use_cases` returns no rows.
