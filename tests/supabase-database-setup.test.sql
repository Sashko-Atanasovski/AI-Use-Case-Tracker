-- Tests for supabase-database-setup (see _spec/supabase-database-setup.md, Testing Guidelines).
--
-- HOW TO RUN
--   1. Apply the files in supabase/migrations/ first, in timestamp order.
--   2. Supabase dashboard → SQL editor → paste this whole file → Run (with nothing selected).
--      If the editor warns about destructive statements, confirm: it only deletes the
--      temporary test users and department that this script creates.
--   3. The result table lists every test as PASS or FAIL. The first row is the summary.
--
-- HOW IT WORKS
--   * The editor runs the file as one transaction: if anything outside a test errors,
--     everything is rolled back. At the end the script deletes its own test data.
--   * Requests are impersonated the same way the API does it: `set local role authenticated`
--     (or anon) plus the JWT claims that auth.uid() reads. No keys or passwords needed.
--   * Results are collected in the transaction-local setting test.log.

select set_config('test.log', '', true);

-- ---------------------------------------------------------------------------
-- Test helpers (created here, dropped at the end)
-- ---------------------------------------------------------------------------

create function public._test_log(p_name text, p_ok boolean, p_detail text default '')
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

-- The statement must fail with this SQLSTATE (42501 = RLS / trigger, 23514 = check, 23502 = not null).
-- A missing table privilege ("permission denied for table") never counts: it would hide whether
-- the rule under test (RLS policy, trigger, constraint) works.
create function public._test_raises(p_name text, p_sql text, p_state text)
returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    perform public._test_log(p_name,
      sqlstate = p_state and sqlerrm not like 'permission denied for table%',
      sqlstate || ': ' || sqlerrm);
    return;
  end;
  perform public._test_log(p_name, false, 'no error: the statement was allowed');
end $$;

-- The role must have no table privilege for this statement at all (refused before RLS).
create function public._test_no_access(p_name text, p_sql text)
returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    perform public._test_log(p_name,
      sqlstate = '42501' and sqlerrm like 'permission denied for table%',
      sqlstate || ': ' || sqlerrm);
    return;
  end;
  perform public._test_log(p_name, false, 'no error: the statement was allowed');
end $$;

-- The statement must succeed and affect exactly p_expected rows.
create function public._test_rowcount(p_name text, p_sql text, p_expected int)
returns void language plpgsql as $$
declare n int;
begin
  execute p_sql;
  get diagnostics n = row_count;
  perform public._test_log(p_name, n = p_expected, n || ' row(s), expected ' || p_expected);
exception when others then
  perform public._test_log(p_name, false, sqlstate || ': ' || sqlerrm);
end $$;

-- The statement must succeed and return one value equal to p_expected (compared as text).
create function public._test_equals(p_name text, p_sql text, p_expected text)
returns void language plpgsql as $$
declare v text;
begin
  execute p_sql into v;
  perform public._test_log(p_name, v is not distinct from p_expected,
    'got ' || coalesce(v, 'null') || ', expected ' || coalesce(p_expected, 'null'));
exception when others then
  perform public._test_log(p_name, false, sqlstate || ': ' || sqlerrm);
end $$;

-- ---------------------------------------------------------------------------
-- Setup (as postgres)
--   department D  d0000000-0000-4000-8000-0000000000d1
--   employee A    a0000000-0000-4000-8000-0000000000a1
--   employee B    b0000000-0000-4000-8000-0000000000b1   (invalid department in metadata)
--   manager M     c0000000-0000-4000-8000-0000000000c1   (signs up claiming role manager)
-- ---------------------------------------------------------------------------

insert into public.departments (id, name)
values ('d0000000-0000-4000-8000-0000000000d1', 'Test department ' || gen_random_uuid());

insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('a0000000-0000-4000-8000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'test-a-' || gen_random_uuid() || '@example.test', '{}',
   '{"full_name": "  Test Employee A  ", "department_id": "d0000000-0000-4000-8000-0000000000d1"}', now(), now()),
  ('b0000000-0000-4000-8000-0000000000b1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'test-b-' || gen_random_uuid() || '@example.test', '{}',
   '{"full_name": "Test Employee B", "department_id": "not-a-uuid"}', now(), now()),
  ('c0000000-0000-4000-8000-0000000000c1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'test-m-' || gen_random_uuid() || '@example.test', '{}',
   '{"full_name": "Test Manager", "department_id": "d0000000-0000-4000-8000-0000000000d1", "role": "manager"}', now(), now());

