---
name: change-request
description: "Turn client requests into planned work once the project docs exist. Use whenever the dev passes on what the client asked for or brings meeting notes, e.g. \"Ms. Lim wants photo attachments\", \"here are today's meeting notes\", or \"let's go through the client requests\". Saves a request as a client-request issue for later (fine mid-task), or processes requests now, saved ones included: sorts each against the approved docs, makes any technical decisions with the dev, then updates the PRD, tech design, and build plan and logs the decisions. Anyone can run it, usually the lead. Also runs as /change-request."
argument-hint: "[the client's notes, pasted, or a path to notes already in the repo]"
allowed-tools:
  - "Bash(gh auth status)"
  - "Bash(gh issue list *)"
  - "Bash(gh label list *)"
  - "Bash(git status *)"
  - "Bash(git fetch *)"
  - "Bash(git branch --list *)"
  - "Bash(git branch -r --list *)"
---

# Change request

Requests from the dev: $ARGUMENTS

## When it runs
- Whenever the client asks for something once `/plan-project` is done: after a meeting, an email, or a message to one of the devs. Anyone can run it; usually the lead does.
- If the repo has no `docs/README.md`, there are no project docs yet. Suggest planning the project with the same notes (`plan-project`), and stop.
- Started from plain words, confirm in one line which the dev wants: save the request for later, or process requests now. On a task branch, offer only to save it: tasks don't change scope.
- Processing runs on a `docs/change-request-{YYYY-MM-DD}` branch. Set it up before anything else, as described in `git-conventions.md` (Docs branches). Saving needs no branch.

## Save a request for later
Use this mid-task, or whenever the dev doesn't want to process requests yet. It changes nothing in the repo.
- Draft an issue: a short title naming the request; in the body, the client's words (a short quote), who asked (name or role, no contact details), when and where they asked, and the task it came up in, if any.
- Show the draft. Once the dev confirms, write the body to a temporary file outside the repo (`mktemp`) and run `gh issue create --title "{title}" --body-file {file} --label "client-request"`. If the label doesn't exist yet, create it first: `gh label create "client-request" --description "Client request for the next change request"`.
- Report the issue number and go back to what the dev was doing. The next change request picks it up.

## 1. Gather
- **Requests:** the notes in the arguments, or the file they point to, plus every open issue labeled `client-request` (`gh issue list --label client-request --state open --json number,title,body`). Keep each saved request's issue number with it. If there's nothing at all, ask the dev to paste the notes or give the path.
- **Source:** if the notes aren't in the repo yet, offer to save them as `docs/inputs/{YYYY-MM-DD}-{slug}.md`. Remove phone numbers, emails, and customer data first; keep who asked (name or role).
- **Docs:** read `docs/README.md`, `docs/prd.md`, `docs/build-plan.md`, and any other doc a request touches.
- **Progress:** if `gh` is logged in, list issues (`gh issue list --state all --limit 1000 --json number,title,state,labels`) to see which tasks are done, in progress, or not started. Otherwise use the build plan's Issue column and ask the dev.
- **Split** the notes into separate requests, one per thing the client wants, each with a short quote of the client's words. Skip discussion that asks for nothing.

## 2. Sort
| Category | When | Leads to |
|---|---|---|
| Already covered | An approved story, criterion, or task already does it | No change. Say where: IDs, task, issue, milestone, and whether it's done. |
| New | It isn't in the docs and contradicts nothing approved | New stories, acceptance criteria, business rules, and tasks |
| Changes something approved | It changes an approved story, criterion, rule, or NFR, moves an Out of scope item in, or changes work that's done or in progress | The current text next to the requested change, plus the affected tasks and test cases. Needs the PRD approver's sign-off. |
| Unclear | It's too vague to build, or can be read two ways | A question for the client. No change. |

- A report that something already built doesn't match the docs is a bug, not a change request. Draft a `type: bug` issue for it (`.claude/skills/report-bug/SKILL.md`). For a saved request, relabel its issue instead once the dev agrees: `gh issue edit {number} --remove-label client-request --add-label "type: bug"`. A bug needs no scope decision, so it can be fixed right away.
- Don't invent rules to fill gaps. Missing details become questions for the client; label any assumption "Assumption:".
- Never decide scope. The dev decides what's accepted.

## 3. Review with the dev
Show the requests grouped by category, each with the client's words, the IDs and docs affected, the tasks or issues affected, and a rough size in tasks:

```markdown
### New
2. "Score leads by how active they are" → new feature F6 Lead scoring: US-21 to US-23, about 3 tasks

### Changes something approved
3. "Deals above ₱500,000 need two approvals" → changes BR-04 (now: one manager approves). Affects T-3.2 (#25, in progress) and TC-031.
```

Then, at most 4 at a time (with AskUserQuestion when it's available), ask what to do with each request that isn't already covered:
- **Accept:** plan it now.
- **Later:** record it in the PRD's Later list.
- **Decline:** record it under Out of scope, so it isn't raised again by accident.
- **Ask the client:** record it in Open questions. Unclear requests always land here.

For accepted requests, ask whether the approver named in the PRD has agreed to them, for example in the meeting. Changes to something approved always need that sign-off.

## 4. Update the docs
- **PRD**, following `.claude/skills/prd/SKILL.md`: change only what was decided. IDs are never reused. Changed items keep their ID and get a note, e.g. `(changed by CR 2026-11-12)`; removed items stay listed as `Removed (CR 2026-11-12)`. Bump the version once (minor for additions, major for scope changes) and add one change-log line naming the meeting and the notes file. Set Status to Approved if the dev confirmed the approver agreed; otherwise Draft.
- **Build plan**, following `.claude/skills/build-plan/SKILL.md`, only once the PRD is Approved: add tasks for accepted requests to the milestone the dev picks. A change to finished work is a new task; never reopen or rewrite a done task. Bump the version and add a change-log line. If approval is still pending, stop after the PRD and the technical decisions. Tell the dev that once the approver agrees, they can say so, and Claude adds the tasks (`build-plan`).
- **Technical decisions**, following `.claude/skills/tech-design/SKILL.md`, before adding tasks: if an accepted request needs a new integration, module, background job, storage, or other significant technical choice, settle it with the dev now. Propose one recommended option per decision, the approved library in `.claude/rules/libraries.md` first, and ask at most 4 at a time. Then update `docs/tech-design.md` (one version bump and change-log line) and write an ADR for each significant decision. The tasks you add follow these decisions.
- **Other docs:** leave the data model, API spec, UI flows, and test plan alone. Each task's `sync-docs` updates them when the work is planned.
- **Log:** in `docs/README.md`, add one row per request to the Change requests table (create the section from `.claude/skills/plan-project/docs-index-template.md` if it's missing), and update the doc versions. For a saved request, add its issue number to the Request column, e.g. `Photo attachments (#30)`, so `github-issues` can close it once the decision merges.

## 5. Finish
- If a change affects an issue that's in progress, flag it: the dev on that issue needs to know before their PR merges.
- Commit on the branch, `docs: apply change request from {YYYY-MM-DD}`, and offer to push it.
- Summarize the requests by decision, the doc changes, the new tasks, and the questions to send the client.
- Offer to open the PR into `development`. Tell the dev: once it's merged, say so, and Claude creates the new issues and closes the decided client requests (`github-issues`).
