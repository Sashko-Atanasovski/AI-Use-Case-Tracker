-- seed-data-10-use-cases: demo departments, demo profiles and 14 demo use cases.
-- Spec: _spec/seed-data-10-use-cases.md
--
-- This is NOT a migration. Run it only on the demo project, after the migrations.
--
-- HOW TO RUN
--   1. Run every file in supabase/migrations/ in timestamp order.
--   2. Supabase dashboard, Authentication, Users, Add user: create the five demo users listed
--      below (Auto Confirm User on, any password you like). Passwords never go in the repo.
--   3. SQL editor: paste this whole file and Run (with nothing selected).
--   4. Optional: run tests/seed-data.test.sql. Every row should say PASS.
--
-- SAFE TO RUN AGAIN
--   * Departments are matched by name and never duplicated.
--   * Only the five demo profiles are updated (name, department, role).
--   * The use cases have fixed ids (5eed0000-...). Running again restores their demo values
--     and keeps their author and created_at. Rows made by real users are never touched.
--   * If something is missing, the script stops with an error before it writes anything.
--
-- The SQL editor runs as postgres, so the write-guard triggers (which only check the anon and
-- authenticated roles) allow the seeded status and manager_comment values. No RLS policy,
-- trigger or check is changed.

-- ---------------------------------------------------------------------------
-- 0. The migrations must have run first
-- ---------------------------------------------------------------------------

do $$
begin
  if to_regclass('public.departments') is null
     or to_regclass('public.profiles') is null
     or to_regclass('public.use_cases') is null then
    raise exception 'Run the SQL files in supabase/migrations first, then run this seed again.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 1. Demo data (edit the emails here if you used different ones)
-- ---------------------------------------------------------------------------

drop table if exists pg_temp.seed_demo_users;
create temp table seed_demo_users (
  email      text primary key,
  full_name  text not null,
  department text not null,
  role       text not null
);

insert into seed_demo_users (email, full_name, department, role) values
  ('demo.manager@example.com', 'Mila Stojanovska', 'Engineering',      'manager'),
  ('demo.ana@example.com',     'Ana Petrovska',    'Customer Support', 'employee'),
  ('demo.marko@example.com',   'Marko Ilievski',   'Engineering',      'employee'),
  ('demo.elena@example.com',   'Elena Stojanova',  'Finance',          'employee'),
  ('demo.ivana@example.com',   'Ivana Trajkova',   'Marketing',        'employee');

-- The mix mirrors public/js/sample-data.js: In use 5 rows (18.5 h), Testing 3, Idea 4,
-- Rejected 2, every AI tool at least once. Each use case belongs to the department of its
-- author. Idea rows never have a manager comment.
drop table if exists pg_temp.seed_use_cases;
create temp table seed_use_cases (
  n            int primary key,
  author_email text not null,
  title        text not null,
  problem      text not null,
  ai_tool      text not null,
  hours        numeric not null,
  status       text not null,
  comment      text,
  days_ago     int not null
);

insert into seed_use_cases (n, author_email, title, problem, ai_tool, hours, status, comment, days_ago) values
  (1,  'demo.ana@example.com',   'Summarise long support tickets before replying',
       'Reading every ticket thread end to end takes most of the morning.',
       'ChatGPT', 4,   'In use',   'Great result, roll it out to the whole team.', 27),
  (2,  'demo.ana@example.com',   'Draft replies to common refund questions',
       'The same refund answers are typed again and again every day.',
       'Claude',  3,   'In use',   null, 25),
  (3,  'demo.marko@example.com', 'Write unit test scaffolds for new modules',
       'Boilerplate tests take a long time and are often skipped.',
       'Copilot', 6.5, 'In use',   'Keep it, and share your prompts with the team.', 23),
  (4,  'demo.ivana@example.com', 'Generate first drafts of campaign emails',
       'Writing three email variants for every campaign is slow.',
       'ChatGPT', 3,   'In use',   null, 21),
  (5,  'demo.elena@example.com', 'Reconcile monthly invoice exports',
       'Matching the invoice exports by hand takes hours at every month end.',
       'Claude',  2,   'In use',   'Approved. Double-check the totals before closing the month.', 19),
  (6,  'demo.marko@example.com', 'Draft release notes from merged pull requests',
       'Release notes take a whole afternoon every sprint.',
       'Copilot', 2,   'Testing',  'Try it for two sprints and report back.', 17),
  (7,  'demo.ivana@example.com', 'Turn blog articles into social media posts',
       'Every article needs four posts for different channels.',
       'ChatGPT', 2.5, 'Testing',  null, 15),
  (8,  'demo.ana@example.com',   'Translate help centre articles',
       'Articles reach other languages weeks after the English version.',
       'Claude',  3,   'Testing',  'Have a native speaker check the first batch.', 13),
  (9,  'demo.elena@example.com', 'Summarise weekly KPI reports for managers',
       'Managers skim long reports and miss the important numbers.',
       'ChatGPT', 1,   'Idea',     null, 11),
  (10, 'demo.marko@example.com', 'Explain legacy code to new joiners',
       'Onboarding on the old billing code takes weeks of questions.',
       'Gemini',  1.5, 'Idea',     null, 9),
  (11, 'demo.ivana@example.com', 'Suggest headlines for landing pages',
       'Coming up with headline options for A/B tests is slow.',
       'Claude',  1,   'Idea',     null, 7),
  (12, 'demo.ana@example.com',   'Tag incoming tickets by topic',
       'Tickets are tagged differently by different people.',
       'Copilot', 0,   'Idea',     null, 5),
  (13, 'demo.elena@example.com', 'Check supplier contracts for missing clauses',
       'The legal review queue for supplier contracts is long.',
       'ChatGPT', 1.5, 'Rejected', 'Legal has to review contracts, so this is not a fit for now.', 3),
  (14, 'demo.marko@example.com', 'Auto-tag incoming bug reports',
       'Bug triage is inconsistent between people.',
       'Other',   1,   'Rejected', 'Accuracy was too low for now.', 1);

