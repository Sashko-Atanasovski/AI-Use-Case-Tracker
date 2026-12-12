# Plan: login-register-forms

## Context

[_spec/login-register-forms.md](_spec/login-register-forms.md) asks for login and register forms. Every password field gets an eye button that shows or hides the password. The dashboard's "Log in" button already links to `/login.html`, but no such page exists yet.

User decisions (2026-12-12):
- **Forms only.** Supabase sign-in/sign-up, the profile trigger and the SQL come in a later feature.
- **Two pages:** `public/login.html` and `public/register.html`.
- **After login**, users go to an employee or manager landing page, depending on role. This comes later with the real auth, so there's no redirect now.
- **Demo manager box** on the login page: later.

User decision (2026-12-13):
- **No department on the register form.** Sign-up sends only `full_name`, so the profile's `department_id` stays null. The database already allows this: the column is nullable, and the sign-up trigger stores null when no department is sent. This change is on `claude/feature/remove-register-department`, cut from `origin/main` after the original branch was merged.

So this feature covers the UI, client-side validation, the eye toggle and tests. The spec requirements that need Supabase (requirements 6, 7, 8, 10 and 11) are deferred. The spec's "Decisions" notes under Open Questions say so.

## Branch base (first step)

The branch `claude/feature/login-register-forms` was cut from an old `origin/main` that has no `public/` folder. GitHub's `main` has moved since (`4da7b6d`), probably because the dashboard branch was merged.
1. `git fetch origin`, then check that `origin/main` has `public/css/styles.css`.
2. If it does, run `git merge --ff-only origin/main`. The branch has no commits of its own, and the untracked spec file stays.
3. If it doesn't, stop and ask the user. Don't copy files over from the dashboard branch.

Nothing gets committed (saved rule: the user runs `/commit`).

## Reuse from the dashboard feature

- `public/css/styles.css`: palette variables, `.btn`, `.btn-primary`, `.site-header`, `.nav`, `.brand`, `.logo`, `.card`, `.page`, `.site-footer`, `.visually-hidden`, `:focus-visible`, and the 640/1024 px breakpoints.
- The header, logo SVG and footer markup from `public/index.html`.
- The classic-script pattern (one namespace object on `window`, no ES modules), so pages and tests work from `file://`.
- The test runner in `tests/`: `test-helpers.js` (`TestKit.test/assert/assertEqual/run`) and `tests/index.html`.

## Files

```
public/login.html               email, password (+ eye), "Log in", link to register
public/register.html            full name, email, password (+ eye), confirm (+ eye), "Create account", link to login
public/js/password-toggle.js    window.PasswordToggle
public/js/auth-validation.js    window.AuthValidation (pure, no DOM)
public/js/auth-forms.js         window.AuthForms (DOM wiring, stubs for later Supabase calls)
public/css/styles.css           + form / auth-card styles (edit)
tests/auth.test.js              new tests
tests/index.html                load the new scripts + tests, generic title (edit)
_plan/login-register-forms.md   copy of this plan
_spec/login-register-forms.md   + Decisions note (edit)
```

## Implementation

### 1. `password-toggle.js`
- Markup: a `<div class="password-field">` that holds the input and `<button type="button" class="password-toggle" aria-controls="{inputId}" aria-pressed="false" aria-label="Show password">`, with two inline SVGs (eye and eye-slash). CSS shows one of the two, based on `aria-pressed`.
- `PasswordToggle.init(root)` wires every `.password-toggle` in `root`. On click it flips only its own input (`aria-controls`) between `password` and `text`, and updates `aria-pressed` and `aria-label` ("Show password" / "Hide password"). `type="button"` means a click never submits the form, and Enter inside the input still submits it. The value and the cursor position are kept.
- `PasswordToggle.toggle(button)` is exposed for tests.

### 2. `auth-validation.js` (pure)
- `normalizeEmail(s)` trims and lowercases. Passwords are never trimmed.
- `isValidEmail(s)` uses a simple `x@y.z` check.
- `validateLogin({email, password})` and `validateRegister({fullName, email, password, confirmPassword})` return `{ fieldName: message }`, which is empty when valid. Rules: every field required, valid email, password ≥ 6 characters, confirm must match, full name not blank after trim.

