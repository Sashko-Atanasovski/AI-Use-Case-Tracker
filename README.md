This is project for AI Case Tracker

## Supabase setup for login and register

1. Run the SQL files in `supabase/migrations/` in order in the Supabase SQL editor.
2. In `public/js/config.js`, replace `YOUR_SUPABASE_URL` and `YOUR_SUPABASE_ANON_KEY` with the values from Supabase → Project Settings → API. Use only the anon/publishable key, never the `service_role` key.
3. Turn off email confirmation: Supabase → Authentication → Sign In / Providers → Email → "Confirm email" off. New users are then logged in right after registering.
4. Add the site's URL (e.g. the Netlify URL) under Authentication → URL Configuration.
5. Create the demo users in Supabase → Authentication → Users → Add user, with "Auto Confirm User" on and any password you choose. Passwords are never stored in the repo.

   | Email | Name | Department | Role |
   | --- | --- | --- | --- |
   | `demo.manager@example.com` | Mila Stojanovska | Engineering | manager |
   | `demo.ana@example.com` | Ana Petrovska | Customer Support | employee |
   | `demo.marko@example.com` | Marko Ilievski | Engineering | employee |
   | `demo.elena@example.com` | Elena Stojanova | Finance | employee |
   | `demo.ivana@example.com` | Ivana Trajkova | Marketing | employee |

6. Run `supabase/seed.sql` in the SQL editor. It adds the four departments, fills in the demo users' names, departments and roles (this is the only place the manager role is set), and adds 14 demo use cases. It's safe to run again, and it never touches rows created by real users. If a demo user is missing, it stops with an error that lists the missing emails and writes nothing.
7. Optional: run `tests/seed-data.test.sql` in the SQL editor. Every row should say PASS.

Users can never make themselves managers. Any other manager is set by hand in Supabase → Table Editor → `profiles` → `role`.

## Pages

- `index.html`: public dashboard (sample data for now).
- `login.html`, `register.html`: log in and create an account. Logged-in users are sent to their landing page.
- `my-use-cases.html`: employee landing page (needs login).
- `review.html`: manager landing page (managers only; employees are sent to `my-use-cases.html`).

## Tests

Open `tests/index.html` in a browser. No install or build needed.
