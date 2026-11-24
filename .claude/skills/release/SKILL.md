---
name: release
description: "Move finished work to the client and then to production, one confirmed step at a time, and tag hotfixes. Use when the dev asks to release or ship a version, promote to staging, go to production after UAT, tag a release or a hotfix, or merge main back, e.g. \"release 0.2.0\", \"UAT passed, release to production\", or \"tag the hotfix\". Works out the next step from the repo, confirms it, then runs it: the release docs, the promotion PRs, the tag and GitHub Release, and the merge-back PRs. People merge the PRs and deploy. Also runs as /release {version}."
argument-hint: "[version, e.g. 0.2.0]"
allowed-tools:
  - "Bash(gh auth status)"
  - "Bash(gh pr list *)"
  - "Bash(gh pr view *)"
  - "Bash(gh release list *)"
  - "Bash(gh release view *)"
  - "Bash(git fetch *)"
  - "Bash(git log *)"
  - "Bash(git tag --list *)"
  - "Bash(git merge-base *)"
  - "Bash(git ls-tree *)"
---

# Release

Version from the dev: $ARGUMENTS

Claude prepares each step and opens the PRs. People merge them and deploy. Confirm every step with the dev before running it. Follow `.claude/rules/git-conventions.md` (Releases, Hotfixes), and point to `.claude/rules/docker-deployment.md` for the deploy steps people run.

## The version
If the dev didn't give one, suggest it and ask them to confirm. Start from the latest tag (`git tag --list "v*" --sort=-v:refname`) and bump it by what `development` holds since then (`git log`): minor if anything is a `feat`, patch if everything is a `fix` or `perf`, major for a breaking change. With no tags yet, suggest `0.1.0`.

## Find the next step
Run `git fetch --prune origin`, then check these in order and propose the first step that isn't done:

| Step | Done when | What Claude does |
|---|---|---|
| 1. Release docs | `origin/development` has no notes in `docs/changes/` (`git ls-tree --name-only origin/development docs/changes/` lists none) | Runs `sync-docs` in release mode on `docs/release-{version}` (`.claude/skills/sync-docs/SKILL.md`), commits, and offers to push and open the PR into `development` |
| 2. Promote to staging | `origin/staging` contains `origin/development` (`git merge-base --is-ancestor origin/development origin/staging`) | Opens the PR: `gh pr create --base staging --head development --title "chore(release): promote {version} to staging"`. Reminds the dev to merge it with a merge commit, then deploy staging for UAT |
| 3. Promote to production | `origin/main` contains `origin/staging` | Asks whether the client signed off. If so, opens the PR: `gh pr create --base main --head staging --title "chore(release): release {version}"`. Reminds the dev to merge it with a merge commit |
| 4. Tag and release notes | Tag `v{version}` exists | Checks that `origin/main` contains `origin/staging`, then runs `gh release create v{version} --target main --generate-notes` |
| 5. Deploy | People only | Points to `docs/runbooks/deploy.md`: back up the database, check out the tag, run the migrations, start the stack, check the health endpoints |

- If the step's PR is already open (`gh pr list --base {base} --head {head}`), show it instead of opening another.
- Bugs found during UAT go through the normal fix flow into `development`, and then step 2 runs again. Mention that a promotion takes everything merged into `development` since the last one.

## Hotfixes
After a hotfix PR merges into `main`:
1. Suggest the patch version (the latest tag with a patch bump). Once the dev confirms, run `gh release create v{version} --target main --generate-notes`.
2. Remind the dev to deploy production with the runbook.
3. Open the merge-back PRs: `gh pr create --base staging --head main` and `gh pr create --base development --head main`, both titled `chore(release): merge v{version} back`. People merge them with merge commits.

Hotfixes skip the release docs. Any change note a hotfix leaves waits for the next release.

## Never
Merge PRs, push to `development`, `staging`, or `main`, or deploy. The tag and GitHub Release are the only change Claude makes on `main`, and only after the dev confirms.