-- ---------------------------------------------------------------------------
-- Sign-up trigger and profiles (as postgres)
-- ---------------------------------------------------------------------------

select public._test_equals('sign-up creates a profile with role employee',
  $q$select role from public.profiles where id = 'a0000000-0000-4000-8000-0000000000a1'$q$, 'employee');

select public._test_equals('sign-up copies trimmed full_name and department_id from the metadata',
  $q$select full_name || ' / ' || department_id from public.profiles where id = 'a0000000-0000-4000-8000-0000000000a1'$q$,
  'Test Employee A / d0000000-0000-4000-8000-0000000000d1');

select public._test_equals('a role in the sign-up metadata is ignored (still employee)',
  $q$select role from public.profiles where id = 'c0000000-0000-4000-8000-0000000000c1'$q$, 'employee');

select public._test_equals('an invalid department_id in the metadata becomes null, sign-up still works',
  $q$select coalesce(department_id::text, 'null') from public.profiles where id = 'b0000000-0000-4000-8000-0000000000b1'$q$, 'null');

select public._test_rowcount('the dashboard (postgres) can promote a user to manager',
  $q$update public.profiles set role = 'manager' where id = 'c0000000-0000-4000-8000-0000000000c1'$q$, 1);

-- ---------------------------------------------------------------------------
-- Employee A
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims', '{"sub": "a0000000-0000-4000-8000-0000000000a1", "role": "authenticated"}', true);
set local role authenticated;

select public._test_equals('employee creates a use case: status Idea, user_id is the author',
  $q$insert into public.use_cases (id, title, problem, ai_tool, department_id, hours_saved_per_week)
     values ('e0000000-0000-4000-8000-000000000001', 'Summarise support tickets', 'Reading tickets takes too long',
             'Claude', 'd0000000-0000-4000-8000-0000000000d1', 2.5)
     returning status || ' / ' || user_id$q$,
  'Idea / a0000000-0000-4000-8000-0000000000a1');

select public._test_rowcount('employee creates a second use case',
  $q$insert into public.use_cases (id, title, problem, ai_tool, department_id, hours_saved_per_week)
     values ('e0000000-0000-4000-8000-000000000002', 'Draft release notes', 'Release notes take an afternoon',
             'ChatGPT', 'd0000000-0000-4000-8000-0000000000d1', 1)$q$, 1);

select public._test_rowcount('employee creates a third use case',
  $q$insert into public.use_cases (id, title, problem, ai_tool, department_id)
     values ('e0000000-0000-4000-8000-000000000003', 'To be deleted', 'Temporary row',
             'Other', 'd0000000-0000-4000-8000-0000000000d1')$q$, 1);

select public._test_equals('employee sees exactly their own use cases',
  $q$select count(*) from public.use_cases$q$, '3');

select public._test_equals('updated_at is set by the database on every change (client value ignored)',
  $q$update public.use_cases set title = 'Summarise tickets', updated_at = '2000-01-01'
     where id = 'e0000000-0000-4000-8000-000000000001'
     returning (updated_at = now())::text$q$, 'true');

select public._test_rowcount('employee deletes their own use case',
  $q$delete from public.use_cases where id = 'e0000000-0000-4000-8000-000000000003'$q$, 1);

select public._test_raises('employee cannot create a use case with status In use',
  $q$insert into public.use_cases (title, problem, ai_tool, department_id, status)
     values ('x', 'x', 'Claude', 'd0000000-0000-4000-8000-0000000000d1', 'In use')$q$, '42501');

select public._test_raises('employee cannot create a use case with a manager_comment',
  $q$insert into public.use_cases (title, problem, ai_tool, department_id, manager_comment)
     values ('x', 'x', 'Claude', 'd0000000-0000-4000-8000-0000000000d1', 'Approved by me')$q$, '42501');

select public._test_raises('employee cannot change status on their own use case',
  $q$update public.use_cases set status = 'In use' where id = 'e0000000-0000-4000-8000-000000000001'$q$, '42501');

