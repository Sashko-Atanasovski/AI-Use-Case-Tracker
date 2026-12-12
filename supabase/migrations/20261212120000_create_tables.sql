-- supabase-database-setup, part 1 of 3: tables, constraints and indexes.
-- Run the migrations in timestamp order (Supabase dashboard → SQL editor, or `supabase db push`).
-- Spec: _spec/supabase-database-setup.md

-- Departments ---------------------------------------------------------------
create table public.departments (
  id   uuid primary key default gen_random_uuid(),
  name text not null unique check (btrim(name) <> '')
);

-- Profiles: one row per auth user, created by the handle_new_user() trigger --
create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  full_name     text,
  department_id uuid references public.departments (id) on delete restrict,
  role          text not null default 'employee' check (role in ('employee', 'manager')),
  created_at    timestamptz not null default now()
);

-- Use cases -----------------------------------------------------------------
create table public.use_cases (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null default auth.uid()
                         references public.profiles (id) on delete cascade,
  title                text not null check (btrim(title) <> ''),
  problem              text not null check (btrim(problem) <> ''),
  ai_tool              text not null
                         check (ai_tool in ('ChatGPT', 'Claude', 'Copilot', 'Gemini', 'Other')),
  department_id        uuid not null references public.departments (id) on delete restrict,
  hours_saved_per_week numeric not null default 0
                         check (hours_saved_per_week >= 0 and hours_saved_per_week <= 168),
  status               text not null default 'Idea'
                         check (status in ('Idea', 'Testing', 'In use', 'Rejected')),
  manager_comment      text,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

create index use_cases_user_id_idx       on public.use_cases (user_id);
create index use_cases_department_id_idx on public.use_cases (department_id);
create index use_cases_status_idx        on public.use_cases (status);
create index use_cases_created_at_idx    on public.use_cases (created_at desc);
create index profiles_department_id_idx  on public.profiles (department_id);
