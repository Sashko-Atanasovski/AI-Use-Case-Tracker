# Spec for login-register-forms

branch: claude/feature/login-register-forms

## Summary

Login and register forms let employees create an account and sign in to the AI Use-Case Tracker using Supabase Auth (email + password). Every page behind login depends on this, so it is the entry point of the app. Each password field has an eye toggle button that shows or hides the typed password, so users can check what they entered.

## Functional Requirements

1. A login form with email and password fields and a "Log in" submit button.
2. A register form with full name, email, a department dropdown, password and confirm password, plus a "Create account" submit button.
   - The department dropdown loads its options from the `departments` table in Supabase (Sales, Marketing, Finance, HR, IT), sorted by name. The values are not hard-coded in the page.
   - Choosing a department is required.
   - While loading it shows "Loading departments…" and is disabled. If loading fails it shows "Couldn't load departments"; if the table is empty it shows "No departments available". In both cases submit is blocked with a clear message.
3. Users can switch between the login and register forms with a visible link (e.g. "Don't have an account? Register" / "Already have an account? Log in").
4. Every password input (login password, register password, confirm password) has an eye toggle button inside or next to the field:
   - Clicking it switches the input between hidden (`type="password"`) and visible (`type="text"`).
   - The icon changes between "eye" and "eye with slash" to show the current state.
   - The button has an accessible label that reflects the state ("Show password" / "Hide password") and is reachable and usable with the keyboard.
   - Clicking it does not submit the form and does not clear or move focus away from the typed value.
   - Each toggle controls only its own field.
5. Client-side validation before sending to Supabase:
   - All fields are required.
   - Email must be a valid email format.
   - Password must have at least 6 characters (Supabase default minimum).
   - Confirm password must match password.
   - Errors are shown next to the related field in plain language.
6. On successful registration, a Supabase Auth user is created and a `profiles` row exists with `full_name`, the chosen `department_id` and role `employee`. The form never sends a `role`.
7. On successful login, the user is redirected to the main app page (their use cases).
8. Supabase errors (wrong credentials, email already registered, network failure) are shown in a visible error message above the form, without exposing raw technical details.
9. The submit button is disabled and shows a loading state while a request is in progress, to prevent double submits.
10. A user who is already logged in and opens the login or register page is redirected to the main app page.
11. The login page shows the demo manager's email and password in a clearly marked "Demo account" box (grading requirement).

## Technical Constraints

- The feature is built only with HTML, CSS and JavaScript (vanilla).
- No other programming language, framework or build tool may be used without asking the user for permission first.
- Authentication uses `supabase-js` with the anon/publishable key only. The `service_role` key must never appear in frontend code or the repo.
- The `employee` role must be guaranteed by the database (trigger/RLS), not by the form.
- The eye icons are inline SVG or plain CSS, with no icon library or font dependency.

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

- Forms sit in a centered card (`--color-surface`) on the page background, with labels above inputs.
- Inputs use `--color-surface-2` with a `--color-border` border; focused inputs get a `--color-primary` outline.
- The eye toggle sits inside the right edge of the password input, in `--color-text-muted`, turning `--color-text` on hover/focus.
- Field errors and the form error message use `--color-error`; the primary button uses `--color-primary` / `--color-primary-hover`.
- The "Demo account" box uses `--color-surface-2` with `--color-accent` highlight.
- Layout is responsive and usable on laptop, tablet and phone widths.

## Possible Edge Cases

- Email with leading/trailing spaces or uppercase letters (should be trimmed; case should not break login).
- Password containing spaces or special characters (must be sent unchanged, not trimmed).
- Registering with an email that already exists.
- Supabase project requires email confirmation, so sign-up succeeds but no session is returned.
- Network offline or Supabase unreachable during submit.
- Departments fail to load or the table is empty (the dropdown shows an error or empty state and submit is blocked).
- A department id that no longer exists when the form is sent (the sign-up trigger stores null instead of failing).
- Toggling the eye while the field is empty, or toggling many times quickly.
- Browser password managers / autofill filling the fields.
- Pressing Enter inside a password field should submit the form, not trigger the eye toggle.
- Double clicking the submit button.

