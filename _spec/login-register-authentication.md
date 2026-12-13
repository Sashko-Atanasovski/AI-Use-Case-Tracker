# Spec for login-register-authentication

branch: claude/feature/login-register-authentication

## Summary

This feature connects the existing login and register forms (`public/login.html`, `public/register.html`) to Supabase Auth, so users can really sign up, log in and log out with email and password. It also adds the page guard every later page needs: logged-out users are sent to the login page, and logged-in users are sent to the page for their role. Employees land on **My use cases** (`public/my-use-cases.html`) and managers on **Review** (`public/review.html`), following the reference designs linked under Design. Every new sign-up is an `employee`. The manager role is only set by hand in the Supabase dashboard, and the database enforces that.

Out of scope here (separate features): the content of the two landing pages (the employee's summary cards, use case form and list; the manager's filters and review table), the live manager dashboard numbers, and the seed data.

## Functional Requirements

1. The browser creates one Supabase client from `public/js/config.js` (Supabase URL and anon/publishable key). If the values are missing, the login and register pages show a clear "App is not configured" message and do not send requests.
2. **Register:** a valid register form calls Supabase sign-up with the trimmed, lowercased email, the unchanged password, and `full_name` and `department_id` (the chosen department, see `login-register-forms`) in the sign-up metadata. It never sends a `role`.
3. After sign-up, the database trigger creates the `profiles` row with role `employee`. The frontend does not insert into `profiles` itself.
4. If sign-up returns a session, the user goes straight to `my-use-cases.html`. If email confirmation is on and no session is returned, the form shows a "Check your email to confirm your account" message and stays on the register page.
5. **Login:** a valid login form calls Supabase sign-in with email and password. On success the app reads the user's own `profiles.role` and redirects:
   - `employee` → `my-use-cases.html` (My use cases).
   - `manager` → `review.html` (Review).
6. **Landing pages:** this feature creates `public/my-use-cases.html` and `public/review.html` as protected page shells that follow the reference designs. Each has:
   - the header from the design, with the nav links for the role (employee: My use cases, Dashboard; manager: Review, My use cases, Dashboard), the current page marked as active, the user's full name, the role badge and a "Log out" button;
   - the page title and intro text from the design (employee: "My AI use cases"; manager: "Team AI use cases");
   - a short "Coming soon" placeholder where the page content will go;
   - the footer with the link to the GitHub repo.

   The page content (summary cards, form, tables, filters) is built later from the same designs, in the "My use cases" and "Manager review" features.
7. **Log out:** the "Log out" button ends the Supabase session and redirects to the login page. After logout, the browser's Back button does not show protected content.
8. **Page guard:** every page behind login checks for a valid session before showing its content. With no session (never logged in, logged out, or the session expired) it redirects to `login.html`. Protected content is not shown, even briefly, before the check finishes.
9. **Manager-only pages:** `review.html` is manager-only. A logged-in employee who opens it is redirected to `my-use-cases.html`. Managers can open both pages, because a manager can do everything an employee can. This redirect is only for convenience: RLS in the database is what protects the data.
10. A logged-in user who opens `login.html` or `register.html` is redirected to the landing page for their role.
11. The header on protected pages shows, as in the designs, the user's full name (or their email if the name is empty), their role badge ("Employee" or "Manager") and the "Log out" button.
12. The public dashboard (`index.html`) shows "Register" and "Log in" when logged out. When logged in it shows a link to the user's landing page ("My use cases" or "Review") and "Log out" instead. All links between pages are relative (`login.html`, not `/login.html`), so they also work when a page is opened straight from disk (`file://`).
13. Supabase errors are shown as readable messages in the form alert, never as raw technical errors:
    - wrong email or password → "Email or password is incorrect."
    - email already registered → "An account with this email already exists. Log in instead."
    - email not confirmed → "Confirm your email before logging in."
    - network failure or Supabase down → "Can't reach the server. Check your connection and try again."
    - anything else → a general "Something went wrong" message.
14. The submit button stays disabled with its loading label while a request runs, and is enabled again after any error.
15. The login page shows a clearly marked "Demo account" box with the demo manager's email and password (grading requirement).
16. Links between login, register, the public dashboard and the two landing pages keep working, and refreshing any page (including protected ones) on Netlify does not return 404.

## Technical Constraints

