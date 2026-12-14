-- employee-manager-features: image attachments and the review lock.
--   1. use_cases.image_path: the Storage path of the one image a use case can have.
--   2. manager_comment is at most 500 characters.
--   3. Review lock: an employee can edit or delete their own use case only BEFORE manager
--      review, i.e. while status is still Idea and there is no manager comment.
--      Enforced with RLS, so the API refuses it too (the UI only hides the buttons).
--   4. A private Storage bucket "use-case-images" (5 MB, JPEG/PNG/WebP/GIF) with policies:
--      only the author and managers can view an image; only the author uploads or deletes,
--      and only while the use case is not reviewed.
-- Every image path is {user_id}/{use_case_id}/{timestamp}.{ext}.
-- Run in the Supabase SQL editor after the earlier migrations.

-- 1 + 2. Columns and checks ------------------------------------------------------
alter table public.use_cases
  add column if not exists image_path text;

alter table public.use_cases
  drop constraint if exists use_cases_image_path_own_folder,
  add constraint use_cases_image_path_own_folder
    check (image_path is null or image_path like user_id::text || '/' || id::text || '/%');

alter table public.use_cases
  drop constraint if exists use_cases_manager_comment_length,
  add constraint use_cases_manager_comment_length
    check (manager_comment is null or char_length(manager_comment) <= 500);

-- 3. Review lock -------------------------------------------------------------------
-- These replace the policies from 20261212120200_rls_policies.sql. A reviewed row simply
-- does not match, so the update / delete affects 0 rows. The update policy for managers and
-- guard_use_case_write() are unchanged: managers still change only status and comment on
-- use cases of other people, and employees still cannot change status or comment at all.
drop policy if exists "Users update their own use cases" on public.use_cases;
drop policy if exists "Users update their own use cases before review" on public.use_cases;
create policy "Users update their own use cases before review"
  on public.use_cases for update
  to authenticated
  using (user_id = (select auth.uid()) and status = 'Idea' and manager_comment is null)
  with check (user_id = (select auth.uid()));

drop policy if exists "Users delete their own use cases" on public.use_cases;
drop policy if exists "Users delete their own use cases before review" on public.use_cases;
create policy "Users delete their own use cases before review"
  on public.use_cases for delete
  to authenticated
  using (user_id = (select auth.uid()) and status = 'Idea' and manager_comment is null);

-- 4. Storage -------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('use-case-images', 'use-case-images', false, 5242880,
        array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Helpers for the Storage policies. They take the use case id as text (the second folder
-- of the path) and run as the caller, so RLS on use_cases still applies.

-- Is this use case owned by the caller, and not reviewed yet?
create or replace function public.can_change_use_case_image(p_use_case_id text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.use_cases u
    where u.id::text = p_use_case_id
      and u.user_id = auth.uid()
      and u.status = 'Idea'
      and u.manager_comment is null
  );
$$;

-- Has this use case been reviewed? (false when it no longer exists)
create or replace function public.use_case_is_reviewed(p_use_case_id text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.use_cases u
    where u.id::text = p_use_case_id
      and (u.status <> 'Idea' or u.manager_comment is not null)
  );
$$;

revoke execute on function public.can_change_use_case_image(text) from public, anon;
revoke execute on function public.use_case_is_reviewed(text) from public, anon;
grant execute on function public.can_change_use_case_image(text) to authenticated;
grant execute on function public.use_case_is_reviewed(text) to authenticated;

-- Policies on storage.objects, for logged-in users only (anon gets nothing).
-- There is no UPDATE policy: uploads never overwrite, a new image gets a new path.
drop policy if exists "Use case images: author and managers can view" on storage.objects;
create policy "Use case images: author and managers can view"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'use-case-images'
    and ((storage.foldername(name))[1] = (select auth.uid())::text
         or (select public.is_manager()))
  );

drop policy if exists "Use case images: author uploads before review" on storage.objects;
create policy "Use case images: author uploads before review"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'use-case-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and public.can_change_use_case_image((storage.foldername(name))[2])
  );

-- Allowed while the use case is unreviewed, and after it was deleted (cleanup).
drop policy if exists "Use case images: author deletes unless reviewed" on storage.objects;
create policy "Use case images: author deletes unless reviewed"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'use-case-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and not public.use_case_is_reviewed((storage.foldername(name))[2])
  );
