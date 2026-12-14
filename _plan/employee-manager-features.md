# Plan: employee-manager-features

## Context

[_spec/employee-manager-features.md](_spec/employee-manager-features.md) replaces the "Coming soon" placeholders with the app's real logged-in features:
- employees log, edit and delete their own use cases, each with one optional image;
- managers review every use case (filter, set status, comment);
- managers get a dashboard with totals in cards and tables, plus a "Show charts" toggle.

Auth, the page guard, the schema, RLS and the write-guard trigger already exist. This feature adds the UI, a small data layer, image storage and the review lock.

User decisions (2026-12-14):
- **Manager dashboard:** a new manager-only page, `public/manager-dashboard.html`, with real data. Managers can already read all rows through RLS. The public `index.html` stays as it is.
- **Charts:** **Chart.js from a CDN**: a pinned version, loaded with an SRI `integrity` hash and only on the manager dashboard. There is no build step.
- **Images:** JPEG, PNG, WebP or GIF, at most **5 MB**. They can be attached in both the create form and the edit form.
- **Edit rule:** an employee can edit or delete a use case **only before manager review**. "Reviewed" means `status <> 'Idea'` or `manager_comment is not null`. The database enforces this through RLS and Storage policies, not just the UI.

Defaults for the spec's other open questions (they can be changed later):
- "Most used AI tools" counts every status, and departments with 0 hours are hidden, as on the public dashboard.
- The view (tables or charts) is not remembered between visits.
- The department dropdown starts on the employee's profile department.
- The manager comment is at most 500 characters, enforced in the database too.
- A manager saves status and comment together with one **Save** per use case.
- There is no pagination.
- Seed data is out of scope.

Work happens on `claude/feature/employee-manager-features`. Nothing is committed: you commit with `/commit`.

## Files

```
supabase/migrations/20261214120000_use_case_images_review_lock.sql   new
public/js/use-case-logic.js        new  pure: validation, file checks, filters, sorting, row mapping
public/js/use-case-service.js      new  supabase-js calls for use cases + Storage
public/js/my-use-cases.js          new  employee page UI
public/js/review.js                new  manager review UI
public/js/manager-dashboard.js     new  tables / Chart.js toggle
public/manager-dashboard.html      new
public/my-use-cases.html           edit: real content, scripts, nav
public/review.html                 edit: real content, scripts, nav
public/index.html                  edit: "Team dashboard" manager-only nav link
public/js/page-guard.js            edit: dispatch "auth:ready" with { user, profile }
public/js/auth-service.js          edit: getProfile also selects department_id
public/js/dashboard.js             edit: expose totalCards() for reuse
public/css/styles.css              edit: forms, tables, badges, review cards, toggle, dialog
tests/use-case-logic.test.js       new
tests/use-case-service.test.js     new  (fake client, like tests/auth-session.test.js)
tests/employee-manager-features.test.sql  new  (SQL editor, like supabase-database-setup.test.sql)
tests/index.html                   edit: load the new scripts and tests
README.md                          edit: pages, migration, Storage
_plan/employee-manager-features.md copy of this plan
```

All JS stays as **classic scripts with a `window.X` namespace** (as with `DashboardLogic` and `AuthService`), so pages and `tests/index.html` work from `file://`. The DOM is built with `textContent`/`createElement`, never with `innerHTML` filled from data.

## 1. Migration (`supabase/migrations/20261214120000_…sql`)

- `alter table public.use_cases add column image_path text`, with a check `image_path is null or image_path like user_id::text || '/' || id::text || '/%'`. The path has to sit in the author's own folder.
- A check that `manager_comment` is null or at most 500 characters.
- **Review lock:** drop and re-create the policies "Users update their own use cases" and "Users delete their own use cases" with `using (user_id = auth.uid() and status = 'Idea' and manager_comment is null)`. The managers' update policy and `guard_use_case_write()` stay unchanged: managers can still change only status and comment on other people's rows.
- **Bucket:** `insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('use-case-images', …, false, 5242880, '{image/jpeg,image/png,image/webp,image/gif}') on conflict do nothing`.
- **Storage policies** on `storage.objects`, for `to authenticated` only. Path: `{user_id}/{use_case_id}/{timestamp}.{ext}`.
  - select: the bucket matches, and `(storage.foldername(name))[1] = auth.uid()::text` or `public.is_manager()`.
  - insert: the folder is your own, and an **unreviewed** use case of yours exists with `id::text = (storage.foldername(name))[2]`.
  - delete: the folder is your own, and no **reviewed** use case exists for that folder. Deleting the image after its row is gone is therefore allowed.
  - There is no update policy (uploads never overwrite) and no anon access.