- The feature is built only with HTML, CSS and JavaScript (vanilla).
- No other programming language, framework or build tool may be used without asking the user for permission first.
- `supabase-js` is the only library added, loaded without npm or a build step (a pinned version from a CDN `<script>` tag).
- Only the anon/publishable key goes into `public/js/config.js`. The `service_role` key never appears in frontend code, the repo or Netlify.
- Roles come from the database only (`profiles.role`). The frontend never sends, stores or trusts a role chosen by the user; it reads it from `profiles` for redirects and the header only.
- No SQL changes are expected: the sign-up trigger, the role protection and the RLS policies from `supabase-database-setup` are used as they are. (The later department dropdown adds one migration, `20261213140000_departments_for_register.sql`, so logged-out visitors can read `departments`.)
- The session is kept by `supabase-js` (browser storage). No passwords or tokens are written anywhere else.
- Keep the existing validation, eye toggle and loading/error behaviour from `login-register-forms`; only the stubs are replaced.
- The landing pages reuse the existing header, footer and badge styles in `public/css/styles.css`, and are built as plain HTML pages (the designs are a visual reference, not code to copy).

## Design

Dark mode with a greenish color palette. Use these colors (as CSS variables):

| Role           | Variable                | Color     |
| -------------- | ----------------------- | --------- |
| Background     | `--color-bg`            | `#0d1512` |
| Surface / card | `--color-surface`       | `#14211b` |
| Raised surface | `--color-surface-2`     | `#1b2c24` |
| Border         | `--color-border`        | `#2a4236` |
| Text           | `--color-text`          | `#e3efe8` |
| Muted text     | `--color-text-muted`    | `#9bb5a8` |
| Primary        | `--color-primary`       | `#3ddc84` |
| Primary hover  | `--color-primary-hover` | `#2fbf70` |
| Accent         | `--color-accent`        | `#a3e635` |
| Warning        | `--color-warning`       | `#e6b450` |
| Error          | `--color-error`         | `#ef6b6b` |

Feature-specific UI notes:

- **Reference designs** (canvas "AI Use-Case Tracker: main page designs"):
  - Employee landing page, My use cases: <https://claude.ai/artifact/Rt8kbV2otfHotTAzbGjLXB#play-15dd8cd198dd> (artboard "Employee: My use cases (logged in)", with the phone version in "Employee: My use cases (phone, logged in)").
  - Manager landing page, Review: <https://claude.ai/artifact/Rt8kbV2otfHotTAzbGjLXB#play-fb0bbd551a59> (artboard "Manager: Review queue (logged in)").
  - The designs' colours are the palette above: use the CSS variables, no new colour values.
- Header on protected pages, as in the designs: logo and name on the left; on the right the nav links (active one on `--color-surface-2`, others in `--color-text-muted`), the role badge, the user's name in `--color-text-muted`, and a secondary "Log out" button with a `--color-border` border. Employee badge: `--color-border` border with `--color-text-muted` text. Manager badge: `--color-primary` border and text.
- "Demo account" box on the login page: `--color-surface-2` background, `--color-accent` left border, email and password in a monospace style so they are easy to copy.
- The "Check your email" message uses the existing info alert style (`.form-alert--info`).
- While the page guard checks the session, protected pages show a simple "Loading…" state instead of their content.
- Everything stays responsive on laptop, tablet and phone widths (breakpoints 640px / 1024px); the header items wrap or stack on phones without horizontal scroll, as in the phone design.

## Possible Edge Cases

- `config.js` has empty or wrong Supabase values (for example the dashboard page address `https://supabase.com/dashboard/project/<ref>` instead of the API URL `https://<ref>.supabase.co`).
- Email confirmation is on in Supabase: sign-up succeeds but returns no session; logging in before confirming fails.
- Registering with an email that already exists (Supabase may return a fake success instead of an error when confirmation is on).
- Sign-up succeeds but the `profiles` row is missing or can't be read: the user should see an error and be signed out, not get stuck on a blank page.
- A profile with an unexpected role value or an empty `full_name`.
- A manager is demoted to employee (or promoted) while logged in: the next page load uses the new role.
- The session expires or is revoked while a page is open; the next request or reload sends the user to login.
- Logged in in two tabs and logged out in one.
- Network offline during login, sign-up, logout or the session check.
- Opening `my-use-cases.html` or `review.html` by typing the URL directly, or refreshing it on Netlify.
- Pressing Back after logout.
- Double-clicking submit or the Log out button.
- A very long full name in the header on a phone.
- Uppercase or space-padded emails; passwords with spaces or special characters.

