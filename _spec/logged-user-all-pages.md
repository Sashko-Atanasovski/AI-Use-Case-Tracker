# Spec for logged-user-all-pages

branch: claude/feature/logged-user-all-pages

## Summary

When a logged-in user clicks "Dashboard", the public dashboard (`index.html`) does not look logged in. Its header shows only a "My use cases" button and "Log out". There is no role badge, no user name, and no Review link for managers, while every other logged-in page shows them. This feature makes the user's logged-in state visible on every page, with the same header as the other logged-in pages and links that match the user's role (employee or manager).

## Functional Requirements

1. When a logged-in user opens the public dashboard (`index.html`), the header shows the same logged-in header as the other app pages:
   - the role badge ("Employee" or "Manager");
   - the user's full name, or their email when the name is empty;
   - a "Log out" button, which goes to `index.html` after logging out, as today.
2. The dashboard's nav links depend on the role, in the same order as on the other logged-in pages:
   - **Manager:** Review, Team dashboard, My use cases, Dashboard.
   - **Employee:** My use cases, Dashboard.
   - "Dashboard" is marked as the current page (`aria-current="page"`).
3. While logged in, the dashboard does not show "Log in" or "Register".
4. When logged out, the dashboard header stays as it is today: Dashboard, Register and Log in. No role badge, name or Log out.
5. Every page that a logged-in user can open shows them as logged in:
   - `my-use-cases.html` (both roles);
   - `review.html` and `manager-dashboard.html` (managers);
   - `index.html` (both roles).

   On each, the badge, name and nav links match the user's role. An employee never sees Review or Team dashboard links.
6. `login.html` and `register.html` keep sending a logged-in user to their landing page (unchanged), so they never show a logged-out header to a logged-in user.
7. The page's data and layout below the header do not change. The dashboard still shows the same totals logged in or out.
8. The `index.html` entry and the "Shared by every page" header notes in the "Page designs" section of `CLAUDE.md` are updated to describe the logged-in dashboard header.

## Technical Constraints

- The feature is built only with HTML, CSS and JavaScript (vanilla).
- No other programming language, framework or build tool may be used without asking the user for permission first.
- Reuse the existing session check and header filling in `public/js/page-guard.js` (`data-auth`, `data-user-name`, `data-user-role`, `data-manager-only`, `data-auth-when`). No new way of reading the session.
- Showing or hiding links is only for the user's convenience. Access is still enforced by the page guard and by RLS in the database.
- The DOM is filled with `textContent`, never `innerHTML` with user data.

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

- The logged-in dashboard header looks the same as the header on `my-use-cases.html`, `review.html` and `manager-dashboard.html`: same link style, role badge, user name and "Log out" button, with the existing styles in `public/css/styles.css`.
- Responsive behaviour matches the other logged-in headers at 360px, 640px and 1024px. No sideways scroll, and tap targets are at least 44px.

## Possible Edge Cases

- The user has no full name: the header shows their email, as on the other pages.
- A very long name or email: it is shortened with an ellipsis and shown in full on hover (`title`), as on the other pages.
- The session check is slow: the header should not flash "Log in" / "Register" and then switch to the logged-in header (see Open Questions).
- The profile cannot be loaded, or Supabase is unreachable: the public dashboard stays usable as a logged-out page, and the totals still load.
- The user logs out in another tab, then comes back with the browser's Back button: the page is checked again and shows the right state.
- A manager whose role was changed to employee sees the employee links the next time a page loads.

## Acceptance Criteria

- [ ] A logged-in employee on `index.html` sees the Employee badge, their name, My use cases, Dashboard (current) and Log out, and no Review, Team dashboard, Log in or Register.
- [ ] A logged-in manager on `index.html` sees the Manager badge, their name, Review, Team dashboard, My use cases, Dashboard (current) and Log out.
- [ ] A logged-out visitor on `index.html` sees Dashboard, Register and Log in, as today.
- [ ] On every page a logged-in user can open, the header shows them as logged in, with links matching their role.
- [ ] The dashboard totals are unchanged, logged in or out.
- [ ] It works at 360px, 640px and 1024px with no sideways scroll.
- [ ] Only HTML, CSS and vanilla JavaScript are used.
- [ ] The dark green palette variables are used for every colour.
- [ ] `CLAUDE.md` "Page designs" is updated.
- [ ] All tests in `tests/index.html` pass.

## Open Questions

Resolved when implementing (simplest option, easy to change):

- During the session check, Log in and Register stay hidden, so they never flash for a logged-in user. They appear as soon as the check finds no user, or if the check fails or Supabase is not configured.
- Managers get the plain nav links like on the other pages. There is no separate "Review" button.
- The header shows only the role badge and name, as on the other pages. No department.

## Testing Guidelines

Create a test file(s) in the ./tests folder for the new feature and create meaningful tests for the following cases, without going too heavy:

- Page guard on the dashboard (`optional`) with an employee session: badge "Employee", the name, My use cases and Log out shown; Review, Team dashboard, Log in and Register hidden.
- The same with a manager session: badge "Manager", and the Review and Team dashboard links shown.
- No session: Log in and Register shown; badge, name, Log out and manager links hidden.
- A profile with an empty name: the header shows the email.
- The profile fails to load on the dashboard: the page stays in the logged-out state and is not redirected.
