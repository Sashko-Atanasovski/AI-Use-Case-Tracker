-- register-department-dropdown: the register form (used while logged out) lists the departments.
-- Run this after the earlier migrations. It is safe to run twice.

-- 1. The departments users can choose from.
insert into public.departments (name)
values ('Sales'), ('Marketing'), ('Finance'), ('HR'), ('IT')
on conflict (name) do nothing;

-- 2. Logged-out visitors (anon) may READ departments (id and name only, nothing private).
--    They still cannot insert, update or delete them, and still have no access to
--    profiles or use_cases.
grant select on public.departments to anon;

create policy "Anyone can read departments"
  on public.departments for select
  to anon
  using (true);
