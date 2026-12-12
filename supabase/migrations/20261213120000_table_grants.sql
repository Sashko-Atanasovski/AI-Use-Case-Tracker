-- supabase-database-setup, part 4: table privileges for the API roles.
-- This project does not grant SELECT/INSERT/UPDATE/DELETE on new tables to the API roles
-- automatically (it only gave REFERENCES, TRIGGER and TRUNCATE; TRUNCATE ignores RLS).
-- Start from nothing and grant only what the app needs. RLS policies and triggers still
-- decide which rows and columns each user can touch.

revoke all on public.departments, public.profiles, public.use_cases from anon, authenticated;

-- Logged out (anon): no table access at all. Requests are refused, not just empty.

-- Logged in (authenticated):
grant select                         on public.departments to authenticated;
grant select, update                 on public.profiles    to authenticated;  -- profiles are created by the sign-up trigger
grant select, insert, update, delete on public.use_cases   to authenticated;

-- service_role (server-side only, never in the frontend) keeps full access.
grant all on public.departments, public.profiles, public.use_cases to service_role;
