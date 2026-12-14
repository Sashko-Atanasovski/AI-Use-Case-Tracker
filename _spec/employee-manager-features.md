# Spec for employee-manager-features

branch: claude/feature/employee-manager-features

## Summary

The main logged-in features of the app, for both roles. Employees get a "My use cases" page where they log, edit and delete their own AI use cases, attach one image to each, and see the status and manager comment their manager set. Managers get a Review page listing every employee's use cases, where they filter, change the status and write a comment, and a manager Dashboard with totals shown as cards and tables, plus an optional chart view behind a button. This replaces the "Coming soon" placeholders on `my-use-cases.html` and `review.html`.

## Functional Requirements

### Employee: My use cases (`my-use-cases.html`)

1. The page shows only the logged-in user's own use cases, newest first (by `created_at`).
2. Each row shows the title, AI tool, hours saved per week and status. The manager comment is shown on the row when there is one.
3. A **"Log a use case"** button opens the create form. The form is hidden until the button is clicked.
4. The form has these fields:
   - **Title**: required, single line.
   - **Problem it solves**: required, multi-line text.
   - **AI tool used**: dropdown with exactly `ChatGPT`, `Claude`, `Copilot`, `Gemini`, `Other`.
   - **Department**: dropdown loaded from the `departments` table, not hard-coded.
   - **Hours saved per week**: number, 0 or more.
   - **Image**: optional, one image file.
5. The form checks the fields before sending: title and problem are not empty or only spaces, an AI tool and a department are chosen, and hours is a number ≥ 0. Each invalid field shows its own message, and nothing is sent until all are valid.
6. A new use case is saved with status `Idea` and no manager comment. The form never offers a status or comment field.
7. After a successful save, the form closes or resets, and the new use case appears at the top of the list without a full page reload.
8. Each of the employee's own use cases has **Edit** and **Delete** actions.
9. **Edit** opens the same form, filled with the current values, for title, problem, AI tool, department, hours and image. Status and manager comment are shown read-only and cannot be changed.
10. **Delete** asks for confirmation first. After it is confirmed, the use case and its image are removed and the row disappears from the list.
11. An employee can attach **one** image per use case. Attaching a new image replaces the old one, and the image can also be removed.
12. The attached image is shown as a thumbnail on the row or in the use case details, and can be opened at a larger size.

### Image storage

13. Images are stored in a **private** Supabase Storage bucket (not public).
14. Storage policies allow only the use case's author and managers to view an image. The author can upload, replace and delete images only for their own use cases. Other employees and logged-out visitors cannot read or list them.
15. Images are shown through short-lived signed URLs, never through public URLs.
16. Only image files are accepted (e.g. JPEG, PNG, WebP, GIF), up to a size limit (see Open Questions). Anything else is rejected with a clear message before upload.

### Manager: Review (`review.html`)

17. The page lists all use cases from all employees, newest first, each with the author's full name, title, AI tool, department, hours saved per week, status and manager comment.
18. A **status** filter (All, Idea, Testing, In use, Rejected) and a **department** filter (All plus each department from the database) narrow the list. Both filters work together.
19. The manager can change a use case's status to `Idea`, `Testing`, `In use` or `Rejected`.
20. The manager can add or edit a short manager comment and save it.
21. After a status or comment change is saved, the row shows the new value and a short success message. On failure the old value stays and an error message is shown.
22. The manager can view a use case's attached image, if it has one. The manager cannot edit or delete other people's use cases (title, problem, tool, department, hours, image).

### Manager: Dashboard

23. Managers have a Dashboard view that shows:
    - **Total hours saved per week**, counting only use cases with status `In use`.
    - **Number of use cases per status**: all four statuses, always in the order Idea, Testing, In use, Rejected, with 0 for empty ones.
    - **Hours saved per week by department**, highest first.
    - **Most used AI tools**: the number of use cases per tool, highest first.
24. By default everything is shown as **cards and tables**.
25. A **"Show charts"** button switches the breakdowns (status, department, tools) to charts. The same button (labelled "Show tables") switches back. The total-hours card stays a card in both views.
26. The charts show the same numbers as the tables, and each chart has labelled values, so the data can be read without hovering.

### Common

27. All three pages are behind login. A logged-out user is sent to the login page. An employee who opens a manager page is sent to "My use cases", as `page-guard.js` already does.
28. Every list and total shows a loading state while data loads, an empty state when there is no data, and an error message with a retry when loading fails.

## Technical Constraints

- The feature is built only with HTML, CSS and JavaScript (vanilla).
- No other programming language, framework or build tool may be used without asking the user for permission first.
- Data and files go through `supabase-js` with the anon/publishable key only. The `service_role` key is never used.
- Security is enforced in the database and storage policies, not in the UI. The existing RLS policies and the `guard_use_case_write` trigger already stop employees from changing `status` or `manager_comment` and stop managers from editing other fields on others' rows. This feature must not weaken them.
- Storing the image needs a schema change (e.g. an image path column on `use_cases`), a private Storage bucket and Storage policies. All of these go in a new SQL migration under `supabase/migrations/`.
- If charts need a library (e.g. Chart.js from a CDN), ask the user first. Otherwise draw them with plain HTML/CSS or SVG.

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

