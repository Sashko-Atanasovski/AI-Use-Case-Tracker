-- Tests for employee-manager-features (see _spec/employee-manager-features.md, Testing Guidelines):
-- the review lock, image paths, the comment limit and the Storage policies of "use-case-images".
--
-- HOW TO RUN
--   1. Apply every file in supabase/migrations/ first, in timestamp order (including
--      20261214120000_use_case_images_review_lock.sql, which creates the bucket).
--   2. Supabase dashboard → SQL editor → paste this whole file → Run (with nothing selected).
--      If the editor warns about destructive statements, confirm: it only deletes the
--      temporary test users, department, use cases and Storage rows that this script creates.
--   3. The result table lists every test as PASS or FAIL. The first row is the summary.
--
-- HOW IT WORKS
--   * Same approach as supabase-database-setup.test.sql: requests are impersonated with
--     `set local role authenticated` (or anon) plus the JWT claims that auth.uid() reads.
--   * Storage tests write rows into storage.objects directly, which runs the same RLS
--     policies the Storage API uses. No real files are uploaded.
--   * Supabase blocks direct deletes on storage tables unless the setting
--     storage.allow_delete_query is on. The script turns it on for its own transaction only
--     (harmless on older projects without that check).
--   * If a Storage row FAILs with an error about storage internals (not a policy), test that
--     case by hand in the app instead (see the README).
--   * Keep apostrophes out of the comments in this file: the SQL editor splits the script
--     into statements and reads a quote inside a comment as the start of a string.

select set_config('test.log', '', true);
select set_config('storage.allow_delete_query', 'true', true);

-- Leftovers from an earlier run that stopped halfway (safe when there are none).
drop function if exists public._test_equals(text, text, text);
drop function if exists public._test_rowcount(text, text, int);
drop function if exists public._test_raises(text, text, text);
drop function if exists public._test_log(text, boolean, text);
delete from storage.objects
where bucket_id = 'use-case-images'
  and name like '1a000000-0000-4000-8000-0000000000a1/%';
delete from auth.users
where id in ('1a000000-0000-4000-8000-0000000000a1',
             '1b000000-0000-4000-8000-0000000000b1',
             '1c000000-0000-4000-8000-0000000000c1');
delete from public.departments where id = 'd1000000-0000-4000-8000-0000000000d1';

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

-- The statement must fail with this SQLSTATE (42501 = RLS / trigger, 23514 = check).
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
--   department D  d1000000-0000-4000-8000-0000000000d1
--   employee A    1a000000-0000-4000-8000-0000000000a1
--   employee B    1b000000-0000-4000-8000-0000000000b1
--   manager M     1c000000-0000-4000-8000-0000000000c1
--   Use cases of employee A (in folder 1a000000-…):
--     U1 e1…01  Idea, no comment        (unreviewed: editable)
--     U2 e1…02  In use, with a comment  (reviewed)
--     U3 e1…03  Idea, no comment        (deleted during the test)
--     U4 e1…04  Idea, with a comment    (reviewed by comment alone)
--     U5 e1…05  Testing, no comment     (reviewed)
-- ---------------------------------------------------------------------------

insert into public.departments (id, name)
values ('d1000000-0000-4000-8000-0000000000d1', 'Test department ' || gen_random_uuid());

insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('1a000000-0000-4000-8000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'test-ea-' || gen_random_uuid() || '@example.test', '{}',
   '{"full_name": "Test Employee A", "department_id": "d1000000-0000-4000-8000-0000000000d1"}', now(), now()),
  ('1b000000-0000-4000-8000-0000000000b1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'test-eb-' || gen_random_uuid() || '@example.test', '{}',
   '{"full_name": "Test Employee B", "department_id": "d1000000-0000-4000-8000-0000000000d1"}', now(), now()),
  ('1c000000-0000-4000-8000-0000000000c1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'test-em-' || gen_random_uuid() || '@example.test', '{}',
   '{"full_name": "Test Manager", "department_id": "d1000000-0000-4000-8000-0000000000d1"}', now(), now());

update public.profiles set role = 'manager' where id = '1c000000-0000-4000-8000-0000000000c1';