## Acceptance Criteria

- [ ] Login form signs in an existing user and redirects to the main app page.
- [ ] Register form creates a user and a `profiles` row with the full name, the chosen department and role `employee`.
- [ ] The department dropdown is filled from the `departments` table (Sales, Marketing, Finance, HR, IT) and is required.
- [ ] Every password field has a working eye toggle that shows/hides the password, updates its icon and accessible label, and works with the keyboard.
- [ ] Validation errors appear per field; Supabase errors appear as a readable message.
- [ ] Submit button is disabled during requests.
- [ ] Logged-in users are redirected away from the login/register pages.
- [ ] The login page shows the demo manager's email and password.
- [ ] Only HTML, CSS and JavaScript (plus `supabase-js`) are used; no framework or build tool.
- [ ] The dark green palette is applied through the CSS variables above.
- [ ] Layout works on laptop, tablet and phone widths.

## Open Questions

- Should login and register be two separate pages (`login.html`, `register.html`) or one page with two tabs/views?
- Is email confirmation enabled in the Supabase project? If yes, what should the user see after registering ("check your email")?
- Should the `profiles` row be created by a database trigger on `auth.users` (using sign-up metadata) or by the frontend after sign-up?
- What should the main app page after login be, and should managers land on a different page (review/dashboard) than employees?
- What are the demo manager's email and password to display on the login page?
- Is a "Forgot password" link needed now, or later?
- How do the Supabase URL and anon key reach the browser without a build tool (e.g. a committed `config.js` with the public anon key)?

### Decisions (2026-12-12)

- This feature builds **the forms only**: UI, client-side validation, eye toggle, loading/error states. Sign-in, sign-up and profile creation come in a later Supabase feature. Until then they are stubs.
- Two separate pages: `public/login.html` and `public/register.html`.
- After login, users will go to an employee or a manager landing page, depending on role. That comes with the Supabase feature, so there's no redirect yet.
- The demo manager box (requirement 11) is added later.
- Deferred to the Supabase feature: requirements 6, 7, 8 (real Supabase errors), 10 and 11.
- The Supabase URL and anon key go in the committed `public/js/config.js` (decided in the dashboard feature).

### Decisions (2026-12-13)

- ~~The register form has **no department field**.~~ Replaced later the same day, see below. (This was done on `claude/feature/remove-register-department`.)

### Decisions (2026-12-13, department dropdown)

- The register form **has a department dropdown again**, and choosing one is required. Its options are Sales, Marketing, Finance, HR and IT.
- The options **load from the `departments` table**, not from a list in the page. The register page is used while logged out, so the migration `supabase/migrations/20261213140000_departments_for_register.sql`:
  - adds the five departments;
  - lets logged-out visitors (`anon`) **read** `departments`. They still cannot change departments and still have no access to `profiles` or `use_cases`.
- Sign-up sends `full_name` and `department_id` in the metadata. The existing sign-up trigger copies a valid department into the profile; an unknown id becomes null.
- This change is on the branch `claude/feature/register-department-dropdown`, cut from `claude/feature/login-register-authentication`.

## Testing Guidelines

Create a test file(s) in the ./tests folder for the new feature and create meaningful tests for the following cases, without going too heavy:

- Eye toggle switches the input type between `password` and `text`, updates the icon and `aria-label`, and does not change the input value.
- Each eye toggle affects only its own password field.
- Validation: empty fields, no department chosen, invalid email, short password and mismatched confirm password each show the correct error and block submit.
- Happy path login and register call Supabase with the trimmed email and unchanged password (Supabase client mocked). Register sends the chosen department and never a role.
- The department dropdown is filled from the departments list. A failed load shows "Couldn't load departments" and an empty list shows "No departments available"; both block submit.
- Supabase error responses (wrong credentials, existing email, network failure) show a readable error message and re-enable the submit button.
