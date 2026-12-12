# Plan: supabase-database-setup

## Context

[_spec/supabase-database-setup.md](_spec/supabase-database-setup.md) defines the Supabase database: the `departments`, `profiles` and `use_cases` tables, the triggers, and the RLS rules. Every other feature depends on it: the login/register stubs on `claude/feature/login-register-forms`, and the dashboard that currently runs on sample data. Security has to live in the database, because anyone holding the anon key can call the API from the browser console.

User decisions (2026-12-12):
- **status / manager_comment protection:** a `BEFORE INSERT OR UPDATE` trigger that **rejects** the request with an error. It does not silently reset the values.
- **Tests:** one **SQL script** in `./tests`, pasted into the Supabase SQL editor. It impersonates users, prints PASS/FAIL and rolls back. No npm, keys or passwords.
- **Scope:** only the spec. There is no department or use-case seed, and no `dashboard_totals()`; those become their own features.
- Employees can edit and delete their own use cases at any status. Only `status` and `manager_comment` stay locked.

Defaults for the spec's other open questions. I'll record these in the spec:
- The sign-up trigger fills `full_name` and `department_id` from the sign-up metadata. The register form already sends `options.data.{full_name, department_id}`. The trigger never reads `role`.
- Users can update their own `full_name` and `department_id`, but not `role`, `id` or `created_at`.
- Employees read only their own profile. Managers read all profiles, so they can show author names.
- Managers cannot delete other people's use cases. They update only `status` and `manager_comment`.
- A use case's `department_id` can be any department.
- Deleting a user cascades to their profile and use cases. A department that is still referenced cannot be deleted (`on delete restrict`).
- `ai_tool`, `department_id` and `hours_saved_per_week` are required (`hours` defaults to 0). Hours must be between 0 and 168, the number of hours in a week.

Work stays on `claude/feature/supabase-database-setup`. Nothing gets committed or pushed, `CLAUDE.md` isn't touched, and `public/js/config.js` stays empty until you add your project URL and anon key.

## Files to create

```
supabase/migrations/20261212120000_create_tables.sql   tables, constraints, indexes
supabase/migrations/20261212120100_functions_triggers.sql  is_manager(), updated_at, new-user profile, role + review-field guards
supabase/migrations/20261212120200_rls_policies.sql    enable RLS + all policies
tests/supabase-database-setup.test.sql                 SQL-editor test script (begin … rollback)
.env.example                                           SUPABASE_URL= / SUPABASE_ANON_KEY= (names only)
_plan/supabase-database-setup.md                       copy of this plan
```
Edit: `_spec/supabase-database-setup.md`, where Open Questions becomes a list of the decisions above.

## Implementation

### 1. Tables (`…_create_tables.sql`)
- `departments`: `id uuid pk default gen_random_uuid()`, `name text not null unique check (btrim(name) <> '')`.
- `profiles`: `id uuid pk references auth.users(id) on delete cascade`, `full_name text`, `department_id uuid references departments(id) on delete restrict`, `role text not null default 'employee' check (role in ('employee','manager'))`, `created_at timestamptz not null default now()`.
- `use_cases`: `id uuid pk default gen_random_uuid()`, `user_id uuid not null default auth.uid() references profiles(id) on delete cascade`, `title` / `problem text not null check (btrim(...) <> '')`, `ai_tool text not null check (in 'ChatGPT','Claude','Copilot','Gemini','Other')`, `department_id uuid not null references departments(id) on delete restrict`, `hours_saved_per_week numeric not null default 0 check (between 0 and 168)`, `status text not null default 'Idea' check (in 'Idea','Testing','In use','Rejected')`, `manager_comment text`, `created_at` / `updated_at timestamptz not null default now()`.
- Indexes: `use_cases(user_id)`, `use_cases(department_id)`, `use_cases(status)`, `use_cases(created_at desc)`.

