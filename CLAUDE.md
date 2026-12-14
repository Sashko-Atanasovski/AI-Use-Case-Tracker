# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

AI Use-Case Tracker: a web app where employees log how they use AI at work and a manager reviews them. The dashboard shows weekly hours saved by AI, by tool and by department. Backend is Supabase (Auth + Postgres with RLS). Hosting is Netlify, which auto-deploys from `main`. The full brief is `../AI_Use-Case_Tracker_Project_Spec_2026-12-08_08-54-09.pdf`, one level above this repo.

Current state: no application code yet. The repo holds only the `/spec` skill and the spec template.

## Rules (from the user; these override the course brief)

- **Stack: vanilla HTML, CSS and JavaScript only**, plus `supabase-js` as the client. Ask before adding any other language, framework or build tool, including Vite, React, Tailwind and npm build steps. The course brief recommends Vite + React; the user chose plain HTML/JS instead.
- **Never write, commit or push to `main`.** Each feature goes on its own branch `claude/feature/{kebab-name}`, pushed to GitHub. (The brief's `feature/...` naming is replaced by this pattern.)
- **Never open, approve or merge pull requests.** The user merges manually on GitHub.
- `main` must always be deployable.
- UI uses the greenish dark mode palette in `_spec/template.md` (Design section), as CSS variables (`--color-bg`, `--color-primary`, etc.). Do not change it.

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