insert into public.use_cases (id, user_id, title, problem, ai_tool, department_id, hours_saved_per_week, status, manager_comment)
values
  ('e1000000-0000-4000-8000-000000000001', '1a000000-0000-4000-8000-0000000000a1', 'Unreviewed', 'P', 'Claude',
   'd1000000-0000-4000-8000-0000000000d1', 1, 'Idea', null),
  ('e1000000-0000-4000-8000-000000000002', '1a000000-0000-4000-8000-0000000000a1', 'Reviewed in use', 'P', 'Claude',
   'd1000000-0000-4000-8000-0000000000d1', 2, 'In use', 'Great'),
  ('e1000000-0000-4000-8000-000000000003', '1a000000-0000-4000-8000-0000000000a1', 'To delete', 'P', 'Other',
   'd1000000-0000-4000-8000-0000000000d1', 0, 'Idea', null),
  ('e1000000-0000-4000-8000-000000000004', '1a000000-0000-4000-8000-0000000000a1', 'Commented idea', 'P', 'Gemini',
   'd1000000-0000-4000-8000-0000000000d1', 1, 'Idea', 'Interesting, tell me more'),
  ('e1000000-0000-4000-8000-000000000005', '1a000000-0000-4000-8000-0000000000a1', 'In testing', 'P', 'Copilot',
   'd1000000-0000-4000-8000-0000000000d1', 1, 'Testing', null);

select public._test_equals('the use-case-images bucket exists and is private',
  $q$select public::text from storage.buckets where id = 'use-case-images'$q$, 'false');

select public._test_equals('the bucket allows 5 MB of JPEG, PNG, WebP or GIF',
  $q$select file_size_limit || ' / ' || array_to_string(allowed_mime_types, ',') from storage.buckets where id = 'use-case-images'$q$,
  '5242880 / image/jpeg,image/png,image/webp,image/gif');

-- ---------------------------------------------------------------------------
-- Employee A: the review lock and image paths
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims', '{"sub": "1a000000-0000-4000-8000-0000000000a1", "role": "authenticated"}', true);
set local role authenticated;

select public._test_rowcount('employee edits an unreviewed use case of their own',
  $q$update public.use_cases set title = 'Unreviewed v2' where id = 'e1000000-0000-4000-8000-000000000001'$q$, 1);

select public._test_rowcount('employee cannot edit a use case with status In use (0 rows)',
  $q$update public.use_cases set title = 'x' where id = 'e1000000-0000-4000-8000-000000000002'$q$, 0);

select public._test_rowcount('employee cannot edit an Idea that already has a manager comment (0 rows)',
  $q$update public.use_cases set title = 'x' where id = 'e1000000-0000-4000-8000-000000000004'$q$, 0);

select public._test_rowcount('employee cannot delete a use case in Testing (0 rows)',
  $q$delete from public.use_cases where id = 'e1000000-0000-4000-8000-000000000005'$q$, 0);

select public._test_raises('employee still cannot change status on their unreviewed use case',
  $q$update public.use_cases set status = 'In use' where id = 'e1000000-0000-4000-8000-000000000001'$q$, '42501');

select public._test_raises('employee still cannot add a manager comment to their own use case',
  $q$update public.use_cases set manager_comment = 'Self-approved' where id = 'e1000000-0000-4000-8000-000000000001'$q$, '42501');

select public._test_rowcount('image_path inside the own folder of the author is accepted',
  $q$update public.use_cases
     set image_path = '1a000000-0000-4000-8000-0000000000a1/e1000000-0000-4000-8000-000000000001/1.png'
     where id = 'e1000000-0000-4000-8000-000000000001'$q$, 1);

select public._test_raises('image_path in the folder of another user is rejected',
  $q$update public.use_cases
     set image_path = '1b000000-0000-4000-8000-0000000000b1/e1000000-0000-4000-8000-000000000001/1.png'
     where id = 'e1000000-0000-4000-8000-000000000001'$q$, '23514');

