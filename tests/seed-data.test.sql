-- Tests for seed-data-10-use-cases (see _spec/seed-data-10-use-cases.md, Testing Guidelines).
--
-- HOW TO RUN
--   1. Run the migrations, create the five demo users, then run supabase/seed.sql.
--   2. Run supabase/seed.sql a second time (this checks that a rerun changes nothing).
--   3. Supabase dashboard, SQL editor: paste this whole file and Run (with nothing selected).
--   4. The result table lists every test as PASS or FAIL. The first row is the summary.
--
-- HOW IT WORKS
--   * Read only: it checks the seeded rows and writes nothing except its own helper functions,
--     which it drops again at the end.
--   * Visibility checks impersonate the demo users the same way the API does it:
--     set local role authenticated plus the JWT claims that auth.uid() reads.
--   * Results are collected in the transaction-local setting test.log.

-- Leftovers from an earlier run that stopped half way
drop function if exists public._seed_test_equals(text, text, text);
drop function if exists public._seed_test_log(text, boolean, text);

select set_config('test.log', '', true);

create function public._seed_test_log(p_name text, p_ok boolean, p_detail text default '')
returns void language plpgsql as $$
begin
  perform set_config('test.log',
    coalesce(current_setting('test.log', true), '')
      || case when coalesce(p_ok, false) then 'PASS' else 'FAIL' end
      || chr(31) || p_name
      || chr(31) || replace(coalesce(p_detail, ''), chr(10), ' ')
      || chr(30),
    true);
end $$;

-- The statement must succeed and return one value equal to p_expected (compared as text).
create function public._seed_test_equals(p_name text, p_sql text, p_expected text)
returns void language plpgsql as $$
declare v text;
begin
  execute p_sql into v;
  perform public._seed_test_log(p_name, v is not distinct from p_expected,
    'got ' || coalesce(v, 'null') || ', expected ' || coalesce(p_expected, 'null'));
exception when others then
  perform public._seed_test_log(p_name, false, sqlstate || ': ' || sqlerrm);
end $$;

-- Ids of the demo users, read once as postgres
select set_config('test.manager', coalesce((select id::text from auth.users where lower(email) = 'demo.manager@example.com'), ''), true);
select set_config('test.ana',     coalesce((select id::text from auth.users where lower(email) = 'demo.ana@example.com'), ''), true);

-- ---------------------------------------------------------------------------
-- The seeded use cases (as postgres)
-- ---------------------------------------------------------------------------

select public._seed_test_equals('14 demo use cases exist (fixed ids, no duplicates after a rerun)',
  $q$select count(*) from public.use_cases where id::text like '5eed0000-%'$q$, '14');

select public._seed_test_equals('demo use cases cover at least 3 departments',
  $q$select (count(distinct department_id) >= 3)::text from public.use_cases where id::text like '5eed0000-%'$q$, 'true');

select public._seed_test_equals('demo use cases have at least 3 different authors',
  $q$select (count(distinct user_id) >= 3)::text from public.use_cases where id::text like '5eed0000-%'$q$, 'true');

select public._seed_test_equals('all four statuses are present',
  $q$select string_agg(distinct status, ',' order by status) from public.use_cases where id::text like '5eed0000-%'$q$,
  'Idea,In use,Rejected,Testing');

select public._seed_test_equals('all five AI tools are present',
  $q$select string_agg(distinct ai_tool, ',' order by ai_tool) from public.use_cases where id::text like '5eed0000-%'$q$,
  'ChatGPT,Claude,Copilot,Gemini,Other');

select public._seed_test_equals('at least 3 use cases are In use',
  $q$select (count(*) >= 3)::text from public.use_cases where id::text like '5eed0000-%' and status = 'In use'$q$, 'true');

select public._seed_test_equals('In use hours add up to 18.5 (what the dashboards should show)',
  $q$select sum(hours_saved_per_week)::numeric(10,2)::text from public.use_cases
     where id::text like '5eed0000-%' and status = 'In use'$q$, '18.50');

select public._seed_test_equals('at least one decimal hours value (for example 2.5)',
  $q$select (count(*) > 0)::text from public.use_cases
     where id::text like '5eed0000-%' and hours_saved_per_week <> trunc(hours_saved_per_week)$q$, 'true');