select public._test_raises('employee cannot change manager_comment on their own use case',
  $q$update public.use_cases set manager_comment = 'Looks great' where id = 'e0000000-0000-4000-8000-000000000001'$q$, '42501');

select public._test_raises('employee cannot move their use case to another user',
  $q$update public.use_cases set user_id = 'b0000000-0000-4000-8000-0000000000b1'
     where id = 'e0000000-0000-4000-8000-000000000001'$q$, '42501');

select public._test_raises('employee cannot change their own role',
  $q$update public.profiles set role = 'manager' where id = 'a0000000-0000-4000-8000-0000000000a1'$q$, '42501');

select public._test_rowcount('employee can change their own full_name',
  $q$update public.profiles set full_name = 'Employee A' where id = 'a0000000-0000-4000-8000-0000000000a1'$q$, 1);

select public._test_raises('invalid ai_tool is rejected (wrong case)',
  $q$insert into public.use_cases (title, problem, ai_tool, department_id)
     values ('x', 'x', 'chatgpt', 'd0000000-0000-4000-8000-0000000000d1')$q$, '23514');

select public._test_raises('negative hours_saved_per_week is rejected',
  $q$insert into public.use_cases (title, problem, ai_tool, department_id, hours_saved_per_week)
     values ('x', 'x', 'Claude', 'd0000000-0000-4000-8000-0000000000d1', -1)$q$, '23514');

select public._test_raises('more than 168 hours per week is rejected',
  $q$insert into public.use_cases (title, problem, ai_tool, department_id, hours_saved_per_week)
     values ('x', 'x', 'Claude', 'd0000000-0000-4000-8000-0000000000d1', 169)$q$, '23514');

select public._test_raises('blank title is rejected',
  $q$insert into public.use_cases (title, problem, ai_tool, department_id)
     values ('   ', 'x', 'Claude', 'd0000000-0000-4000-8000-0000000000d1')$q$, '23514');

select public._test_raises('missing problem is rejected',
  $q$insert into public.use_cases (title, ai_tool, department_id)
     values ('x', 'Claude', 'd0000000-0000-4000-8000-0000000000d1')$q$, '23502');

select public._test_equals('logged-in user can read departments',
  $q$select count(*) from public.departments where id = 'd0000000-0000-4000-8000-0000000000d1'$q$, '1');

select public._test_no_access('logged-in user cannot create departments',
  $q$insert into public.departments (name) values ('Not allowed')$q$);

-- ---------------------------------------------------------------------------
-- Employee B
-- ---------------------------------------------------------------------------

reset role;
select set_config('request.jwt.claims', '{"sub": "b0000000-0000-4000-8000-0000000000b1", "role": "authenticated"}', true);
set local role authenticated;

select public._test_equals('employee cannot see other people''s use cases',
  $q$select count(*) from public.use_cases where user_id = 'a0000000-0000-4000-8000-0000000000a1'$q$, '0');

select public._test_rowcount('employee cannot update other people''s use cases (0 rows)',
  $q$update public.use_cases set title = 'Hijacked' where id = 'e0000000-0000-4000-8000-000000000001'$q$, 0);

select public._test_rowcount('employee cannot delete other people''s use cases (0 rows)',
  $q$delete from public.use_cases where id = 'e0000000-0000-4000-8000-000000000001'$q$, 0);

select public._test_raises('employee cannot create a use case for another user',
  $q$insert into public.use_cases (user_id, title, problem, ai_tool, department_id)
     values ('a0000000-0000-4000-8000-0000000000a1', 'x', 'x', 'Claude', 'd0000000-0000-4000-8000-0000000000d1')$q$, '42501');

select public._test_equals('employee sees only their own profile',
  $q$select count(*) from public.profiles$q$, '1');

-- ---------------------------------------------------------------------------
-- Manager M
-- ---------------------------------------------------------------------------

reset role;
select set_config('request.jwt.claims', '{"sub": "c0000000-0000-4000-8000-0000000000c1", "role": "authenticated"}', true);
set local role authenticated;

select public._test_equals('manager reads every use case',
  $q$select count(*) from public.use_cases where user_id = 'a0000000-0000-4000-8000-0000000000a1'$q$, '2');

