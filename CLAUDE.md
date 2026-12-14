# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

AI Use-Case Tracker: a web app where employees log how they use AI at work and a manager reviews them. The dashboard shows weekly hours saved by AI, by tool and by department. Backend is Supabase (Auth + Postgres with RLS). Hosting is Netlify, which auto-deploys from `main`. The full brief is `../AI_Use-Case_Tracker_Project_Spec_2026-12-08_08-54-09.pdf`, one level above this repo.

Current state: the app is built as static pages in `public/` (auth, employee use cases, manager review, manager dashboard), with SQL migrations in `supabase/migrations/` and browser tests in `tests/` (open `tests/index.html`). See "Page designs" below for every page.

## Rules (from the user; these override the course brief)

- **Stack: vanilla HTML, CSS and JavaScript only**, plus `supabase-js` as the client. Ask before adding any other language, framework or build tool, including Vite, React, Tailwind and npm build steps. The course brief recommends Vite + React; the user chose plain HTML/JS instead.
- **Never write, commit or push to `main`.** Each feature goes on its own branch `claude/feature/{kebab-name}`, pushed to GitHub. (The brief's `feature/...` naming is replaced by this pattern.)
- **Never open, approve or merge pull requests.** The user merges manually on GitHub.
- `main` must always be deployable.
- UI uses the greenish dark mode palette in `_spec/template.md` (Design section), as CSS variables (`--color-bg`, `--color-primary`, etc.). Do not change it.

## Page designs (keep this section up to date)

**Rule:** any change to a page's layout, sections, controls, nav or responsive behaviour must update this section in the same change. Add new pages here when they are created. The source designs for the logged-in pages are in the design canvas artifact "AI Use-Case Tracker: main page designs" (`https://claude.ai/artifact/Rt8kbV2otfHotTAzbGjLXB`): artboards "Employee: My use cases (logged in)", "Manager: Review queue (logged in)", "Employee phone" and "Dashboard". Where the app and the canvas differ, the notes below win. One difference already exists: the employee page has no "Log a use case" button, by the user's choice.

Shared by every page:

- Sticky header with the logo, "AI Use-Case Tracker" and nav links (the current page uses `aria-current="page"`). Logged-in pages also show a role badge, the user's name and "Log out", which signs out and goes to the public dashboard (`index.html`). Every page a logged-in user can open shows this logged-in header, including the public dashboard, with links by role: managers get Review, Team dashboard, My use cases, Dashboard; employees get My use cases, Dashboard. The footer links to the GitHub repo.
- `<body data-auth="…">` drives `js/page-guard.js`. `guest` is login/register, `optional` is the public dashboard, `employee` is any logged-in user, and `manager` is managers only (employees get sent to `my-use-cases.html`).
- Styles live only in `public/css/styles.css` and use the palette variables. Fonts are Inter (body) and Space Grotesk (headings).
- The page is at most 1280px wide. Breakpoints are 640px (tablet) and 1024px (laptop), and the layout must work at 360px with no sideways scroll. Tap targets are at least 44px.
- Status is always written out. Pills (`.status-badge--idea|testing|in-use|rejected`) are tinted with `color-mix()`: Idea neutral, Testing warning, In use primary, Rejected error.
- The DOM is built with `textContent`/`createElement` (helpers in `js/ui-helpers.js`, including `icon()`/`iconButton()`), never `innerHTML` with data.

Pages in `public/`:

- **`index.html`: public dashboard** (`optional`). Header: logged out it shows Dashboard, Register and Log in (Register and Log in stay hidden until the session check ends, so they never flash for a logged-in user). Logged in it becomes the same header as the other app pages (`data-app-class` adds `nav--app` / `nav-links--app`; `data-auth-when="in|out"` and `data-manager-only` pick the items), with Dashboard as the current page. If the check fails it falls back to the logged-out header. Eyebrow, h1 "AI Use Case Tracker", lead (no badge). Three total cards: Hours saved / week (In use only), Hours logged / week (all statuses), Use cases logged. A breakdown follows: use cases by status, hours saved by department, and the most used AI tools. Real data comes from the database function `dashboard_totals()` (totals only, so it also works logged out), via `Dashboard.loadTotals` and `DashboardLogic.normalizeTotals`. The 14 sample rows now live in `tests/sample-data.js` as a test fixture only.
- **`login.html`** (`guest`). A centred card with h1 "Log in", email, password with a show/hide toggle, a full-width primary "Log in" button, and a "Register" link. Below it is the **Demo account** box with the demo manager's email and password. This box is a grading requirement: never remove it.
- **`register.html`** (`guest`). h1 "Create account" with full name, email, department (dropdown loaded from `departments`), password (hint "At least 6 characters") and confirm password, both with show/hide. Then a full-width "Create account" button and a "Log in" link. Sign-up sends `emailRedirectTo` = `my-use-cases.html` on the same site, so if Supabase asks for email confirmation, the link logs the user in there. An expired link ends on the login page with a message. This needs the site in Supabase → Authentication → URL Configuration → Redirect URLs.
- **`my-use-cases.html`: employee landing page** (`employee`):
  - h1 "My AI use cases" plus lead.
  - Four summary cards: Hours saved / week (In use only, in primary colour), Logged, Waiting for review (Idea or Testing), In use. They show 2×2 on phones and 4 across from 640px.
  - A two-column flex layout. On the **left** is the always-visible form card "Log a new use case" / "Takes under a minute.":
    - fields: Title; Problem it solves (textarea); AI tool as round radio pills; Department and Hours saved / week side by side (stacked on phones); optional image;
    - a note box saying new entries start as Idea;
    - a full-width 48px "Save use case" button.
  - Edit uses the same form: heading "Edit use case", green border, read-only status and comment, "Save changes" and "Cancel editing". There is **no "Log a use case" button**.
  - On the **right** is "Logged by me" / "Newest first", a table in a card. Columns: Use case (title + problem + "View image"), Tool, Hrs/wk, Status pill, Manager comment ("—" when empty), and edit/delete icon buttons. A reviewed row shows a lock and "Reviewed" instead. The row being edited is highlighted.
  - Phones (<640px): the form sits above the list. Rows become cards: title + pill, "Tool · N h / week", a "Manager: …" comment box, then actions.
  - From 1024px the form is sticky.
- **`review.html`: manager landing page** (`manager`):
  - h1 "Team AI use cases" plus lead, with a green **"Preview charts"** button (chart icon) at the top right that links to `manager-dashboard.html?view=charts`.
  - Section "Review queue" with filters on the right: Search (title or author), Status, Department (loaded from the database).
  - A table in a card. Columns: Author (name + department), Use case (title + "Logged 12 Dec" + problem + "View image"), Tool, Hrs/wk, Status `<select>` tinted by status, Manager comment (input, max 500) + Save button. Save is primary when something changed, and an outlined "Saved" otherwise.
  - Footer: "Showing X of Y, newest first" + "Show more" (10 rows per page).
  - Below 1024px the rows become cards. On tablets the status select sits at the top right of each card.
- **`manager-dashboard.html`: Team dashboard** (`manager`):
  - h1 "Team dashboard" plus lead, with a green "Show charts" / "Show tables" toggle (with icon).
  - The same three total cards as the public dashboard, then status, department and tool breakdowns. These are tables by default and Chart.js bar charts after the toggle, with values written on the bars.
  - It uses the same source as the public dashboard: `UseCaseService.dashboardTotals()` calls `dashboard_totals()`, so the two dashboards always show the same numbers.
  - `?view=charts` opens on the charts. If Chart.js fails to load, the tables stay and a note says so.

## Spec workflow

- `/spec <short feature hint>` ([.claude/skills/spec/SKILL.md](.claude/skills/spec/SKILL.md)) creates `_spec/{feature-name}.md` from [_spec/template.md](_spec/template.md) on a new branch `claude/feature/{feature-name}` cut from `origin/main`, then commits and pushes only that file. Its reply is only the spec path, branch and file name, not the spec content.
- Feature names are lowercase kebab-case, roughly 2–5 words.
- Before implementing a feature, read its spec in `_spec/`. Each spec puts its tests in `./tests/`. No test runner has been chosen yet: ask before adding one that needs a build tool or npm.

## Data model (Supabase; keep these exact table names)

- `departments`: `id` uuid PK, `name` text.
- `profiles`: `id` uuid PK → `auth.users`, `full_name`, `department_id` → departments, `role` (`employee` | `manager`, default `employee`), `created_at`.
- `use_cases`: `id`, `user_id` → profiles, `title` and `problem` (both required), `ai_tool` (`ChatGPT` | `Claude` | `Copilot` | `Gemini` | `Other`), `department_id`, `hours_saved_per_week` (numeric ≥ 0), `status` (`Idea` | `Testing` | `In use` | `Rejected`, default `Idea`), `manager_comment`, `created_at`, `updated_at` (updated on every change).

Store the schema, triggers and RLS policies as SQL under `supabase/migrations/`, so the database can be rebuilt from the repo.

## Security model (enforced in the database, not the UI)

- RLS is on for every table. Hiding a button is not security.
- Employees can only select, insert, update and delete their own `use_cases`. They cannot change `status` or `manager_comment`, even on their own rows. RLS is per row, not per column, so enforce this with a trigger or database function. Explain the options to the user before writing one.
- Managers can read all use cases and update `status` and `manager_comment`.
- New profiles always get role `employee`, and users cannot change their own role. The manager role is set by hand in the Supabase dashboard.
- Everyone can read `departments`, even when logged out, because the register form lists them (migration `20261213140000_departments_for_register.sql`). Nobody can change departments through the API.
- Anyone, logged out too, can call `public.dashboard_totals()` (migration `20261215120000_dashboard_totals.sql`). It is `security definer` with a fixed `search_path` and returns aggregates only: no rows, ids, titles, problems, names, emails or comments. Logged-out visitors still cannot read `use_cases` or `profiles`. Keep its JSON in the same shape as `DashboardLogic.computeTotals`.
- The frontend uses only the Supabase anon/publishable key. The `service_role` key never goes into frontend code, the repo or Netlify. `.env` is gitignored, and a `.env.example` with variable names only is committed.

## App requirements to keep in mind

- Pages behind login redirect to the login page when the user is logged out.
- Employee "My use cases" list: newest first, own rows only. The department dropdown loads from the database.
- Manager review: all use cases with the author's name, filters by status and department, status change, and comment.
- Manager dashboard: total hours/week counting only status `In use`, count per status, hours by department, and the most used AI tools. Cards or tables are enough; charts are optional.
- Demo users (1 manager, 4 employees, emails listed in the README) are created by hand in Supabase → Authentication, never in SQL. The login page shows **no** demo credentials (user decision, 2026-12-14), and passwords never go into the repo.
- Seed data lives in `supabase/seed.sql` (not a migration; demo project only): 4 departments, the demo profiles, and 14 use cases with fixed ids `5eed0000-…` across 4 departments. It must stay idempotent and never touch real users' rows. `tests/seed-data.test.sql` checks it. The footer links to the GitHub repo.
- Netlify needs `public/_redirects` containing `/* /index.html 200`, otherwise refreshing a deep link returns 404. Without a build tool, decide with the user how the Supabase URL and anon key reach the browser, because `VITE_*` env vars need Vite.
- The course also requires at least one custom skill in `.claude/skills/<skill-name>/SKILL.md` for a task repeated in this project.
