-- supabase-database-setup, part 2 of 3: functions and triggers.
-- RLS works per row, not per column. These triggers add the column rules:
--   * nobody can change their own role through the API
--   * employees cannot set or change status / manager_comment, even on their own rows
--   * managers can change only status / manager_comment on other people's use cases
-- The rules apply only to API callers (roles anon and authenticated). The Supabase dashboard
-- and SQL editor run as postgres, so the demo manager can still be promoted there by hand.
-- Every function pins search_path to '' and uses fully qualified names.

-- Is the logged-in user a manager? ------------------------------------------
-- security definer: reads profiles without going through RLS, so the profiles policy that
-- calls it does not recurse.
create or replace function public.is_manager()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'manager'
  );
$$;

revoke execute on function public.is_manager() from public, anon;
grant execute on function public.is_manager() to authenticated;

-- updated_at on every change ------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger use_cases_set_updated_at
  before update on public.use_cases
  for each row execute function public.set_updated_at();

-- New sign-up → profile with role employee ----------------------------------
-- full_name and department_id come from the sign-up metadata
-- (supabase.auth.signUp({ ..., options: { data: { full_name, department_id } } })).
-- A role in the metadata is ignored. An invalid or unknown department becomes null, so a
-- bad value never blocks the sign-up.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_full_name     text;
  v_department    text;
  v_department_id uuid;
begin
  v_full_name  := nullif(btrim(new.raw_user_meta_data ->> 'full_name'), '');
  v_department := btrim(new.raw_user_meta_data ->> 'department_id');

  if v_department ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select d.id into v_department_id
    from public.departments d
    where d.id = v_department::uuid;
  end if;

  insert into public.profiles (id, full_name, department_id)
  values (new.id, v_full_name, v_department_id);

  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Profiles: role, id and created_at are read-only for API callers -------------
create or replace function public.guard_profile_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') then
    if new.role is distinct from old.role then
      raise exception 'You cannot change a role'
        using errcode = '42501';
    end if;

    if new.id is distinct from old.id or new.created_at is distinct from old.created_at then
      raise exception 'id and created_at cannot be changed'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

create trigger profiles_guard_update
  before update on public.profiles
  for each row execute function public.guard_profile_update();

-- Use cases: status / manager_comment belong to managers ----------------------
-- Rejects the request with an error (errcode 42501) rather than silently resetting values,
-- so supabase-js returns a normal error object.
create or replace function public.guard_use_case_write()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_is_manager boolean := false;
  v_review_columns text[] := array['status', 'manager_comment', 'updated_at'];
begin
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;

  if current_user = 'authenticated' then
    v_is_manager := public.is_manager();
  end if;

  if tg_op = 'INSERT' then
    if not v_is_manager
       and (new.status is distinct from 'Idea' or new.manager_comment is not null) then
      raise exception 'Only managers can set status or manager_comment'
        using errcode = '42501';
    end if;
    return new;
  end if;

  -- UPDATE
  if new.id is distinct from old.id
     or new.user_id is distinct from old.user_id
     or new.created_at is distinct from old.created_at then
    raise exception 'id, user_id and created_at cannot be changed'
      using errcode = '42501';
  end if;

  if not v_is_manager then
    if new.status is distinct from old.status
       or new.manager_comment is distinct from old.manager_comment then
      raise exception 'Only managers can change status or manager_comment'
        using errcode = '42501';
    end if;
  elsif old.user_id is distinct from auth.uid() then
    -- A manager reviewing someone else's use case: only the review columns may change.
    if (to_jsonb(new) - v_review_columns) is distinct from (to_jsonb(old) - v_review_columns) then
      raise exception 'Managers can only change status and manager_comment on other people''s use cases'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

create trigger use_cases_guard_write
  before insert or update on public.use_cases
  for each row execute function public.guard_use_case_write();
