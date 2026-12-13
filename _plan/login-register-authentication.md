# Plan: login-register-authentication

## Context

`_spec/login-register-authentication.md` describes the next step after `login-register-forms` and `supabase-database-setup`. The forms exist, but sign-in and sign-up are still stubs (`public/js/auth-forms.js`). There is no session handling, no page guard and no page to land on after login. This feature connects the forms to Supabase Auth and adds:

- log out
- a page guard
- role-based redirects
- the two landing page shells from the user's canvas designs: `my-use-cases.html` for employees, `review.html` for managers
- the demo manager box on the login page.

User decisions (2026-12-13):

- Email confirmation is **off**. Sign-up returns a session and goes straight to `my-use-cases.html`. The "Check your email" path is still handled.
- Supabase URL, anon key and the demo manager's email and password: **placeholders**. The user fills them in.
- supabase-js **v2, pinned, from the jsDelivr CDN** (UMD build, so no npm).
- After login, always go to the role's landing page. There is no return-to.
- The public dashboard keeps its sample data. No "Forgot password".
- `remove-register-department` is now merged into `main` (c5d8621), so that question is closed.

Saved rules: vanilla HTML, CSS and JS only; green dark palette through CSS variables; responsive at 640px and 1024px; no commits (the user runs `/commit`).

## Step 0: branch base

The branch has no commits, only the untracked spec. Run `git merge --ff-only origin/main` to pick up the department removal. Confirm we're on `claude/feature/login-register-authentication`.

## New JS (each one IIFE → `window.X`, like the existing files)

1. **`public/js/supabase-client.js`** → `window.SupabaseClient`
   - `isConfigured()` checks that `APP_CONFIG.SUPABASE_URL` and `SUPABASE_ANON_KEY` are non-empty and not the placeholder text.
   - `get()` creates `window.supabase.createClient(...)` once and returns it, or `null` when not configured.

2. **`public/js/auth-errors.js`** (pure) → `window.AuthErrors.toMessage(err)`
   - Maps by `err.code`, then `err.status` and message, to the spec's messages:
     - `invalid_credentials` → wrong email or password
     - `user_already_exists` / `email_exists` → email already registered
     - `email_not_confirmed` → email not confirmed
     - `weak_password` → password too weak
     - status 0, `TypeError` or "Failed to fetch" → can't reach the server
     - anything else → the generic message.

3. **`public/js/auth-service.js`** → `window.AuthService.create(client)`. Thin wrappers that throw `{ userMessage }` errors through `AuthErrors`:
   - `signIn(email, password)`
   - `signUp(email, password, fullName)`: sends `options.data = { full_name }` only, no role and no department.
   - `signOut()`
   - `getSession()`
   - `getProfile(userId)`: `profiles.select('full_name, role').eq('id', …).single()`.

   It also exposes the pure `landingPageFor(role)`: `manager` → `review.html`, anything else → `my-use-cases.html`.

4. **`public/js/page-guard.js`** → `window.PageGuard`. It runs on `DOMContentLoaded` when `<body data-auth="…">` is set:
   - `data-auth="employee"` / `"manager"` (protected pages):
     - The page starts with `<main hidden>` and a visible "Loading…" element, so nothing flashes.
     - Get the session. With none, `location.replace('login.html')`.
     - Read the profile. If it's missing or can't be read: sign out and go to login with a short error.
     - If the page needs `manager` and the role isn't manager, replace with `my-use-cases.html`.
     - Otherwise fill the header: name (email if empty), role badge, and show the manager-only "Review" nav link for managers. Then unhide `<main>`.
   - `data-auth="guest"` (login, register): with a session, replace with the role's landing page.
   - `data-auth="optional"` (`index.html`): if logged in, swap "Log in" for a link to the landing page plus Log out.
   - Every `[data-logout]` button: disable it, call `signOut`, then `location.replace('login.html')`.
   - `pageshow` with `event.persisted` re-runs the check, so Back after logout redirects.
   - Dependencies (`service`, `navigate`) can be injected for tests.

## Changed files

- **`public/js/auth-forms.js`**: replace the two stubs.
  - **Login:** `signIn`, then `getProfile`, then `navigate(landingPageFor(role))`.
  - **Register:** `signUp`. With a session, go to `my-use-cases.html`. Without one, resolve `{ message: 'Check your email to confirm your account.' }`; the existing info alert shows it.
  - **Not configured:** the default (non-test) path shows an "App is not configured" error alert and disables submit.
  - The existing `deps.submit` injection and `err.userMessage` handling stay as they are, so `tests/auth.test.js` keeps passing.
- **`public/login.html`, `public/register.html`**:
  - Add `<body data-auth="guest">`.
  - Load the supabase-js CDN script, then `config.js`, `supabase-client.js`, `auth-errors.js`, `auth-service.js`, `page-guard.js`, then the existing scripts.
  - Login only: add the **Demo account** box under the form, with placeholder email and password marked "set in Supabase".
- **New `public/my-use-cases.html`** (`data-auth="employee"`) and **`public/review.html`** (`data-auth="manager"`). Both are shells following the canvas artboards `Main.dc.html` and `Review.dc.html`:
  - The existing `.site-header` and `.nav` markup from `index.html`.
  - Nav links: My use cases, Dashboard, plus a hidden Review link that is shown for managers. The current page gets `aria-current`.
  - `.user-name`, `.role-badge`, and a secondary "Log out" button with `data-logout`.
  - An `.intro` block with the design's h1 and lead ("My AI use cases" / "Team AI use cases").
  - A `.card` "Coming soon" placeholder.
  - The existing footer.