select public._test_raises('image_path in the folder of a different use case is rejected',
  $q$update public.use_cases
     set image_path = '1a000000-0000-4000-8000-0000000000a1/e1000000-0000-4000-8000-000000000002/1.png'
     where id = 'e1000000-0000-4000-8000-000000000001'$q$, '23514');

-- ---------------------------------------------------------------------------
-- Employee A: Storage
-- ---------------------------------------------------------------------------

select public._test_rowcount('employee uploads an image for their unreviewed use case',
  $q$insert into storage.objects (bucket_id, name)
     values ('use-case-images', '1a000000-0000-4000-8000-0000000000a1/e1000000-0000-4000-8000-000000000001/1.png')$q$, 1);

select public._test_rowcount('employee uploads a second (temporary) image',
  $q$insert into storage.objects (bucket_id, name)
     values ('use-case-images', '1a000000-0000-4000-8000-0000000000a1/e1000000-0000-4000-8000-000000000001/2.png')$q$, 1);

select public._test_rowcount('employee deletes an image of an unreviewed use case',
  $q$delete from storage.objects
     where bucket_id = 'use-case-images'
       and name = '1a000000-0000-4000-8000-0000000000a1/e1000000-0000-4000-8000-000000000001/2.png'$q$, 1);

select public._test_raises('employee cannot upload an image for a reviewed use case',
  $q$insert into storage.objects (bucket_id, name)
     values ('use-case-images', '1a000000-0000-4000-8000-0000000000a1/e1000000-0000-4000-8000-000000000002/1.png')$q$, '42501');

select public._test_raises('employee cannot upload into the folder of another user',
  $q$insert into storage.objects (bucket_id, name)
     values ('use-case-images', '1b000000-0000-4000-8000-0000000000b1/e1000000-0000-4000-8000-000000000001/1.png')$q$, '42501');

select public._test_equals('employee sees their own image',
  $q$select count(*) from storage.objects
     where bucket_id = 'use-case-images' and name like '1a000000-0000-4000-8000-0000000000a1/%'$q$, '1');

-- An image left behind after its use case is deleted can still be cleaned up.
select public._test_rowcount('employee uploads an image for a use case they will delete',
  $q$insert into storage.objects (bucket_id, name)
     values ('use-case-images', '1a000000-0000-4000-8000-0000000000a1/e1000000-0000-4000-8000-000000000003/1.png')$q$, 1);

select public._test_rowcount('employee deletes an unreviewed use case of their own',
  $q$delete from public.use_cases where id = 'e1000000-0000-4000-8000-000000000003'$q$, 1);

select public._test_rowcount('employee deletes the image of the deleted use case',
  $q$delete from storage.objects
     where bucket_id = 'use-case-images'
       and name = '1a000000-0000-4000-8000-0000000000a1/e1000000-0000-4000-8000-000000000003/1.png'$q$, 1);

-- ---------------------------------------------------------------------------
-- Employee B
-- ---------------------------------------------------------------------------

reset role;
select set_config('request.jwt.claims', '{"sub": "1b000000-0000-4000-8000-0000000000b1", "role": "authenticated"}', true);
set local role authenticated;

select public._test_equals('another employee cannot see the image',
  $q$select count(*) from storage.objects
     where bucket_id = 'use-case-images' and name like '1a000000-0000-4000-8000-0000000000a1/%'$q$, '0');

select public._test_rowcount('another employee cannot delete the image (0 rows)',
  $q$delete from storage.objects
     where bucket_id = 'use-case-images' and name like '1a000000-0000-4000-8000-0000000000a1/%'$q$, 0);

select public._test_equals('another employee cannot read the use case',
  $q$select count(*) from public.use_cases where id = 'e1000000-0000-4000-8000-000000000001'$q$, '0');

-- ---------------------------------------------------------------------------
-- Manager M
-- ---------------------------------------------------------------------------

reset role;
select set_config('request.jwt.claims', '{"sub": "1c000000-0000-4000-8000-0000000000c1", "role": "authenticated"}', true);
set local role authenticated;

select public._test_equals('manager sees the image of the employee',
  $q$select count(*) from storage.objects
     where bucket_id = 'use-case-images' and name like '1a000000-0000-4000-8000-0000000000a1/%'$q$, '1');

