This is project for AI Case Tracker

## Supabase setup for login and register

1. Run the SQL files in `supabase/migrations/` in order in the Supabase SQL editor.
2. In `public/js/config.js`, replace `YOUR_SUPABASE_URL` and `YOUR_SUPABASE_ANON_KEY` with the values from Supabase → Project Settings → API. Use only the anon/publishable key, never the `service_role` key.
3. Turn off email confirmation: Supabase → Authentication → Sign In / Providers → Email → "Confirm email" off. New users are then logged in right after registering.
4. Add the site's URL (e.g. the Netlify URL) under Authentication → URL Configuration.
5. Create the demo manager: register on the site, then in Supabase → Table Editor → `profiles` set that user's `role` to `manager`. Users can never make themselves managers.
6. In `public/login.html`, replace `DEMO_MANAGER_EMAIL` and `DEMO_MANAGER_PASSWORD` in the "Demo account" box with that account's login.

## Pages

- `index.html`: public dashboard. Real totals from every use case, for everyone (logged out too), from the database function `dashboard_totals()`.
- `login.html`, `register.html`: log in and create an account. Logged-in users are sent to their landing page.
- `my-use-cases.html`: employee landing page (needs login). Log a use case, see its status and the manager's comment, attach one image, and edit or delete it until a manager has reviewed it.
- `review.html`: manager landing page (managers only; employees are sent to `my-use-cases.html`). All use cases with their author, filters by status and department, and a status + comment form on each.
- `manager-dashboard.html`: team dashboard (managers only). The same totals as the public dashboard (same `dashboard_totals()` function) as cards and tables; "Show charts" switches the breakdowns to bar charts (Chart.js 4.6.3 from jsDelivr, pinned with an SRI hash).

## Use case images and the review lock

Migration `20261214120000_use_case_images_review_lock.sql` creates the private Storage bucket `use-case-images` (5 MB; JPEG, PNG, WebP or GIF) and its policies. Run it in the SQL editor like the other migrations. Only the author and managers can view an image; images are shown through signed URLs that expire after an hour. An employee can edit or delete a use case, and change its image, only while it is unreviewed: status `Idea` and no manager comment. The database enforces this, not just the page.

## Public dashboard totals

Migration `20261215120000_dashboard_totals.sql` adds `public.dashboard_totals()`. Anyone can call it, logged out too, and it returns totals only (hours, counts per status, hours per department, counts per tool, number of people and departments). It never returns use case rows, titles, names or comments. Logged-out visitors still cannot read the `use_cases` or `profiles` tables. Both dashboards use this function.

## Tests

Open `tests/index.html` in a browser. No install or build needed.

Database tests: after applying all migrations, paste `tests/supabase-database-setup.test.sql` then `tests/employee-manager-features.test.sql` and `tests/public-dashboard-real-data.test.sql` into the Supabase SQL editor and run each. Every row should say PASS.
