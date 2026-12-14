# Plan: seed-data-10-use-cases

## Context

[_spec/seed-data-10-use-cases.md](_spec/seed-data-10-use-cases.md) asks for demo data. The course brief requires at least 10 use cases across at least 3 departments, and today the database is empty: no departments, no demo users, no use cases.

User decisions (2026-12-14):
- **Demo box stays removed** from `login.html` (your commit b70e693). The "show demo credentials on the login page" requirement is dropped from the spec and CLAUDE.md. The demo emails are listed in the README. The passwords are never put in the repo.
- **Demo users are created by hand** in Supabase (Authentication → Add user). The seed finds them by email.
- **The seed is a separate file, `supabase/seed.sql`**, not a migration, so a real deployment never gets demo data.
- **The public dashboard stays on `sample-data.js`.** Switching it to real data is a separate feature.

Work happens on `claude/feature/seed-data-10-use-cases` (cut from `main`; it already holds your commit b70e693). Nothing gets committed: you commit with `/commit`.

## Files

```
supabase/seed.sql                      new   departments, demo profiles, 14 use cases
tests/seed-data.test.sql               new   PASS/FAIL checks, SQL editor
_spec/seed-data-10-use-cases.md        edit  record the decisions, drop FR7, answer open questions
CLAUDE.md                              edit  drop the demo-box rule; seed and test notes
README.md                              edit  setup steps 5–6 become: create demo users, run seed
public/css/styles.css                  edit  remove the now-unused .demo-box rules
_plan/seed-data-10-use-cases.md        new   copy of this plan
```

## 1. Demo users (made by you, listed in the seed)

You create these 5 users in Authentication → Add user, with "Auto Confirm User" on and passwords of your choice. The `handle_new_user()` trigger already creates their `profiles` rows. The seed fills in name, department and role.

| Email | Name | Department | Role |
|---|---|---|---|
| demo.manager@example.com | Mila Stojanovska | Engineering | manager |
| demo.ana@example.com | Ana Petrovska | Customer Support | employee |
| demo.marko@example.com | Marko Ilievski | Engineering | employee |
| demo.elena@example.com | Elena Stojanova | Finance | employee |
| demo.ivana@example.com | Ivana Trajkova | Marketing | employee |

The list sits in one `values (...)` block at the top of the seed, so the emails are easy to change.

## 2. `supabase/seed.sql`

The file runs in the SQL editor as one transaction, as `postgres`. The existing triggers already let that role through: `guard_use_case_write()` and `guard_profile_update()` only check `anon`/`authenticated`. RLS, triggers and checks stay untouched. Comments contain no apostrophes. Steps:

1. **Guards.** If `public.use_cases` does not exist, raise "Run the migrations first". If any demo email is missing from `auth.users`, raise one error that lists the missing emails. Nothing is half-written, because the transaction rolls back.
2. **Departments:** `insert … on conflict (name) do nothing` for Customer Support, Engineering, Marketing and Finance (the names `sample-data.js` uses). Departments that already exist are reused.
3. **Profiles:** `update public.profiles` joined to `auth.users` by `lower(email)`, which sets `full_name`, `department_id` and `role`. Only the 5 demo ids are touched.
4. **Use cases: 14 rows with fixed UUIDs** (`5eed0000-0000-4000-8000-0000000000NN`):
   - `insert … on conflict (id) do update` sets the demo values again, but keeps `user_id` and `created_at`. Rows made by real users are never touched.
   - The mix of statuses, tools, departments and hours mirrors `public/js/sample-data.js`:
     - In use 5 (18.5 h), Testing 3, Idea 4, Rejected 2;
     - every tool appears, including Gemini and Other;
     - decimal hours (6.5, 2.5, 1.5) and one 0;
     - authors are the 4 employees, each mostly in their own department.
   - Each row has a realistic English title (under about 60 characters) and a problem. Some reviewed rows have manager comments and some do not; `Idea` rows never do.
   - `created_at = now() - interval 'N days'`, spread over about 4 weeks. 14 rows means the review page's "Show more" (10 per page) is visible.
   - `image_path` is not used, so the seed runs both before and after `employee-manager-features` is merged.
5. **Summary result:** a final `select` returns the departments, profiles and use cases counts, so the run shows what it did.

## 3. `tests/seed-data.test.sql`

The style and helpers (`_test_log`, results table, cleanup) are copied from [tests/supabase-database-setup.test.sql](tests/supabase-database-setup.test.sql). Read-only checks:

- The 14 seed ids exist. Use cases cover at least 3 departments and at least 3 authors.
- All 4 statuses and all 5 tools are present, with at least 3 `In use` rows.
- The `In use` hours of the seed rows add up to 18.5.
- Every seed row has a non-blank title and problem and hours ≥ 0. `Idea` rows have no comment.
- `demo.manager` has role `manager`; the 4 others have `employee`, a full name and a department.
- The departments have no duplicate names.
- RLS, using the same `set local role authenticated` + JWT claims approach as the existing test:
  - a demo employee sees only their own rows;
  - the demo manager sees all 14.
- The header explains the order: migrations → create users → seed → seed again (idempotency) → this test.

## 4. Docs and cleanup

- **README setup steps:** run the migrations; create the 5 demo users (table above, Auto Confirm); run `supabase/seed.sql`; optionally run the test. The demo emails are listed there, but not the passwords.
- **CLAUDE.md:**
  - replace "The login page shows the demo manager's email and password" with "Demo users are created by hand and filled by `supabase/seed.sql`; no credentials on the login page (user decision)";
  - change "Seed data: at least 10 use cases…" to point at `supabase/seed.sql`.
- **Spec:** record the decisions above, remove FR7 and its acceptance line, and move the open questions to "Decided".
- **CSS:** remove the `.demo-box` / `.demo-*` rules in `public/css/styles.css`. They are unused since b70e693.

## Verification

1. In the Supabase SQL editor on the demo project:
   - Run the seed **before** creating the users. Expect a clear error that lists the missing emails, with no data written.
   - Create the 5 users and run the seed. The summary should show 4+ departments, 5 profiles and 14 seed use cases.
   - Run the seed **again**: same counts, no errors.
   - Run `tests/seed-data.test.sql`: every row should be PASS. Run `tests/supabase-database-setup.test.sql` too: it should still pass.
2. In the browser, with `employee-manager-features` merged or checked out:
   - log in as `demo.ana@example.com`: only her rows, with the summary cards filled;
   - log in as `demo.manager@example.com`: the review page lists 14 rows with "Show more", and the Team dashboard shows 18.5 h saved per week.
3. Open `tests/index.html`: the browser tests still pass. CSS-only change.
4. `git status`: changes only on `claude/feature/seed-data-10-use-cases`, uncommitted.
