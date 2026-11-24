---
name: report-bug
description: "Turn a bug report into a GitHub issue and start the fix. Use whenever the dev passes on that something is broken or wrong, whether the client or the team found it, e.g. \"the client says login is broken\", \"Ms. Lim says completed tasks don't disappear\", or \"there's a bug: tasks due today show as overdue\". Checks the report against the docs (a request for something new goes to change-request instead), looks for duplicates, drafts the issue without personal data, creates it once the dev confirms, then offers to start it as a fix or a hotfix. Also runs as /report-bug."
argument-hint: "[what's broken, in the reporter's words]"
allowed-tools:
  - "Bash(gh auth status)"
  - "Bash(gh issue list *)"
  - "Bash(gh issue view *)"
  - "Bash(gh label list *)"
---

# Report a bug

Report from the dev: $ARGUMENTS

## 1. Understand the report
- Take the report from the arguments or the conversation. If it's too vague to reproduce, ask at most 3 short questions: where it happens (production, staging, or development), what the person did, and what they saw.
- Never copy phone numbers, emails, or other personal data into the issue. Name the reporter by role, e.g. "the client's operations manager".

## 2. Check it's a bug
Compare the report with the docs: the acceptance criteria and business rules in `docs/prd.md`, `docs/api/openapi.yaml`, and `docs/ui-flows.md`.
- **The docs say it should work differently:** it's a bug. Note the IDs it breaks, e.g. AC-03.2.
- **It asks for something the docs don't cover, or a change to what they say:** it isn't a bug. Say so. If the client asked, offer to save it as a client request (`.claude/skills/change-request/SKILL.md`, "Save a request for later"). If the team found it, offer to draft a planning issue.
- **The docs don't say either way:** say so, and ask the dev whether to treat it as a bug.

## 3. Look for duplicates
`gh issue list --state open --label "type: bug" --search "{key words}" --json number,title`. If one matches, show it and ask whether to add the new details there instead of creating another issue.

## 4. Draft and confirm
Show the draft and ask whether to create it:

```markdown
Title: {what's wrong, in plain words}
Label: type: bug

## What happens
{what the person did and what they saw}

## Expected
{what should happen, with the doc IDs}

## Where
{production, staging, or development, with the version if known}

## Reported by
{role, date}
```

## 5. Create it and start
- Once the dev confirms, write the body to a temporary file outside the repo (`mktemp`) and run `gh issue create --title "{title}" --body-file {file} --label "type: bug"`. If the label doesn't exist yet, create it first: `gh label create "type: bug"`.
- Report the issue number, then ask in one question how to continue:
  - **Hotfix:** production is broken and can't wait. Start it as "hotfix #{number}".
  - **Normal fix:** it ships with the next release. Start it as "fix #{number}".
  - **Leave it:** someone else will pick it up.
- The dev decides. To start it, follow `.claude/skills/start-task/SKILL.md`.