## Acceptance Criteria

- [ ] A new user can register on the live site, and their `profiles` row has their full name and role `employee`.
- [ ] Register never sends a role; it sends the chosen department.
- [ ] With email confirmation on, the user sees the "Check your email" message after registering.
- [ ] An employee logs in and lands on `my-use-cases.html`; the demo manager logs in and lands on `review.html`.
- [ ] Both landing pages match the reference designs' header, page title and footer, with a "Coming soon" placeholder for the content.
- [ ] Log out ends the session and returns to the login page; Back does not show protected content.
- [ ] Opening either landing page while logged out redirects to the login page without flashing its content.
- [ ] An employee opening `review.html` is redirected to `my-use-cases.html`; a manager can open both pages.
- [ ] Logged-in users opening login/register are redirected to their landing page.
- [ ] Wrong password, existing email, unconfirmed email and network errors show the readable messages listed above.
- [ ] The login page shows the demo manager's email and password.
- [ ] Only the anon/publishable key is in the repo; no `service_role` key anywhere.
- [ ] Only HTML, CSS and JavaScript (plus `supabase-js`) are used; no framework or build tool.
- [ ] The dark green palette is applied through the CSS variables above.
- [ ] Layout works on laptop, tablet and phone widths.

## Open Questions

All decided (2026-12-13).

### Decisions (2026-12-13)

- Employee landing page: **My use cases**, `public/my-use-cases.html`, following the design at <https://claude.ai/artifact/Rt8kbV2otfHotTAzbGjLXB#play-15dd8cd198dd>.
- Manager landing page: **Review**, `public/review.html`, following the design at <https://claude.ai/artifact/Rt8kbV2otfHotTAzbGjLXB#play-fb0bbd551a59>.
- This feature builds both pages as protected shells (header, title, footer). Their content comes in later features.
- **Email confirmation is off** in Supabase, so sign-up returns a session and goes straight to `my-use-cases.html`. The "Check your email" path stays in the code in case it is turned on. *Status 2026-12-13: still on in the project (`mailer_autoconfirm: false`); the user turns it off in Authentication → Sign In / Providers → Email.*
- **Supabase URL, anon key and the demo manager's email and password** are placeholders in `public/js/config.js` and `public/login.html`. The user fills them in (steps in `README.md`). While the config placeholders remain, the forms show "App is not configured".
  - *2026-12-13:* `config.js` is filled in: API URL `https://xwbgqcwddczxwlbdrdbb.supabase.co` and a publishable key (`sb_publishable_...`). The demo manager's email and password are still placeholders in `login.html`.
  - A read-only check with the publishable key showed that email sign-up is enabled, and that the `departments`, `profiles` and `use_cases` tables exist (logged-out requests are refused, as intended). So the migrations have been run.
- **`index.html` links** are relative, and a "Register" link (shown only when logged out) sits next to "Log in". Before this, the root-absolute links (`/login.html`) broke when the page was opened from disk.
- **supabase-js** v2, pinned to 2.120.0, loaded from jsDelivr (UMD build) with a subresource integrity hash.
- After login, users always go to their role's landing page (no "return to" link).
- The public dashboard keeps its sample data; live numbers come with the manager dashboard feature.
- No "Forgot password" for now.
- `claude/feature/remove-register-department` was merged into `main` first; this branch was fast-forwarded onto it.

## Testing Guidelines

Create a test file(s) in the ./tests folder for the new feature and create meaningful tests for the following cases, without going too heavy:

- Register (Supabase client mocked): sends the normalized email, the unchanged password, and `full_name` and `department_id` in the metadata, never a role. With no session returned, the "Check your email" message is shown.
- Login (mocked): an `employee` profile redirects to `my-use-cases.html` and a `manager` profile to `review.html`.
- Page guard: no session redirects to `login.html`; an employee on `review.html` is redirected to `my-use-cases.html`; a manager can open both pages.
- Header: shows the right nav links, active link and role badge for each role, and falls back to the email when the full name is empty.
- Logged-in user on login/register is redirected to their landing page.
- Error mapping: wrong credentials, existing email, unconfirmed email, network failure and an unknown error each give the right readable message and re-enable the submit button.
- Log out calls Supabase sign-out and redirects to the login page.
- Missing config values show the "App is not configured" message and send no request.
