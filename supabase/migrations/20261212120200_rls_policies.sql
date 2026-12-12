-- supabase-database-setup, part 3 of 3: Row Level Security.
-- RLS is on for every table. Every policy is for the authenticated role only, so logged-out
-- (anon) requests see no rows and can write nothing. Missing policies mean "denied".
-- auth.uid() and is_manager() are wrapped in (select ...) so Postgres evaluates them once
-- per query instead of once per row.

alter table public.departments enable row level security;
alter table public.profiles    enable row level security;
alter table public.use_cases   enable row level security;

-- departments: every logged-in user can read; nobody writes through the API ----
create policy "Logged-in users can read departments"
  on public.departments for select
  to authenticated
  using (true);

-- profiles: own profile, managers see all; profiles are created only by the trigger
create policy "Users read their own profile, managers read all"
  on public.profiles for select
  to authenticated
  using (id = (select auth.uid()) or (select public.is_manager()));

-- Own full_name / department_id only. role is blocked by guard_profile_update().
create policy "Users update their own profile"
  on public.profiles for update
  to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- use_cases ----------------------------------------------------------------
create policy "Users read their own use cases, managers read all"
  on public.use_cases for select
  to authenticated
  using (user_id = (select auth.uid()) or (select public.is_manager()));

create policy "Users create their own use cases"
  on public.use_cases for insert
  to authenticated
  with check (user_id = (select auth.uid()));

-- status / manager_comment are blocked for employees by guard_use_case_write().
create policy "Users update their own use cases"
  on public.use_cases for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Only status / manager_comment on other people's rows (enforced by guard_use_case_write()).
create policy "Managers update any use case"
  on public.use_cases for update
  to authenticated
  using ((select public.is_manager()))
  with check ((select public.is_manager()));

create policy "Users delete their own use cases"
  on public.use_cases for delete
  to authenticated
  using (user_id = (select auth.uid()));