-- ---------------------------------------------------------------------------
-- 2. The demo users must exist (stop before writing anything if not)
-- ---------------------------------------------------------------------------

do $$
declare
  v_missing    text;
  v_no_profile text;
begin
  select string_agg(d.email, ', ' order by d.email) into v_missing
  from seed_demo_users d
  where not exists (select 1 from auth.users u where lower(u.email) = lower(d.email));

  if v_missing is not null then
    raise exception 'Create these demo users first (Authentication, Users, Add user, Auto Confirm on): %', v_missing;
  end if;

  -- Users created before the migrations have no profile row (the sign-up trigger did not exist yet).
  select string_agg(d.email, ', ' order by d.email) into v_no_profile
  from seed_demo_users d
  join auth.users u on lower(u.email) = lower(d.email)
  where not exists (select 1 from public.profiles p where p.id = u.id);

  if v_no_profile is not null then
    raise exception 'These demo users have no profile row. Delete them, create them again, then rerun: %', v_no_profile;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Departments (matched by name, never duplicated)
-- ---------------------------------------------------------------------------

insert into public.departments (name)
select distinct d.department from seed_demo_users d
on conflict (name) do nothing;

-- ---------------------------------------------------------------------------
-- 4. Demo profiles: name, department and role (the manager role is set only here)
-- ---------------------------------------------------------------------------

update public.profiles p
set full_name     = d.full_name,
    department_id = dep.id,
    role          = d.role
from seed_demo_users d
join auth.users u          on lower(u.email) = lower(d.email)
join public.departments dep on dep.name = d.department
where p.id = u.id;

-- ---------------------------------------------------------------------------
-- 5. Demo use cases (fixed ids; a second run restores the demo values)
-- ---------------------------------------------------------------------------

insert into public.use_cases
  (id, user_id, title, problem, ai_tool, department_id, hours_saved_per_week,
   status, manager_comment, created_at, updated_at)
select ('5eed0000-0000-4000-8000-' || lpad(s.n::text, 12, '0'))::uuid,
       u.id,
       s.title,
       s.problem,
       s.ai_tool,
       p.department_id,
       s.hours,
       s.status,
       s.comment,
       now() - make_interval(days => s.days_ago),
       now() - make_interval(days => s.days_ago)
from seed_use_cases s
join auth.users u      on lower(u.email) = lower(s.author_email)
join public.profiles p on p.id = u.id
on conflict (id) do update
set title                = excluded.title,
    problem              = excluded.problem,
    ai_tool              = excluded.ai_tool,
    department_id        = excluded.department_id,
    hours_saved_per_week = excluded.hours_saved_per_week,
    status               = excluded.status,
    manager_comment      = excluded.manager_comment;

-- ---------------------------------------------------------------------------
-- 6. What the seed did (expected: 5 demo profiles, 14 use cases, 18.5 hours In use)
-- ---------------------------------------------------------------------------

select
  (select count(*) from public.departments) as departments,
  (select count(*)
     from public.profiles p
     join auth.users u on u.id = p.id
     join seed_demo_users d on lower(d.email) = lower(u.email)) as demo_profiles,
  (select count(*) from public.use_cases where id::text like '5eed0000-%') as demo_use_cases,
  (select sum(hours_saved_per_week)
     from public.use_cases
    where id::text like '5eed0000-%' and status = 'In use') as demo_in_use_hours;
