---
name: plan-project
description: "Plan a new project from scratch. Interviews the dev, then writes the PRD, tech design (including the stack), data model, API spec, UI flows, test plan and build plan in docs/, one approved step at a time, switches on the stack packs, and finishes with the project CLAUDE.md. Use when the dev starts a new project or brings a new client's brief, e.g. \"we have a new project: a to-do app for Bright Path\"; confirm before starting. Also runs as /plan-project."
argument-hint: "[project name or one-line idea, plus client notes or a path to them]"
---

# Plan project

Project idea from the dev: $ARGUMENTS

## Ground rules
- Run the steps below in order. Each step ends with the dev's explicit approval; don't start the next step before it.
- Client input comes first. If the dev gives meeting notes, a client brief, an RFP, or a feature list (pasted, or as a path), read all of it before asking anything. Build the brief and the docs from it, keep the client's wording for what they asked for, and ask only about gaps and contradictions.
- Ask at most 4 questions at a time. Use the AskUserQuestion tool when the answer is a choice (recommended option first), plain questions when it's open-ended.
- Don't ask about anything the core rules in `.claude/rules/` already decide: TypeScript, PostgreSQL with Prisma, REST, Zod, CASL, Tailwind, the testing tools, conventions, and branching. State those as given. The backend and frontend frameworks are chosen in step 3.
- Propose instead of asking open questions when you can: "I'd assume X. OK?"
- Don't invent business rules. Unknowns go in each doc's Open questions; assumptions are labeled "Assumption:".
- Only write inside `docs/`, plus the stack packs in `.claude/rules/` (after step 3) and the root `CLAUDE.md` (step 9). No code, scaffolding, packages, or GitHub changes.
- If the Superpowers plugin is installed, don't start its brainstorming, worktree, or planning flow here. This command is the project-level planning; Superpowers is for task work afterwards.
- The dev can stop at any point. `docs/README.md` tracks progress so `/plan-project` can resume.

## Step 0: Start or resume
- If `docs/README.md` exists, show its document table and ask whether to continue from the first doc that isn't Approved, redo a specific doc, or stop. Never overwrite an Approved doc unless the dev says so.
- Otherwise create `docs/README.md` from [docs-index-template.md](docs-index-template.md).

## Step 1: Project brief
If there's client input that isn't in the repo yet, offer to save it as `docs/inputs/{YYYY-MM-DD}-{slug}.md`, without phone numbers, emails, or other personal data, and list it under Sources in the brief.

Fill in what the client input answers, then collect the rest in at most two rounds:
1. Project name and the problem it solves, in a few sentences.
2. Users and roles; stakeholders and who approves the docs.
3. The must-have capabilities for the first release (3 to 7).
4. Constraints: deadline, integrations (payments, SMS, email, existing systems), personal or financial data involved, expected scale.

Write the answers into the Project brief section of `docs/README.md` and confirm them with the dev.

## Steps 2 to 8: Documents
Run each step by invoking its skill with the Skill tool. If that isn't possible, read `.claude/skills/{skill}/SKILL.md` and follow it.

| Step | Skill | Output |
|---|---|---|
| 2 | `prd` | `docs/prd.md` |
| 3 | `tech-design` | `docs/tech-design.md`, `docs/adr/`, including the stack; then switch on the stack packs (below) |
| 4 | `data-model` | `docs/data-model.md` |
| 5 | `api-spec` | `docs/api/api-spec.md`, `docs/api/openapi.yaml` |
| 6 | `ui-flows` | `docs/ui-flows.md` |
| 7 | `test-plan` | `docs/test-plan.md` |
| 8 | `build-plan` | `docs/build-plan.md` |

### After step 3: switch on the stack packs
Once the tech design and its stack choice are approved, for the backend and then the frontend:
- **The kit has a ready pack** in `.claude/stacks/{framework}/`: copy its rule file into `.claude/rules/` (for example `.claude/rules/nestjs.md`).
- **There's no pack:** draft one by following `.claude/stacks/_template/README.md`, using the library picks recorded in the stack ADR, and save it as `.claude/rules/{framework}.md` with a Draft header. Tell the dev it gets reviewed in the planning PR.
- Show the dev which packs are on and which are drafts, and get approval before step 4. The later steps follow the active packs, for example the frontend pack's components in the UI flows and the scaffold tasks in the build plan.

## Step 9: Project CLAUDE.md
- Draft the root `CLAUDE.md` from [claude-md-template.md](claude-md-template.md), filled in from the approved docs and the active packs, with each pack's commands from its README (or from the drafted pack). Keep it under 120 lines and point to docs by path instead of copying them.
- If a root `CLAUDE.md` already exists, propose a merged version rather than replacing it.
- Show the draft and save it only after the dev approves.

## Step 10: Wrap up
- Summarize what was created, the active and drafted packs, the open questions left in the docs (ready to take back to the client), and the assumptions that still need confirming.
- Offer to commit everything on a `docs/plan-project` branch (from `development` if it exists, otherwise the default branch) with the message `docs: add project planning documents`, and push it.
- Offer to open the PR. Next step for the dev: once it's merged, say so, and Claude creates the milestones and issues from the build plan (`github-issues`), after showing a preview.
- Later, when the client asks for something, the dev just tells Claude what they asked (`change-request`).