## 2. `public/js/use-case-logic.js` → `window.UseCaseLogic` (pure)

- `STATUSES`, `TOOLS` (re-use `DashboardLogic` lists), `MAX_IMAGE_BYTES = 5 MB`, `IMAGE_TYPES`, `MAX_COMMENT = 500`.
- `validateUseCase(values)` returns `{ field: message }`, following the `AuthValidation` style ([auth-validation.js](public/js/auth-validation.js)):
  - title: not blank, at most 150 characters;
  - problem: not blank, at most 2000 characters;
  - tool: one of `TOOLS`;
  - department: chosen;
  - hours: a number from 0 to 168 (the database limit). Decimals are fine.
- `validateImage(file)`: checks the type is in the list and the size is at most 5 MB, and returns the error text or `null`.
- `validateComment(text)`: at most 500 characters. Blank becomes `null`.
- `isReviewed(row)`: true when `status !== 'Idea'` or the comment is not empty.
- `sortNewestFirst(rows)`, and `filterUseCases(rows, { status, departmentId })`, where `''` means All.
- `imagePath(userId, useCaseId, file)`: builds the Storage path (a timestamp plus the extension from the MIME type).
- `toDashboardRows(rows)`: maps database rows to the `{ status, ai_tool, department, hours, author }` shape that `DashboardLogic.computeTotals` expects.

## 3. `public/js/use-case-service.js` → `window.UseCaseService.create(client)` / `fromConfig()`

It uses the same `call()` / `{ data, error }` handling as [auth-service.js](public/js/auth-service.js), and maps errors to messages with `AuthErrors` (network and generic). It adds one message for `42501`: "This use case has been reviewed and can't be changed anymore."

- `listMine(userId)`: `.eq('user_id', userId)`, explicitly. Without it a manager would see every row under RLS. Ordered by `created_at desc`, and joins `department:departments(name)`.
- `listAll()`: managers only. Selects `*`, `author:profiles!use_cases_user_id_fkey(full_name)` and `department:departments(name)`, newest first.
- `createUseCase(values)`: inserts without status or comment and returns the row.
- `updateUseCase(id, values)`.
- `deleteUseCase(row)`: deletes the row, then removes the image as best effort.
- `review(id, status, comment)`: updates only `status` and `manager_comment`.
- `uploadImage(userId, useCaseId, file)` → path; `setImage(row, file)`: uploads, updates `image_path`, then removes the old file; `removeImage(row)`.
- `signedUrls(paths)`: `createSignedUrls(paths, 3600)`. `signedUrl(path)` is called again when an image is opened large, which covers expired URLs.
- `dashboardRows()`: `status, ai_tool, hours_saved_per_week, user_id, department:departments(name)`.

**Create with an image:** insert the row, then upload. If the upload fails, the use case stays saved and the user sees "Saved, but the image couldn't be uploaded. Try again from Edit."

## 4. Page guard hook

After `showContent()`, [page-guard.js](public/js/page-guard.js) dispatches `document` event `auth:ready` with `detail = { user, profile }`. Page scripts start from that event, so there is no second session or profile fetch. `getProfile` adds `department_id` to its select, to fill the form's default department.

## 5. Employee page (`my-use-cases.html` + `my-use-cases.js`)

- Intro, a **"Log a use case"** primary button (`aria-expanded`), and a hidden form section.
- The form fields are title, problem (a textarea), AI tool (select), department (loaded with `AuthService.listDepartments()`), hours (`type=number min=0 max=168 step=any`), and image (`accept` set to the four types, with a preview and a "Remove image" option on edit). Each field shows its error under it, using the existing `.field` / `.field-error` / `.form-alert` styles.
- Edit uses the same form, with the heading "Edit use case" and Cancel. Status and manager comment are shown read-only.
- The list is a `<table>` with title, AI tool, hours/week (`DashboardLogic.formatHours`), a status badge, the comment, an image thumbnail and actions. On phones each row stacks as a card (CSS, `data-label`).
- Edit and Delete appear only when `!isReviewed(row)`. Reviewed rows show "Reviewed, can't be changed". Delete asks with `confirm()` first.
- Saves update the list in place: a new row goes on top. The page has loading, empty ("You haven't logged a use case yet", plus the button) and error + Retry states.
- The thumbnail opens a `<dialog>` with the large image, using a fresh signed URL.

## 6. Manager review (`review.html` + `review.js`)

- Filters: a status select (All plus the four statuses) and a department select (All plus the departments from the database). Both filter the loaded list on the client with `filterUseCases`. When nothing matches: "No use cases match these filters."
- Each use case is a card showing author, title, problem, tool, department, hours, date, a status badge and "View image" when there is one. It has a status `<select>`, a comment `<textarea maxlength=500>` with a counter, and **Save**.
- A save shows "Saved" when it works. When it fails, the old values come back and an error shows.
- The nav gets a **"Team dashboard"** link.