- **`public/index.html`**: add `data-auth="optional"` and the same scripts. The nav gets a hidden landing link and Log out, which the guard shows when logged in.
- **`public/css/styles.css`**, appended, using variables only:
  - `.btn-secondary`: transparent, `--color-border` border.
  - `.role-badge`: `--color-border` border, muted text. `.role-badge--manager`: `--color-primary` border and text.
  - `.user-name`
  - `.nav--app`: wraps on phones so all header items fit with no horizontal scroll.
  - `.demo-box`: `--color-surface-2` background, `--color-accent` left border, monospace values.
  - `.page-loading`
  - `.coming-soon`
- **`public/js/config.js`**: placeholder values with a clear comment, still anon key only. `isConfigured()` treats the placeholders as empty.
- **`README.md`**: short setup notes:
  1. Fill in `config.js`.
  2. Turn off "Confirm email".
  3. Create the demo manager: sign up, then set `profiles.role = 'manager'` in the dashboard.
  4. Put the demo credentials in the login page box.
- **`_spec/login-register-authentication.md`**: move the answered Open Questions into "Decisions (2026-12-13)", with the answers above.

## Tests (browser, no npm)

New `tests/auth-session.test.js`, added to `tests/index.html` together with the new scripts. It uses a fake Supabase client: plain objects returning Promises.

- **AuthErrors:** each error code, network failure and an unknown error map to the right message.
- **AuthService.signUp:** sends the normalized email, the unchanged password and `{ full_name }` only.
- **landingPageFor:** `employee` → `my-use-cases.html`, `manager` → `review.html`.
- **Login flow:** each role navigates to the right page. A rejected sign-in shows the message and re-enables the button.
- **Register flow:** with no session, the info message shows.
- **PageGuard:**
  - no session → `login.html`
  - employee on a manager page → `my-use-cases.html`
  - manager on both pages → content shown
  - guest page with a session → redirect
  - header shows the right badge, the Review link only for managers, and the email when the name is empty.
- **Log out:** calls `signOut` and navigates to `login.html`.
- **Not configured:** the "App is not configured" message shows and no request is sent.

## Verification

1. Open `tests/index.html` in a browser. All dashboard, auth and auth-session tests pass.
2. With real values in `config.js` (local static server, e.g. VS Code Live Server):
   - Register a new user, land on `my-use-cases.html`, and check that the `profiles` row has role `employee`.
   - Log out, then press Back: you're sent to login.
   - Log in as the demo manager: you land on `review.html`.
   - Wrong password shows the readable message.
3. While logged out, open `my-use-cases.html` and `review.html` directly: both redirect to login with no flash. As an employee, `review.html` redirects to `my-use-cases.html`.
4. In DevTools at 360, 768 and 1280px: the header wraps cleanly with no horizontal scroll.
5. Search the new CSS and JS for colour values outside `:root` (expect none), and for `service_role` (expect none).
6. `git status`: all changes are on `claude/feature/login-register-authentication` and nothing is committed.

## Notes from implementation (2026-12-13)

- supabase-js is pinned to **2.120.0** (`dist/umd/supabase.js` from jsDelivr) with a sha384 `integrity` hash and `crossorigin="anonymous"`.
- CSS also adds a global `[hidden] { display: none !important; }`, so hidden nav links and buttons stay hidden. `.nav` and `.nav-links` now wrap on every page, not only `.nav--app`, so the logged-in header on `index.html` fits on phones too.
- `AuthService` also has `loadCurrent()` (session + profile), plus `setNotice()` / `takeNotice()` for the one-time "profile couldn't be loaded" message on the login page.
- Result: 48 browser tests pass (19 new in `tests/auth-session.test.js`). Layout checked at 360, 768 and 1280px. Not yet tested against the real Supabase project: config and demo credentials are still placeholders.

## Follow-up changes (2026-12-13)

- **`public/index.html`**: the nav links used root-absolute paths (`/`, `/login.html`, `/my-use-cases.html`). These broke when the page was opened from disk (`file:///`), where `/login.html` points to `C:/login.html`. They are now relative (`index.html`, `login.html`, `my-use-cases.html`), like the other pages. A **Register** link (`nav-link`, `data-auth-when="out"`) was added before "Log in"; the page guard hides it once logged in.
- **`public/js/config.js`**: the user filled in the real values. The pasted URL was the dashboard page (`https://supabase.com/dashboard/project/xwbgqcwddczxwlbdrdbb`); it was corrected to the API URL `https://xwbgqcwddczxwlbdrdbb.supabase.co`. The key is a publishable key (`sb_publishable_...`), so it is safe in the browser; no `service_role` key is used.
- **Supabase check** (read-only, with the publishable key only):
  - `auth/v1/settings`: email sign-up enabled, `disable_signup: false`, `mailer_autoconfirm: false`, which means **email confirmation is still on**.
  - `rest/v1/departments`, `profiles` and `use_cases` each return `42501 permission denied` for a logged-out request. The tables exist and anon access is refused, so the migrations are in place.
- `.env` holds only a Supabase personal access token (no URL or key). It was not used to change anything in the project.

### Still to do in the Supabase dashboard (user)

1. Turn off "Confirm email" (Authentication → Sign In / Providers → Email), so sign-up logs the user in right away.
2. Add the Netlify URL under Authentication → URL Configuration.
3. Register the demo manager on the site, set its `profiles.role` to `manager`, and put its email and password in place of `DEMO_MANAGER_EMAIL` / `DEMO_MANAGER_PASSWORD` in `public/login.html`.
4. Then run Verification step 2 against the real project.