select public._test_raises('manager cannot upload into the folder of the employee',
  $q$insert into storage.objects (bucket_id, name)
     values ('use-case-images', '1a000000-0000-4000-8000-0000000000a1/e1000000-0000-4000-8000-000000000001/9.png')$q$, '42501');

select public._test_raises('a manager comment over 500 characters is rejected',
  $q$update public.use_cases set manager_comment = repeat('x', 501)
     where id = 'e1000000-0000-4000-8000-000000000001'$q$, '23514');

select public._test_raises('manager cannot change the image on a use case of someone else',
  $q$update public.use_cases set image_path = null where id = 'e1000000-0000-4000-8000-000000000001'$q$, '42501');

select public._test_equals('manager reviews the use case (status and a 500-character comment)',
  $q$update public.use_cases set status = 'Testing', manager_comment = repeat('y', 500)
     where id = 'e1000000-0000-4000-8000-000000000001'
     returning status || ' / ' || char_length(manager_comment)$q$, 'Testing / 500');

-- ---------------------------------------------------------------------------
-- Employee A after the review
-- ---------------------------------------------------------------------------

reset role;
select set_config('request.jwt.claims', '{"sub": "1a000000-0000-4000-8000-0000000000a1", "role": "authenticated"}', true);
set local role authenticated;

select public._test_rowcount('after review the employee cannot edit it (0 rows)',
  $q$update public.use_cases set title = 'Too late' where id = 'e1000000-0000-4000-8000-000000000001'$q$, 0);

select public._test_rowcount('after review the employee cannot delete it (0 rows)',
  $q$delete from public.use_cases where id = 'e1000000-0000-4000-8000-000000000001'$q$, 0);

select public._test_rowcount('after review the employee cannot delete its image (0 rows)',
  $q$delete from storage.objects
     where bucket_id = 'use-case-images'
       and name = '1a000000-0000-4000-8000-0000000000a1/e1000000-0000-4000-8000-000000000001/1.png'$q$, 0);

select public._test_raises('after review the employee cannot upload a new image',
  $q$insert into storage.objects (bucket_id, name)
     values ('use-case-images', '1a000000-0000-4000-8000-0000000000a1/e1000000-0000-4000-8000-000000000001/3.png')$q$, '42501');

select public._test_equals('after review the employee still sees the status and comment',
  $q$select status || ' / ' || char_length(manager_comment) from public.use_cases
     where id = 'e1000000-0000-4000-8000-000000000001'$q$, 'Testing / 500');

select public._test_equals('after review the employee still sees their image',
  $q$select count(*) from storage.objects
     where bucket_id = 'use-case-images' and name like '1a000000-0000-4000-8000-0000000000a1/%'$q$, '1');

-- ---------------------------------------------------------------------------
-- Logged out (anon key)
-- ---------------------------------------------------------------------------

reset role;
select set_config('request.jwt.claims', '{"role": "anon"}', true);
set local role anon;

select public._test_equals('logged out: cannot see any image',
  $q$select count(*) from storage.objects where bucket_id = 'use-case-images'$q$, '0');

select public._test_raises('logged out: cannot upload an image',
  $q$insert into storage.objects (bucket_id, name)
     values ('use-case-images', '1a000000-0000-4000-8000-0000000000a1/e1000000-0000-4000-8000-000000000001/4.png')$q$, '42501');

-- ---------------------------------------------------------------------------
-- Clean up (as postgres) and show the results
-- ---------------------------------------------------------------------------

reset role;
select set_config('request.jwt.claims', '', true);

delete from storage.objects
where bucket_id = 'use-case-images'
  and name like '1a000000-0000-4000-8000-0000000000a1/%';

-- Cascades to the test profiles and use cases.
delete from auth.users
where id in ('1a000000-0000-4000-8000-0000000000a1',
             '1b000000-0000-4000-8000-0000000000b1',
             '1c000000-0000-4000-8000-0000000000c1');
delete from public.departments where id = 'd1000000-0000-4000-8000-0000000000d1';

drop function public._test_equals(text, text, text);
drop function public._test_rowcount(text, text, int);
drop function public._test_raises(text, text, text);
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
