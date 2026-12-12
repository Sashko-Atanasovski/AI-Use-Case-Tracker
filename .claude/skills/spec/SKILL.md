---
name: spec
description: Create a feature specification in _spec/ on a new feature branch from a short feature hint
argument-hint: <short feature description>
allowed-tools: Read, Write, Glob, Grep, Bash(git:*)
---

You are creating a specification for a new feature in this project.

Feature hint: $ARGUMENTS

## Rules

- **Never write, commit or push anything to the `main` branch.** All work happens on the new feature branch.
- **Never open, approve or merge a pull/merge request.** The user merges manually.
- If any git step fails or something is unexpected, stop and tell the user. Do not work around it on `main`.

## Steps

1. **Validate input.** If the feature hint above is empty, stop and ask the user for a short feature description (e.g. `/spec add use case filtering by status`). Do not continue without one.

2. **Derive the feature name** from the hint as a **lowercase kebab-case** slug:
   - all lowercase letters, words separated by `-` (e.g. `use-case-status-filter`)
   - only `a-z`, `0-9` and `-`; no spaces, underscores, capitals or punctuation; no leading/trailing or double `-`
   - drop filler words (a, an, the, for, to, of...) and keep it to roughly 2–5 words

   The spec file is `_spec/{feature-name}.md` and the branch is `claude/feature/{feature-name}`.

3. **Check git.**
   - `git rev-parse --is-inside-work-tree` must succeed and `git remote get-url origin` must return the GitHub repo. If not, stop and tell the user the project needs to be a git repo with a GitHub `origin` remote.
   - `git fetch origin`.
   - If the branch `claude/feature/{feature-name}` already exists locally or on `origin`, or `_spec/{feature-name}.md` already exists, stop and ask the user whether to pick a different name.

4. **Create the feature branch from the latest main:**
   `git switch -c claude/feature/{feature-name} origin/main`
   Confirm with `git branch --show-current` that you are on the new branch before writing anything.

5. **Gather context.** Read `_spec/template.md` and briefly look at the existing project (README, CLAUDE.md, source folders, other files in `_spec/`) so the spec fits what already exists. Keep this quick.

6. **Write the spec** to `_spec/{feature-name}.md`, following `_spec/template.md` exactly (same headings, same order), replacing `{feature-name}` everywhere with the slug:
   - **Summary** – 2–4 sentences: what the feature is and why it is needed.
   - **Functional Requirements** – numbered, concrete, testable statements of what the feature must do.
   - **Technical Constraints** – keep the template text: the feature is built only with HTML, CSS and JavaScript; any other language, framework or build tool needs the user's permission first. Add feature-specific constraints if relevant.
   - **Design** – keep the greenish dark mode palette from the template unchanged; add any feature-specific UI notes below it.
   - **Possible Edge Cases** – bullet list of unusual inputs, empty/error states, limits.
   - **Acceptance Criteria** – checklist (`- [ ]`) that defines "done", including that only HTML/CSS/JS is used and the dark green palette is applied.
   - **Open Questions** – anything ambiguous in the hint. Do not invent answers; list them here instead.
   - **Testing Guidelines** – keep the template sentence, then list a few meaningful test cases (happy path, key edge cases, error handling) as bullets. Keep it light.

   Keep the spec concise and focused on *what*, not *how*; do not write implementation code.

7. **Commit and push the feature branch only:**
   - `git add _spec/{feature-name}.md` (only this file)
   - `git commit -m "Add spec for {feature-name}"`
   - `git push -u origin claude/feature/{feature-name}`

8. **Report back.** Do **not** print the specification content. Reply with only these three lines:

   ```text
   Spec file: _spec/{feature-name}.md
   Branch:    claude/feature/{feature-name}
   File name: {feature-name}.md
   ```
