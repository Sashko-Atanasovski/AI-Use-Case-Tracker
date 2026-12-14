-- Tests for public-dashboard-real-data (see _spec/public-dashboard-real-data.md, Testing Guidelines).
--
-- HOW TO RUN
--   1. Apply every file in supabase/migrations/ first, including 20261215120000_dashboard_totals.sql.
--   2. Supabase dashboard, SQL editor: paste this whole file and Run (with nothing selected).
--      If the editor warns about destructive statements, confirm: it only deletes the
--      temporary test user, department and use cases that this script creates.
--   3. The result table lists every test as PASS or FAIL. The first row is the summary.
--
-- HOW IT WORKS
--   * Works on any database, empty or seeded: it reads dashboard_totals() first, adds a test
--     department, one test user and three test use cases, reads it again and checks the change.
--   * Logged-out visitors are impersonated with set local role anon, as the API does it.
--   * Results are collected in the transaction-local setting test.log.

-- Leftovers from an earlier run that stopped half way
drop function if exists public._pd_status_delta(text);
drop function if exists public._pd_delta(text);
drop function if exists public._pd_test_equals(text, text, text);
drop function if exists public._pd_test_raises(text, text, text);
drop function if exists public._pd_test_log(text, boolean, text);
delete from auth.users where id = 'a0000000-0000-4000-8000-0000000000e1';
delete from public.departments where id = 'd0000000-0000-4000-8000-0000000000e1';

select set_config('test.log', '', true);

create function public._pd_test_log(p_name text, p_ok boolean, p_detail text default '')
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
create function public._pd_test_equals(p_name text, p_sql text, p_expected text)
returns void language plpgsql as $$
declare v text;
begin
  execute p_sql into v;
  perform public._pd_test_log(p_name, v is not distinct from p_expected,
    'got ' || coalesce(v, 'null') || ', expected ' || coalesce(p_expected, 'null'));
exception when others then
  perform public._pd_test_log(p_name, false, sqlstate || ': ' || sqlerrm);
end $$;

-- The statement must fail with this SQLSTATE (42501 = no permission).
create function public._pd_test_raises(p_name text, p_sql text, p_state text)
returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    perform public._pd_test_log(p_name, sqlstate = p_state, sqlstate || ': ' || sqlerrm);
    return;
  end;
  perform public._pd_test_log(p_name, false, 'no error: the statement was allowed');
end $$;

-- ---------------------------------------------------------------------------
-- Before: the totals as they are now (as postgres)
-- ---------------------------------------------------------------------------

select set_config('test.before', public.dashboard_totals()::text, true);

-- ---------------------------------------------------------------------------
-- Setup (as postgres): test department, test user, three test use cases
--   In use 2 h, In use 0.5 h, Idea 3 h
-- ---------------------------------------------------------------------------

insert into public.departments (id, name)
values ('d0000000-0000-4000-8000-0000000000e1', 'PD test department ' || gen_random_uuid());

insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('a0000000-0000-4000-8000-0000000000e1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
        'pd-test-' || gen_random_uuid() || '@example.test', '{}',
        '{"full_name": "PD Test Employee", "department_id": "d0000000-0000-4000-8000-0000000000e1"}', now(), now());

insert into public.use_cases (user_id, title, problem, ai_tool, department_id, hours_saved_per_week, status)
values
  ('a0000000-0000-4000-8000-0000000000e1', 'PD test 1', 'x', 'Gemini', 'd0000000-0000-4000-8000-0000000000e1', 2,   'In use'),
  ('a0000000-0000-4000-8000-0000000000e1', 'PD test 2', 'x', 'Gemini', 'd0000000-0000-4000-8000-0000000000e1', 0.5, 'In use'),
  ('a0000000-0000-4000-8000-0000000000e1', 'PD test 3', 'x', 'Other',  'd0000000-0000-4000-8000-0000000000e1', 3,   'Idea');

select set_config('test.after', public.dashboard_totals()::text, true);

-- Difference after minus before for one top-level number
create function public._pd_delta(p_key text)
returns numeric language sql as $$
  select (current_setting('test.after')::jsonb ->> p_key)::numeric
       - (current_setting('test.before')::jsonb ->> p_key)::numeric
$$;

-- Difference for one status count
create function public._pd_status_delta(p_status text)
returns numeric language sql as $$
  select (select (e ->> 'count')::numeric from jsonb_array_elements(current_setting('test.after')::jsonb -> 'byStatus') e
           where e ->> 'status' = p_status)
       - (select (e ->> 'count')::numeric from jsonb_array_elements(current_setting('test.before')::jsonb -> 'byStatus') e
           where e ->> 'status' = p_status)
$$;

