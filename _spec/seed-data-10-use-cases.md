# Spec for seed-data-10-use-cases

branch: claude/feature/seed-data-10-use-cases

## Summary

The database has tables, triggers and RLS, but no data: no departments, no demo users and no use cases. The course brief requires seed data with at least 10 use cases across at least 3 departments. The login page also needs a working demo manager account. This feature adds a repeatable seed that fills the database with realistic demo data, so the employee list, the manager review queue and the dashboards show meaningful numbers right after setup.

## Functional Requirements

1. The seed adds at least **4 departments** (for example Customer Support, Engineering, Marketing, Finance). Running it again does not create duplicates.
2. The seed provides demo accounts that `profiles` links to:
   - one **demo manager** (`role = 'manager'`), whose email and password are the ones shown in the login page's "Demo account" box;
   - at least **3 demo employees** (`role = 'employee'`), each with a full name and a department.
3. The seed adds at least **10 use cases** that together:
   - belong to at least 3 different departments and at least 3 different employees;
   - use every AI tool at least once (`ChatGPT`, `Claude`, `Copilot`, `Gemini`, `Other`);
   - cover all four statuses (`Idea`, `Testing`, `In use`, `Rejected`), with at least 3 `In use` rows so the hours-saved totals are not trivial;
   - have a title, a problem and `hours_saved_per_week >= 0`, including at least one decimal value (for example 2.5);
   - include manager comments on some reviewed rows (not `Idea`) and none on others;
   - have `created_at` spread over the last few weeks, so "newest first" ordering is visible.
4. Every seeded value respects the existing schema checks, foreign keys, triggers and RLS. The seed does not disable or weaken any of them.
5. The seed is **idempotent**: running it twice leaves the same data, with no duplicate departments, users or use cases and no errors.
6. The seed only touches demo data. It never deletes or changes rows that real users created.
7. The login page's "Demo account" box shows the real demo manager email and password, replacing the `DEMO_MANAGER_EMAIL` / `DEMO_MANAGER_PASSWORD` placeholders.
8. The README explains how to run the seed and in which order relative to the migrations.

## Technical Constraints

- The feature is built only with HTML, CSS and JavaScript (vanilla).
- No other programming language, framework or build tool may be used without asking the user for permission first.
- Database changes are plain SQL files stored in the repo (as `CLAUDE.md` requires for the schema), run in the Supabase SQL editor. No Supabase CLI or npm scripts unless the user approves.
- SQL comments must not contain apostrophes: the Supabase SQL editor misparses them.
- The `service_role` key is never used in frontend code, committed or put in Netlify. If demo users need an admin action, it happens in the Supabase dashboard or the SQL editor.
- The demo manager password is a public demo credential (it is shown on the login page). No real or reused password goes into the repo.
- The use cases' `image_path` column only exists once `employee-manager-features` is merged. The seed must work either way, or this feature waits for that merge.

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

- No new UI. The only visible change is the real demo credentials in the existing "Demo account" box on `login.html`, keeping its current layout and styles.
- The seeded texts are short, realistic and in English, so they read well in the existing tables and phone cards (titles under about 60 characters).

## Possible Edge Cases

- The seed is run before the migrations: it should fail with a clear error, not leave half the data.
- The seed is run twice, or after real users have signed up: no duplicates, and real rows stay untouched.
- A department with the same name already exists (for example created by hand): it is reused, not duplicated.
- A demo user's email already exists in `auth.users` with a different role or department: decide whether the seed fixes it or leaves it alone.
- The demo manager logs in on a fresh database: `profiles.role` must already be `manager`, even though new profiles default to `employee`.
- `In use` rows with `0` hours: allowed, and they must not break the dashboard totals.
- Hours with decimals (2.5, 0.5) must show correctly in the dashboards and lists.
- The `guard_use_case_write()` trigger blocks non-managers from setting status or comment. The seed must run as a role the trigger allows (the SQL editor runs as `postgres`), not through the API.

## Acceptance Criteria

- [ ] After running the migrations and then the seed on an empty project, the database has at least 4 departments, 1 demo manager, at least 3 demo employees and at least 10 use cases across at least 3 departments.
- [ ] All four statuses and all five AI tools appear in the seeded use cases, with at least 3 `In use` rows.
- [ ] Running the seed a second time causes no errors and no duplicate rows.
- [ ] The demo manager can log in with the credentials shown on the login page and sees the seeded use cases on the review page.
- [ ] Each demo employee sees only their own seeded use cases.
- [ ] The public dashboard and the manager dashboard show non-zero totals from the seeded data.
- [ ] No RLS policy, trigger or check is disabled or weakened.
- [ ] No `service_role` key or private secret is in the repo.
- [ ] The README explains how and when to run the seed.
- [ ] Only HTML, CSS and JavaScript are used for the frontend (plus SQL for the database), and the dark green palette is unchanged.

## Open Questions

- How should the demo users be created: by hand in the Supabase dashboard (Authentication, then Add user) with the seed linking to them by email, or fully in SQL by inserting into `auth.users` and `auth.identities`? The SQL route is fully repeatable but depends on Supabase internals.
- What are the demo manager's email and password, and should the employees' passwords also be documented (for example in the README) so graders can log in as an employee?
- Should the seed be a migration in `supabase/migrations/` (runs with the schema) or a separate file such as `supabase/seed.sql` (run only on demo projects)?
- Should the public dashboard (`index.html`) switch from `js/sample-data.js` to the seeded database data in this feature, or stay a separate feature (it needs a public totals function, because logged-out users cannot read `use_cases`)?
- Exactly how many use cases: the minimum of 10, or 12 to 15 so the review page's "Show more" (10 per page) is visible?
- Should this branch wait until `employee-manager-features` is merged into `main`, so the seed runs against the final schema (with `image_path` and the review-lock policies)?
- Should any seeded use case have an image? That would need files in the private Storage bucket, which plain SQL cannot upload.

## Testing Guidelines

Create a test file(s) in the ./tests folder for the new feature and create meaningful tests for the following cases, without going too heavy:

- A SQL test file (run in the SQL editor, in the style of `tests/supabase-database-setup.test.sql`) that prints PASS/FAIL rows for:
  - at least 10 use cases across at least 3 departments and 3 authors;
  - all four statuses and all five AI tools present;
  - the demo manager profile has role `manager`, and the demo employees have role `employee`;
  - every seeded row satisfies the checks (hours >= 0, title and problem not blank).
- Run the seed twice and check that the counts did not change (idempotency).
- Check that `In use` hours sum to the expected total that the dashboards should show.
- Manual check: log in as the demo manager and as one demo employee, and confirm what each one sees.
