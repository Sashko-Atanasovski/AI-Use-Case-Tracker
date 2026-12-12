---
description: Commit all current changes on the current feature branch and push it to GitHub. Never on main.
argument-hint: "[optional commit message]"
disable-model-invocation: true
allowed-tools: Read, Bash(git:*)
---

The user ran `/commit`. This is their explicit go-ahead to commit and push the current changes. It applies to this one run only.

Commit message hint: $ARGUMENTS

## Rules

- **Never commit or push to `main`.** If the current branch is `main` (or HEAD is detached), stop and tell the user to switch to a `claude/feature/{kebab-name}` branch first.
- **Never force push** (`--force`, `--force-with-lease`), never rewrite history (`rebase`, `reset`, `commit --amend`), and never skip hooks (`--no-verify`).
- **Never open, approve or merge a pull request.**
- **Never commit secrets:** `.env`, `.env.*` (except `.env.example`), `.claude/settings.local.json`, or any file that contains a Supabase `service_role` key, a password or a private token. Skip such files and warn the user about them.
- If any git step fails or something looks unexpected, stop and report it. Do not work around it.

## Steps

1. **Check the repo.**
   - `git rev-parse --is-inside-work-tree` must succeed and `git remote get-url origin` must return the GitHub repo.
   - `git branch --show-current`: stop if it is empty or `main`.

2. **Look at the changes.**
   - Run `git status --short` and `git diff HEAD --stat`.
   - If there are no changes and the branch has no unpushed commits, reply `Nothing to commit.` and stop.
   - Check every changed or untracked file name against the secret rules above. For any file that might hold a key, read it and check before staging it.

3. **Stage the changes.** Stage every changed and untracked file except the skipped secret files, by name (`git add -- <files>`), or with `git add -A` when nothing is skipped. Then check `git diff --cached --stat`.

4. **Commit.**
   - If a message hint was given above, use it as the commit subject.
   - If not, write a short imperative subject (max ~70 chars) that sums up the staged diff, e.g. `Add login page layout`. If the change is larger, add a short body with a few bullet lines.
   - End the message with a blank line and then `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
   - Pass a multi-line message with a heredoc or several `-m` flags.

5. **Push.** Run `git push -u origin <current-branch>`. If the push is rejected (for example, the remote has new commits), stop and tell the user. Do not pull, rebase or force.

6. **Report back** with only:

   ```text
   Branch:  <branch>
   Commit:  <short hash> <subject>
   Files:   <number> changed
   Pushed:  origin/<branch>
   ```

   Add one line for each secret file that was skipped. Do not open a pull request. The user merges into `main` by hand.