### 3. `auth-forms.js`
- Both forms use `novalidate`, so all messages come from our code and look the same in every browser.
- On submit: validate, then put each error in `<p class="field-error" id="...-error">` under its field. Set `aria-invalid="true"` plus `aria-describedby`, and move focus to the first invalid field. Errors clear as the user fixes a field.
- If the data is valid, the submit button is disabled and shows "Logging in…" / "Creating account…". It then calls a stub `submitLogin(values)` / `submitRegister(values)`, which resolves after a short delay. An info alert says *"Sign-in isn't connected yet. This will work once the database feature is added."* Then the button is enabled again. A clear `// TODO: Supabase` comment marks the stubs.
- Register sends `{ email, password, fullName }`: no department, no role, no confirm password. The later Supabase call is `signUp({ email, password, options: { data: { full_name } } })`.
- `AuthForms.init(form, kind, deps)` takes a `submit` stub that tests can replace.
- DOM changes use `textContent` / `createElement` only.

### 4. Pages
- The same `<head>` (fonts, `css/styles.css`), header and footer as `index.html`. In the header: a "Dashboard" link, plus a "Register" or "Log in" link to the other page.
- `<main class="page auth-page">` holds a centered `.card.auth-card` with an `<h1>`, a short lead line, the form, and the switch link ("Don't have an account? Register" / "Already have an account? Log in").
- Labels sit above the inputs and every input has `id` + `for`. Autocomplete: `name`, `email`, `current-password` (login), `new-password` (register).
- Scripts: `config.js`, `auth-validation.js`, `password-toggle.js`, `auth-forms.js`.
- `_redirects` stays as it is: Netlify serves existing files such as `/login.html` before the catch-all rewrite.

### 5. CSS (appended, variables only, no new colour literals)
- `.auth-card`: max-width about 420px, centered, full width on phones.
- `.field`, `.label`, `.input` (plus `.select`, which this form no longer uses; it stays for later forms with dropdowns): background `--color-surface-2`, 1px `--color-border` border, `--color-primary` outline on focus, at least 44px tall. Invalid fields get a `--color-error` border, and `.field-error` uses `--color-error`.
- `.password-field`: relative positioning; the input gets right padding for the button. `.password-toggle` is a 44×44 transparent button at the right, `--color-text-muted`, turning `--color-text` on hover/focus.
- `.form-alert` (error, `--color-error`) and `.form-alert--info` (`--color-surface-2` background, `--color-accent` left border).
- `.btn[disabled]` gets a dimmed look.

### 6. Tests (`tests/auth.test.js`, run in `tests/index.html`)
- The toggle switches type `password` → `text` → `password`, updates `aria-pressed` / `aria-label`, and keeps the value.
- Two toggles on one fixture: each changes only its own input.
- Toggling an empty field works, and so does toggling many times in a row.
- Validation: an empty field, a bad email, a 5-character password and a confirm mismatch each give the right message. Valid input gives `{}`.
- `normalizeEmail("  A@B.com ")` → `"a@b.com"`, and the password with its spaces is passed on unchanged.
- Form wiring (fixture form plus stub deps): an invalid submit doesn't call the stub and focuses the first invalid field. A valid submit calls the stub once with normalized values. The button is disabled while the call runs and enabled again afterwards, also when the stub rejects (then the error alert shows).
- Register: a valid submit sends only `{ email, password, fullName }` (normalized), with no department, role or confirm password.

## Verification
1. Open `tests/index.html`: all dashboard and auth tests pass.
2. Open `public/login.html` and `public/register.html` from disk:
   - The eye button shows and hides the password, the icon changes, and Tab + Enter/Space work. Enter in the password field submits the form.
   - Empty or bad input shows errors under the fields. Valid input shows the loading state, then the "not connected yet" info.
   - The links between the two pages, and from the dashboard's "Log in" button, work.
3. DevTools at 360, 768 and 1280 px: card centered, no horizontal scroll, tap targets ≥ 44px.
4. Search the new CSS/JS for colour literals outside `:root` (expect none).
5. `git status`: changes on the feature branch only (`claude/feature/remove-register-department` for the department removal), nothing committed.