select public._seed_test_equals('every demo use case has a title, a problem and hours of 0 or more',
  $q$select count(*) from public.use_cases
     where id::text like '5eed0000-%'
       and (btrim(title) = '' or btrim(problem) = '' or hours_saved_per_week < 0)$q$, '0');

select public._seed_test_equals('Idea use cases have no manager comment',
  $q$select count(*) from public.use_cases
     where id::text like '5eed0000-%' and status = 'Idea' and manager_comment is not null$q$, '0');

select public._seed_test_equals('some reviewed use cases have a manager comment and some do not',
  $q$select (count(*) filter (where manager_comment is not null) > 0
          and count(*) filter (where manager_comment is null) > 0)::text
     from public.use_cases where id::text like '5eed0000-%' and status <> 'Idea'$q$, 'true');

select public._seed_test_equals('each demo use case belongs to the department of its author',
  $q$select count(*) from public.use_cases uc join public.profiles p on p.id = uc.user_id
     where uc.id::text like '5eed0000-%' and uc.department_id is distinct from p.department_id$q$, '0');

select public._seed_test_equals('created_at is spread out (newest first is visible)',
  $q$select (count(distinct created_at::date) >= 10)::text from public.use_cases where id::text like '5eed0000-%'$q$, 'true');

-- ---------------------------------------------------------------------------
-- Departments and demo profiles (as postgres)
-- ---------------------------------------------------------------------------

select public._seed_test_equals('the four demo departments exist',
  $q$select count(*) from public.departments
     where name in ('Customer Support', 'Engineering', 'Marketing', 'Finance')$q$, '4');

select public._seed_test_equals('department names are not duplicated',
  $q$select count(*) - count(distinct lower(btrim(name))) from public.departments$q$, '0');

select public._seed_test_equals('the demo manager has role manager',
  $q$select p.role from public.profiles p join auth.users u on u.id = p.id
     where lower(u.email) = 'demo.manager@example.com'$q$, 'manager');

select public._seed_test_equals('the four demo employees have role employee, a name and a department',
  $q$select count(*) from public.profiles p join auth.users u on u.id = p.id
     where lower(u.email) in ('demo.ana@example.com', 'demo.marko@example.com',
                              'demo.elena@example.com', 'demo.ivana@example.com')
       and p.role = 'employee' and btrim(coalesce(p.full_name, '')) <> '' and p.department_id is not null$q$, '4');

-- ---------------------------------------------------------------------------
-- What each demo user sees (RLS)
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims',
  json_build_object('sub', current_setting('test.ana'), 'role', 'authenticated')::text, true);
set local role authenticated;

select public._seed_test_equals('a demo employee (Ana) sees only her own use cases',
  $q$select count(*) filter (where user_id <> auth.uid())::text || ' others, '
          || count(*) filter (where id::text like '5eed0000-%')::text || ' demo rows'
     from public.use_cases$q$, '0 others, 4 demo rows');

reset role;
select set_config('request.jwt.claims',
  json_build_object('sub', current_setting('test.manager'), 'role', 'authenticated')::text, true);
set local role authenticated;

select public._seed_test_equals('the demo manager sees all 14 demo use cases',
  $q$select count(*) from public.use_cases where id::text like '5eed0000-%'$q$, '14');

-- ---------------------------------------------------------------------------
-- Clean up and show the results
-- ---------------------------------------------------------------------------

reset role;
select set_config('request.jwt.claims', '', true);

drop function public._seed_test_equals(text, text, text);
drop function public._seed_test_log(text, boolean, text);

with entries as (
  select e, n
  from unnest(string_to_array(current_setting('test.log'), chr(30))) with ordinality as t(e, n)
  where e <> ''
),
results as (
  select n,
         split_part(e, chr(31), 1) as result,
         split_part(e, chr(31), 2) as test,
         split_part(e, chr(31), 3) as detail
  from entries
)
select 0 as n,
       case when count(*) filter (where result = 'FAIL') = 0 then 'ALL PASS' else 'FAILURES' end as result,
       count(*) filter (where result = 'PASS') || ' passed, '
         || count(*) filter (where result = 'FAIL') || ' failed' as test,
       '' as detail
from results
union all
select n, result, test, detail from results
order by n;