select public._test_equals('manager reads other people''s profiles (author names)',
  $q$select full_name from public.profiles where id = 'a0000000-0000-4000-8000-0000000000a1'$q$, 'Employee A');

select public._test_equals('manager changes status and manager_comment',
  $q$update public.use_cases set status = 'In use', manager_comment = 'Great, roll it out'
     where id = 'e0000000-0000-4000-8000-000000000001'
     returning status || ' / ' || manager_comment$q$, 'In use / Great, roll it out');

select public._test_raises('manager cannot change other columns of someone else''s use case',
  $q$update public.use_cases set title = 'Renamed by manager' where id = 'e0000000-0000-4000-8000-000000000001'$q$, '42501');

select public._test_raises('wrong-case status is rejected',
  $q$update public.use_cases set status = 'in use' where id = 'e0000000-0000-4000-8000-000000000002'$q$, '23514');

select public._test_rowcount('manager cannot delete someone else''s use case (0 rows)',
  $q$delete from public.use_cases where id = 'e0000000-0000-4000-8000-000000000002'$q$, 0);

select public._test_raises('manager cannot change their own role',
  $q$update public.profiles set role = 'employee' where id = 'c0000000-0000-4000-8000-0000000000c1'$q$, '42501');

-- ---------------------------------------------------------------------------
-- Employee A again, after the review
-- ---------------------------------------------------------------------------

reset role;
select set_config('request.jwt.claims', '{"sub": "a0000000-0000-4000-8000-0000000000a1", "role": "authenticated"}', true);
set local role authenticated;

-- Changed by employee-manager-features (migration 20261214120000_use_case_images_review_lock.sql):
-- once reviewed, the author can no longer edit the use case.
select public._test_rowcount('employee cannot edit a reviewed use case (review lock, 0 rows)',
  $q$update public.use_cases set title = 'Summarise tickets v2', hours_saved_per_week = 3
     where id = 'e0000000-0000-4000-8000-000000000001'$q$, 0);

select public._test_equals('employee can read the manager comment on their use case',
  $q$select manager_comment from public.use_cases where id = 'e0000000-0000-4000-8000-000000000001'$q$, 'Great, roll it out');

-- ---------------------------------------------------------------------------
-- Logged out (anon key)
-- ---------------------------------------------------------------------------

reset role;
select set_config('request.jwt.claims', '{"role": "anon"}', true);
set local role anon;

-- Departments are readable when logged out, for the register form
-- (migration 20261213140000_departments_for_register.sql).
select public._test_equals('logged out: can read departments (register form)',
  $q$select count(*) from public.departments where id = 'd0000000-0000-4000-8000-0000000000d1'$q$, '1');

select public._test_equals('logged out: the five register departments exist',
  $q$select count(*) from public.departments where name in ('Sales', 'Marketing', 'Finance', 'HR', 'IT')$q$, '5');

select public._test_no_access('logged out: cannot create departments',
  $q$insert into public.departments (name) values ('Not allowed')$q$);

select public._test_no_access('logged out: cannot read profiles',
  $q$select count(*) from public.profiles$q$);

select public._test_no_access('logged out: cannot read use_cases',
  $q$select count(*) from public.use_cases$q$);

select public._test_no_access('logged out: cannot create use cases',
  $q$insert into public.use_cases (user_id, title, problem, ai_tool, department_id)
     values ('a0000000-0000-4000-8000-0000000000a1', 'x', 'x', 'Claude', 'd0000000-0000-4000-8000-0000000000d1')$q$);

-- ---------------------------------------------------------------------------
-- Clean up (as postgres) and show the results
-- ---------------------------------------------------------------------------

reset role;
select set_config('request.jwt.claims', '', true);

-- Cascades to the test profiles and use cases.
delete from auth.users
where id in ('a0000000-0000-4000-8000-0000000000a1',
             'b0000000-0000-4000-8000-0000000000b1',
             'c0000000-0000-4000-8000-0000000000c1');
delete from public.departments where id = 'd0000000-0000-4000-8000-0000000000d1';

drop function public._test_equals(text, text, text);
drop function public._test_rowcount(text, text, int);
drop function public._test_raises(text, text, text);
drop function public._test_no_access(text, text);
drop function public._test_log(text, boolean, text);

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
