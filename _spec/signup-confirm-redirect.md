# Spec for signup-confirm-redirect

branch: claude/feature/signup-confirm-redirect

## Summary

When Supabase has "Confirm email" turned on, a new user gets a confirmation email after registering. Today the link in that email goes to the project's Site URL, not to the app, so the user does not end up on "My use cases" (found during the live acceptance test on 2026-12-14). This feature makes the confirmation link log the user in and open `my-use-cases.html` on the same site, and explains a failed (expired or already used) link on the login page. With "Confirm email" off, sign-up works as before: the user is logged in straight away and no email is sent.

## Functional Requirements

1. Sign-up passes `emailRedirectTo` to Supabase: the absolute URL of `my-use-cases.html` in the same folder as the register page (for the live site, `https://aiusecasetracker.netlify.app/my-use-cases.html`). The query and hash of the current page are not included.
2. When the page is not served over http or https (for example opened from `file://`), no `emailRedirectTo` is sent, because Supabase cannot redirect there.
3. Clicking a valid confirmation link opens `my-use-cases.html`, where supabase-js reads the session from the URL. The user is logged in and sees their page. New accounts are always employees, so the link always ends on My use cases.
4. If the link is invalid, expired or already used, Supabase adds `#error=…&error_code=…` to the URL. The page guard then goes to `login.html`, which shows: "This email link is invalid or has expired. Log in, or register again to get a new link."
5. Everything else about sign-up stays the same: the metadata (`full_name`, `department_id`, never a role), the "Check your email" message when there is no session, and the "account already exists" error.
6. The README setup steps say which Redirect URL to add in Supabase → Authentication → URL Configuration.

## Technical Constraints

- The feature is built only with HTML, CSS and JavaScript (vanilla).
- No other programming language, framework or build tool may be used without asking the user for permission first.
- Uses only `supabase-js` (`auth.signUp` with `options.emailRedirectTo`) and the anon/publishable key.
- Supabase only honours `emailRedirectTo` if it matches an entry under Authentication → URL Configuration → Redirect URLs (for example `https://aiusecasetracker.netlify.app/**`). Otherwise it falls back to the Site URL. This is a dashboard setting, not code.
- No database changes.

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

- No layout changes. The expired-link message uses the existing error alert on the login page.

## Possible Edge Cases

- The register page is opened from a subfolder (for example `http://localhost:8080/public/register.html`): the link goes to `/public/my-use-cases.html`.
- The register page URL has a query or hash: they are dropped from the redirect URL.
- The redirect URL is not in Supabase's Redirect URLs list: Supabase uses the Site URL instead. The README tells the owner to add it.
- The link is opened in another browser or device: supabase-js still reads the session from the URL hash, so it works there too.
- An expired link on a protected page: the user is sent to login with the message, not left on a blank page.
- A normal hash such as `#top`, or a successful link's `#access_token=…`, must not show the error.

## Acceptance Criteria

- Registering on the live site with "Confirm email" on sends a link that, when clicked, opens "My use cases" logged in.
- An expired or reused link ends on the login page with the message from requirement 4.
- With "Confirm email" off, registering still logs the user in straight away.
- All tests in `tests/index.html` pass.

## Open Questions

- The live project still seems to have "Confirm email" on, although the README says to turn it off. The owner checks this in the Supabase dashboard. This feature only makes the email path work properly.

## Testing Guidelines

Create a test file(s) in the ./tests folder for the new feature and create meaningful tests for the following cases, without going too heavy:

- The redirect URL for the live site, the site root, and a subfolder with a query and hash.
- No redirect URL for `file://` pages and invalid URLs.
- `signUp` sends `emailRedirectTo` from an https page and omits it from a `file://` page, keeping the metadata.
- `linkErrorFrom` returns the message for Supabase error hashes and `null` for a successful link, a plain anchor and an empty hash.
- Page guard: an error hash with no session goes to login with the notice; a successful link shows the page with no notice; no hash and no session goes to login with no notice.