-- ---------------------------------------------------------------------------
-- The numbers (as postgres)
-- ---------------------------------------------------------------------------

select public._pd_test_equals('only In use hours count as hours saved (+2.5)',
  $q$select public._pd_delta('inUseHours')::numeric(10,2)::text$q$, '2.50');
select public._pd_test_equals('all-status hours include the Idea (+5.5)',
  $q$select public._pd_delta('allHours')::numeric(10,2)::text$q$, '5.50');
select public._pd_test_equals('use case count (+3)',
  $q$select public._pd_delta('total')::text$q$, '3');
select public._pd_test_equals('In use count (+2)',
  $q$select public._pd_delta('inUseCount')::text$q$, '2');
select public._pd_test_equals('one person with three use cases counts once (+1)',
  $q$select public._pd_delta('people')::text$q$, '1');
select public._pd_test_equals('one new department (+1)',
  $q$select public._pd_delta('departments')::text$q$, '1');
select public._pd_test_equals('status counts: Idea +1, Testing +0, In use +2, Rejected +0',
  $q$select public._pd_status_delta('Idea') || ',' || public._pd_status_delta('Testing') || ','
          || public._pd_status_delta('In use') || ',' || public._pd_status_delta('Rejected')$q$, '1,0,2,0');
select public._pd_test_equals('the test department shows 2.5 hours',
  $q$select (e ->> 'hours')::numeric(10,2)::text
     from jsonb_array_elements(current_setting('test.after')::jsonb -> 'byDepartment') e
     where e ->> 'department' like 'PD test department %'$q$, '2.50');
select public._pd_test_equals('the totals match a direct count over use_cases',
  $q$select ((current_setting('test.after')::jsonb ->> 'total')::bigint = (select count(*) from public.use_cases))::text$q$, 'true');
select public._pd_test_equals('In use hours match a direct sum over use_cases',
  $q$select ((current_setting('test.after')::jsonb ->> 'inUseHours')::numeric
          = coalesce(round((select sum(hours_saved_per_week) from public.use_cases where status = 'In use'), 2), 0))::text$q$, 'true');

-- ---------------------------------------------------------------------------
-- Logged out (anon)
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims', '{"role": "anon"}', true);
set local role anon;

select public._pd_test_equals('logged out: dashboard_totals() works',
  $q$select (public.dashboard_totals() ->> 'total' is not null)::text$q$, 'true');

select public._pd_test_equals('logged out: the result has only the nine total keys',
  $q$select string_agg(k, ',' order by k) from jsonb_object_keys(public.dashboard_totals()) k$q$,
  'allHours,byDepartment,byStatus,byTool,departments,inUseCount,inUseHours,people,total');

select public._pd_test_equals('logged out: byStatus lists the four statuses in order',
  $q$select string_agg(e ->> 'status', ',' order by n)
     from jsonb_array_elements(public.dashboard_totals() -> 'byStatus') with ordinality as t(e, n)$q$,
  'Idea,Testing,In use,Rejected');

select public._pd_test_equals('logged out: department items hold only department and hours',
  $q$select coalesce(string_agg(distinct k, ',' order by k), 'department,hours')
     from jsonb_array_elements(public.dashboard_totals() -> 'byDepartment') e, jsonb_object_keys(e) k$q$,
  'department,hours');

select public._pd_test_equals('logged out: tool items hold only tool and count',
  $q$select coalesce(string_agg(distinct k, ',' order by k), 'count,tool')
     from jsonb_array_elements(public.dashboard_totals() -> 'byTool') e, jsonb_object_keys(e) k$q$,
  'count,tool');

select public._pd_test_equals('logged out: no title, problem, comment or email anywhere in the result',
  $q$select (public.dashboard_totals()::text !~* '(PD test [123]|manager_comment|problem|title|@example)')::text$q$, 'true');

select public._pd_test_raises('logged out: cannot read use_cases directly',
  $q$select count(*) from public.use_cases$q$, '42501');

select public._pd_test_raises('logged out: cannot read profiles directly',
  $q$select count(*) from public.profiles$q$, '42501');

-- ---------------------------------------------------------------------------
-- Clean up (as postgres) and show the results
-- ---------------------------------------------------------------------------

reset role;
select set_config('request.jwt.claims', '', true);

-- Cascades to the test profile and use cases.
delete from auth.users where id = 'a0000000-0000-4000-8000-0000000000e1';
delete from public.departments where id = 'd0000000-0000-4000-8000-0000000000e1';

drop function public._pd_status_delta(text);
drop function public._pd_delta(text);
drop function public._pd_test_equals(text, text, text);
drop function public._pd_test_raises(text, text, text);
drop function public._pd_test_log(text, boolean, text);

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