### 2. Functions and triggers (`…_functions_triggers.sql`)
All functions use `set search_path = ''` and fully qualified names.
- `public.is_manager()`: `stable security definer`, returns `exists (select 1 from public.profiles where id = auth.uid() and role = 'manager')`. Policies use it. Because it is `security definer`, the profiles policy doesn't recurse.
- `set_updated_at()`: `BEFORE UPDATE` on `use_cases`, sets `new.updated_at = now()`.
- `handle_new_user()`: `security definer`, `AFTER INSERT` on `auth.users`. Inserts a profile with `full_name` (trimmed, empty → null) and `department_id` from `raw_user_meta_data`. An invalid or unknown department id becomes null, so sign-up never fails. Role is left at the default, `employee`. Execute is revoked from `public`, `anon` and `authenticated`.
- `guard_profile_update()`: `BEFORE UPDATE` on `profiles`. When the caller is an API role (`current_user in ('anon','authenticated')`), changing `role`, `id` or `created_at` raises `42501`. The Supabase dashboard / SQL editor runs as `postgres`, so you can still promote the demo manager there by hand.
- `guard_use_case_write()`: `BEFORE INSERT OR UPDATE` on `use_cases`. It applies only to API roles:
  - Insert by a non-manager: `status <> 'Idea'` or a non-null `manager_comment` → error.
  - Update, any API user: changing `id`, `user_id` or `created_at` → error.
  - Update by a non-manager: changing `status` or `manager_comment` → error "Only managers can change status or manager_comment".
  - Update by a manager on someone else's row: any change other than `status` / `manager_comment` / `updated_at` → error. This compares `to_jsonb(new)` and `to_jsonb(old)` minus those keys.
  - All errors use `errcode '42501'`, so supabase-js returns a normal error object.

### 3. RLS (`…_rls_policies.sql`)
- `enable row level security` on all three tables. Every policy is `to authenticated` and uses `(select auth.uid())`. The anon role gets no policies, so it sees no rows.
- `departments`: `select using (true)`. No write policies.
- `profiles`: select `id = auth.uid() or is_manager()`; update `using/with check (id = auth.uid())`. No insert or delete policies: profiles come only from the trigger.
- `use_cases`:
  - select: `user_id = auth.uid() or is_manager()`
  - insert: `with check (user_id = auth.uid())`
  - update (owner): `using/with check (user_id = auth.uid())`
  - update (manager): `using/with check (is_manager())`
  - delete: `using (user_id = auth.uid())`

### 4. Tests (`tests/supabase-database-setup.test.sql`)
- The SQL editor runs the whole file as one transaction: any error outside a test rolls everything back. A trailing `rollback;` would hide the results table, because the editor shows only the last statement's output. So instead, the script deletes its own test users and department at the end and then selects the results. Results are collected in a transaction-local setting (`test.log`), through helper functions `_test_log`, `_test_raises`, `_test_rowcount` and `_test_equals`. These are created at the start and dropped at the end.
- Setup, as `postgres`: one department; three `auth.users` rows (employee A, employee B, and a manager who signs up with `role: 'manager'` in metadata); the manager is then promoted with a direct update.
- To impersonate a user, a statement pair switches roles: `set local role authenticated; select set_config('request.jwt.claims', '{"sub":"<uuid>","role":"authenticated"}', true);`. The equivalent with `anon` covers logged-out requests. `reset role;` goes back to postgres.
- Each case is one helper call that records PASS/FAIL. `_test_raises` passes only when the statement fails with the expected SQLSTATE (42501 for permission or RLS, 23514 for a check, 23502 for not null), so a typo can't pass by accident.
- Cases:
  - A new profile gets role `employee` even when the metadata says manager, and takes `full_name` / `department_id` from the metadata.
  - Employee A inserts, reads, updates and deletes their own use case. For `updated_at`, A sends `updated_at = '2000-01-01'` with an edit, and the test checks that the database replaced it with `now()`.
  - Employee B can't see A's row, and B's update or delete of it affects 0 rows.
  - B can't insert a row with `user_id` = A.
  - A can't insert with `status = 'In use'` or a `manager_comment`, and can't change either on update.
  - A can't change their own `role`.
  - The manager reads every row, changes `status` and `manager_comment` on A's row, and can't change A's `title`.
  - Invalid `ai_tool`, wrong-case `status`, negative hours and a blank `title` are rejected.
  - A logged-in user reads `departments`. `anon` gets 0 rows from all three tables.
- The final statement before the rollback is `select name, ok, detail from test_results order by id`, which shows a table in the SQL editor.

### 5. Other
- `.env.example`: variable names only, with a comment that the browser actually reads them from `public/js/config.js` (anon key only, never `service_role`).
- Copy this plan to `_plan/supabase-database-setup.md`, and update the spec's Open Questions with the decisions.

## Verification
1. In the Supabase dashboard → SQL editor, run the three migration files in timestamp order. They should run without errors.
2. Run `tests/supabase-database-setup.test.sql`. Every row should show `ok = true`, and afterwards no test users or departments should remain.
3. Table Editor: all 3 tables show "RLS enabled". Running Advisors → Security should report no RLS or `search_path` warnings for these objects.
4. Manual check: create a user through Authentication → Add user, check that a `profiles` row appears with role `employee`, then set it to `manager` in the dashboard.
5. Search the repo for `service_role` and for any key values. Only `.env.example` names should turn up. `git status` should show only the new or edited files on `claude/feature/supabase-database-setup`, with nothing committed.