- Follow the existing artboards "Employee: My use cases (logged in)" and "Manager: Review queue (logged in)" on the "AI Use-Case Tracker: main page designs" canvas, and reuse the header, cards, buttons and fonts in `public/css/styles.css`.
- Status badges use the same colours as the public Dashboard (Idea = `--color-text`, Testing = `--color-warning`, In use = `--color-primary`, Rejected = `--color-error`) and always show the status name as text.
- "Log a use case" and "Show charts" are primary buttons. Delete is a destructive action in `--color-error`.
- Chart colours come from the palette above. Charts need labels and values as text, so colour is never the only way to read them.
- Responsive for phone, tablet and laptop: on phones, tables become stacked cards and filters stack vertically. No horizontal page scroll at 360px, and tap targets are at least 44px.

## Possible Edge Cases

- An employee with no use cases sees an empty state with the "Log a use case" button, not an empty table.
- Title or problem made only of spaces; very long title or problem text; hours that are negative, empty, not a number, decimal (e.g. 2.5), or above the database limit of 168.
- The departments list fails to load or is empty, so the form cannot be submitted.
- The image is too large, not an image, or has a fake extension; the upload succeeds but saving the row fails (or the other way round), leaving an orphan file or a broken link.
- Replacing or removing an image must delete the old file from the bucket.
- A signed image URL expires while the page is open.
- An employee tries to change status or comment through the API: the database rejects it, and the UI shows an error instead of a false success.
- An employee tries to read, edit or delete another user's use case or image by ID: nothing is returned or changed.
- A manager logs their own use cases: they also appear in the Review list (see Open Questions about a "My use cases" link for managers).
- Filters that match no rows show "No use cases match these filters".
- Two managers edit the same use case at the same time: the last save wins.
- An empty manager comment clears the comment. A very long comment is limited (see Open Questions).
- No use cases are `In use`: the total shows `0 h`, and charts show an empty state instead of a blank area.
- The session expires while a form is open: saving fails, and the user is sent to log in.

## Acceptance Criteria

- [ ] An employee sees only their own use cases, newest first, with title, AI tool, hours/week and status.
- [ ] The create form opens only after clicking "Log a use case" and has the five required fields plus the optional image.
- [ ] Required fields and hours ≥ 0 are validated, with a message per field.
- [ ] The department dropdown is filled from the database.
- [ ] New use cases are saved with status `Idea` and no comment.
- [ ] Employees can edit and delete their own use cases, with a confirmation before delete.
- [ ] Employees see the status and manager comment but have no way to change them, and the database rejects such a change if it is attempted.
- [ ] One image per use case can be attached, replaced and removed. It is stored in a private bucket and shown only through signed URLs.
- [ ] Another employee and a logged-out visitor cannot view or list someone else's image. A manager can view it.
- [ ] The Review page shows all use cases with the author's name, and the status and department filters work alone and together.
- [ ] A manager can change the status and add or edit the comment, and the change is saved and shown.
- [ ] The manager Dashboard shows In-use total hours, counts per status, hours by department and the most used AI tools, matching a hand calculation from the seed data.
- [ ] The Dashboard shows cards and tables by default, and the button switches to charts and back.
- [ ] All pages redirect logged-out users to login, and employees cannot open manager pages.
- [ ] Loading, empty and error states are shown as described.
- [ ] Schema, bucket and storage policy changes are in a new SQL migration in `supabase/migrations/`.
- [ ] Layout works on phone, tablet and laptop with no horizontal scroll at 360px.
- [ ] Only HTML, CSS and vanilla JavaScript (plus `supabase-js`) are used, with no build tool.
- [ ] The dark green palette is applied through the CSS variables listed above.

## Open Questions

- Is the manager Dashboard a new manager-only page, or the existing public Dashboard (`index.html`) with the "Show charts" button added? The public page already shows the same four totals.
- Is "Most used AI tools" counted over all statuses (as on the public Dashboard) or only `In use`?
- Should "Hours by department" list departments with 0 `In use` hours?
- Charts: draw them by hand (HTML/CSS/SVG), or may a library such as Chart.js be loaded from a CDN? Which chart type for each breakdown (bar, donut)?
- Should the chosen view (tables or charts) be remembered between visits?
- Image limits: maximum file size (e.g. 2 MB or 5 MB), and which formats are allowed?
- Should an image be attachable on create, or only when editing an existing use case?
- Can an employee edit or delete a use case after the manager has reviewed it (for example once it is `In use` or `Rejected`)? Should editing reset the status?
- Should the Department dropdown default to the employee's own profile department?
- Maximum length of the manager comment ("short" — e.g. 500 characters)?
- Should managers also get a "My use cases" link to log their own use cases?
- Does the manager save status and comment together with one "Save" button, or does a status change save immediately?
- Does the Review list need pagination or a limit once there are many use cases?

## Testing Guidelines

Create a test file(s) in the ./tests folder for the new feature and create meaningful tests for the following cases, without going too heavy:

- Form validation: empty or blank title/problem, missing tool or department, negative or non-numeric hours are rejected; a valid form passes; hours of 0 and 2.5 are accepted.
- The employee list is sorted newest first and shows only rows with the user's own `user_id`.
- Image checks: a non-image file and a file over the size limit are rejected before upload.
- Review filters: status only, department only, both together, and "All" return the expected rows; no matches gives the empty message.
- Dashboard totals from a fixed list: In-use hours only, all four status counts (with zeros), department hours highest first, tool ranking.
- Toggling the view switches between tables and charts and back, and the button label changes.
- Database (SQL test, like `supabase-database-setup.test.sql`): an employee cannot update `status` or `manager_comment`; a manager can; an employee cannot read another user's use case; storage policies let the author and managers read an image, but not another employee or anon.
- A failed save or load shows an error message, not a false success.