## 7. Manager dashboard (`manager-dashboard.html` + `manager-dashboard.js`)

- `<body data-auth="manager">`, so employees are sent to their own page by the existing guard.
- Data loads once: `dashboardRows()` → `toDashboardRows` → `DashboardLogic.computeTotals`. It reuses `Dashboard.totalCards(t)`, which this feature exposes, for the "Hours saved / week (In use)" card and its siblings.
- **Default view: tables.** Use cases by status (all four, with 0s), hours by department (highest first), and most used AI tools (rank, tool, count, ties on one line through `DashboardLogic.rankTools`).
- **"Show charts"** button (`aria-pressed`, the label switches to "Show tables"). It replaces the three tables with Chart.js bar charts, built from the same totals: a vertical bar chart for status and horizontal bars for departments and tools.
  - Colours come from the CSS variables through `getComputedStyle`. Status colours match the badges.
  - A small inline plugin writes each value at the end of its bar, so no hover is needed.
  - Charts are `destroy()`ed when switching back, and an empty dataset shows the empty message instead of a blank canvas.
  - Before writing the chart code, read the `dataviz` skill.
- Chart.js is pinned, e.g. `chart.js@4.x/dist/chart.umd.min.js`. Its SRI hash is computed during implementation (`curl … | openssl dgst -sha384 -binary | openssl base64 -A`). If it fails to load, the toggle shows "Charts couldn't be loaded" and the tables stay.

## 8. CSS

New components go in [styles.css](public/css/styles.css), using only the existing palette variables:
- form layout: a textarea and a file input with preview;
- `.status-badge--*`, which reuse the status colours;
- a responsive table that stacks below 640px;
- review cards, the filter bar, the view toggle, `<dialog>` and the chart container (a fixed height so the layout doesn't jump).

Tap targets are at least 44px, and there is no horizontal scroll at 360px.

## 9. Tests

- `tests/use-case-logic.test.js`:
  - validation, including the happy path, blank fields, a negative or non-numeric hours value, and 0 and 2.5 accepted;
  - image type and size;
  - comment length;
  - `isReviewed`;
  - newest-first sort;
  - filters (status only, department only, both, All, no matches);
  - `toDashboardRows`, followed by `computeTotals` totals.
- `tests/use-case-service.test.js`, with a fake client that records calls:
  - `listMine` filters by `user_id`;
  - create sends no status or comment;
  - `review` sends only status and comment;
  - a failed upload after insert gives the "Saved, but…" message;
  - a `42501` error maps to the reviewed message;
  - the view toggle switches label, `aria-pressed` and content, using a stubbed `Chart`.
- `tests/employee-manager-features.test.sql`, in the same style as the existing SQL test:
  - an employee can't change status or comment;
  - an employee can update and delete an unreviewed use case of their own, but not a reviewed one;
  - an employee can't read another user's use case;
  - a manager can set status and comment, but can't change the title on someone else's row;
  - the comment is limited to 500 characters;
  - `image_path` outside your own folder is rejected;
  - Storage select works for the author and a manager, but not for another employee or anon. This uses `storage.objects` rows inserted by the script. If the SQL editor blocks direct `storage.objects` writes, this part becomes a manual browser check, and the file will say so.

## Verification

1. Apply the new migration in the Supabase SQL editor, then run `tests/employee-manager-features.test.sql` and `tests/supabase-database-setup.test.sql`. Every row should say PASS.
2. Open `tests/index.html`: everything should pass.
3. In a browser, on a local server or Netlify, as an **employee**:
   - log a use case with and without an image (it should show at the top as Idea);
   - try validation errors;
   - edit it and replace the image, then delete it;
   - try a 6 MB file and a `.pdf` (both should be rejected).
4. As the **manager**:
   - filter by status and department;
   - set Testing and add a comment.

   Then back as the employee: the row shows them, with no Edit or Delete.
5. Security checks in DevTools:
   - as the employee, `supabase.from('use_cases').update({status:'In use'})` fails;
   - updating the reviewed row fails;
   - `storage.from('use-case-images').createSignedUrl(<other user's path>)` fails;
   - the manager gets a URL for the same path.
6. Manager dashboard:
   - the numbers match a hand calculation;
   - "Show charts" and "Show tables" switch the view, and the values are visible on the bars;
   - an employee who opens the page is sent to My use cases.
7. DevTools device sizes 360, 768 and 1280: no horizontal scroll, tables stack on phones.
8. `git status`: changes only on `claude/feature/employee-manager-features`, uncommitted.
