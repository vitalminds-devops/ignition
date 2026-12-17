# T-7.1 Shared tutorial controls Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One shared tutorial system (registry, memory, tip, blur, motion, replay, immediate-action guard) that the M7 coverage tasks register into.

**Architecture:** A `TutorialProvider` inside `AuthenticatedShell` holds the registered tutorials and the single active one. Pages and dialogs register with `useTutorial`, and immediate actions wrap their handler with `useGuardedAction`. `TutorialLayer` renders the shadcn Popover tip anchored to a `data-tour` element, plus four blur panels around it. Seen flags live in `localStorage` per ADR-0013, with an in-memory fallback.

**Tech Stack:** Next.js App Router, React 19, radix-ui Popover and DropdownMenu (existing shadcn wrappers), Tailwind 4 and `tw-animate-css`, Vitest with Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-15-223-shared-tutorial-controls-design.md` (experience: `docs/superpowers/specs/2026-12-15-guided-tour-design.md`)

## Global Constraints

- No new packages. Use `@/components/ui/popover`, `@/components/ui/dropdown-menu`, `@/components/ui/button`, and `lucide-react`.
- IDs: `page:<kebab>` or `action:<noun>.<verb>`. Typed as `` type TutorialId = `page:${string}` | `action:${string}` ``.
- Storage key: `ignition.tutorial.v1.<context>.<userId>.<id>`, value `'1'`. `context` is `'app' | 'browser'`. Store nothing else.
- Motion: tip 240 ms in and 140 ms out, `cubic-bezier(0.16, 1, 0.3, 1)`, 4 px slide plus fade. Blur panels fade only. Target outline: one 600 ms pulse. Under `prefers-reduced-motion: reduce`, no animation, and the blur and outline still show.
- The blur panels absorb pointer events and do nothing on click. Esc closes the tip only, never the dialog underneath.
- A tutorial never calls a workflow handler except through `useGuardedAction`'s **Continue**.
- Copy: the step title starts with a verb. No exclamation marks or emoji (DESIGN.md).
- Files kebab-case under `frontend/src/features/tutorials/`. Named exports. Tests colocated as `*.test.tsx`.

## Review Focus

1. **Target inside a scrolled dialog body or off screen**: the tip and cut-out follow the target after `scrollIntoView` and on scroll or resize. Task 3 tests that a `scroll` event re-measures.
2. **Target unmounts mid-tutorial** (a permission refetch, or a dialog closing under the tip): the tutorial ends or skips without throwing, and focus returns. Task 2 tests that removing the anchor element advances or ends.
3. **Double activation of Continue** (a double click on the immediate-action guard): the handler runs once. Task 4 tests this.
4. **Dialog closes while its action tutorial is active** (the user hits the dialog's own Cancel): the action tutorial unregisters and ends, and the page tutorial does not resume by itself. Task 2 tests this.
5. **Two accounts in one browser, and the installed app versus the browser**: the flags are independent. Task 1 tests this.

---

### Task 1: Tutorial memory

**Files:**
- Create: `frontend/src/features/tutorials/tutorial-memory.ts`
- Test: `frontend/src/features/tutorials/tutorial-memory.test.ts`

**Interfaces:**
- Produces: `type TutorialId`, `type TutorialContext = 'app' | 'browser'`, `getTutorialContext(): TutorialContext`, `hasSeenTutorial(userId: string, id: TutorialId): boolean`, `markTutorialSeen(userId: string, id: TutorialId): void`.

- [ ] **Step 1: Write failing tests**
  - `marks and reads per account and id`: `markTutorialSeen('u1','page:vehicles')`. Then `hasSeenTutorial('u1','page:vehicles')` is true, `('u2','page:vehicles')` is false, and `('u1','action:vehicle.create')` is false.
  - `uses the context in the key`: stub `matchMedia('(display-mode: standalone)')` as matching. After marking, `localStorage.getItem('ignition.tutorial.v1.app.u1.page:vehicles') === '1'`. With the stub off, the `browser` key is unset and `hasSeenTutorial` is false.
  - `falls back to memory when storage throws`: `vi.spyOn(Storage.prototype,'getItem'/'setItem').mockImplementation(() => { throw new Error() })`. Marking does not throw, and `hasSeenTutorial` then returns true for the same visit.
- [ ] **Step 2: Run** `pnpm exec vitest run src/features/tutorials/tutorial-memory.test.ts`. Expect FAIL (module missing).
- [ ] **Step 3: Implement.** Context detection uses the same check as `features/pwa/ios-install-steps.tsx` (`display-mode: standalone` or `navigator.standalone === true`). Keep a module-level `Set<string>` of keys for the fallback. Check the Set first, then storage.
- [ ] **Step 4: Run.** Expect PASS.
- [ ] **Step 5: Commit** `feat(frontend): add tutorial memory per account and app context`

### Task 2: Provider, registry, and precedence

**Files:**
- Create: `frontend/src/features/tutorials/tutorial-provider.tsx`
- Create: `frontend/src/features/tutorials/test-utils.tsx` (a helper that stubs `getClientRects` and `getBoundingClientRect` on `[data-tour]` elements, because jsdom has no layout)
- Test: `frontend/src/features/tutorials/tutorial-provider.test.tsx`

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - `interface TutorialStep { target: string; title: string; body: string }` (`target` matches `data-tour="<target>"`)
  - `interface TutorialDefinition { id: TutorialId; label: string; steps: TutorialStep[]; kind: 'page' | 'form' | 'immediate'; onContinue?: () => void }`. `label` is the menu text: "This page" for pages and the action name otherwise.
  - `TutorialProvider({ userId, children })`
  - `useTutorial(def: Omit<TutorialDefinition,'kind'> & { kind?: 'page' | 'form' }): void`. It registers on mount, unregisters on unmount, and auto-starts when unseen. `kind` defaults to `'page'` for `page:` IDs and `'form'` for `action:` IDs.
  - `useTutorials(): { registered: TutorialDefinition[]; active: ActiveTutorial | null; start(id: TutorialId, opts?: { returnFocus?: HTMLElement | null }): void; next(): void; back(): void; close(): void; register(def): () => void }`
  - `interface ActiveTutorial { def: TutorialDefinition; steps: TutorialStep[]; index: number }`. `steps` is filtered to anchors present at start.
  - `isAnchorAvailable(target: string): HTMLElement | null`. It returns the first `[data-tour="…"]` element that is connected and has client rects.

- [ ] **Step 1: Write failing tests** with small fixture components rendered inside `TutorialProvider userId="u1"`, plus a probe component that prints `active?.def.id` and `active?.index`:
  - `starts an unseen page tutorial on mount and marks it seen`: active is `page:demo`, and `hasSeenTutorial('u1','page:demo')` is true.
  - `does not auto-start a seen tutorial`: pre-mark, then active is null.
  - `start() replays from the first step` after `next()`. The index resets to 0.
  - `action tutorial preempts page`: page active, then a dialog fixture mounts with `useTutorial({id:'action:demo.create'})`. Active becomes the action.
  - `page never preempts action`: action active, then a page registers. Active stays the action.
  - `skips missing anchors`: three steps, the middle anchor not rendered. `active.steps.length === 2`.
  - `no anchors means no start`: active stays null, and the tutorial is not marked seen.
  - `anchor removed mid-tutorial advances`: unmount the current step's element. `next()` skips it, and when no later anchor exists the tutorial closes.
  - `unregistering the active tutorial closes it`: the dialog fixture unmounts. Active is null, and the page tutorial does not restart.
- [ ] **Step 2: Run** `pnpm exec vitest run src/features/tutorials/tutorial-provider.test.tsx`. Expect FAIL.
- [ ] **Step 3: Implement** with `useReducer` (registered map, active). Auto-start runs in the registering effect: unseen, at least one available anchor, and precedence allows it. Mark seen at the moment `active` first gets set by auto-start. Replay also marks seen. `next` and `back` re-check availability of the destination step and skip unavailable ones.
- [ ] **Step 4: Run.** Expect PASS.
- [ ] **Step 5: Commit** `feat(frontend): add tutorial registry with page and action precedence`

### Task 3: Tip, blur, focus, and motion

**Files:**
- Create: `frontend/src/features/tutorials/tutorial-layer.tsx`
- Modify: `frontend/src/app/globals.css` (add `@keyframes tutorial-pulse` and reduced-motion overrides next to the existing overlay timing block, around line 192)
- Test: `frontend/src/features/tutorials/tutorial-layer.test.tsx`

**Interfaces:**
- Consumes: `useTutorials()` and `isAnchorAvailable` from Task 2.
- Produces: `TutorialLayer()`, rendered once by `TutorialProvider`.

- [ ] **Step 1: Write failing tests** (use `setupRadixDom()` from `@/test/radix` and Task 2's layout stub):
  - `renders the step as a dialog`: `getByRole('dialog', { name: 'Choose the ownership' })` shows "Step 1 of 2", with Next and a "Close tutorial" button. Focus is inside the tip.
  - `Back hidden on first step, Done on last`: pressing Done calls close.
  - `Esc closes the tip but not a parent Radix Dialog`: render a `Dialog` (open) containing an input with typed text and the anchor. Press `{Escape}`. The tip is gone, the dialog and its input value `ABC 1234` remain, and the dialog's `onOpenChange` was not called.
  - `clicking blur does nothing`: click `getAllByTestId('tutorial-blur')[0]`. The tip is still open, and a spy `onClick` on the page underneath was not called.
  - `restores focus on close`: the focus target recorded at start (a button) has focus after Close.
  - `re-measures on scroll`: change the stubbed rect, fire `scroll` on `window`. The top blur panel's height updates.
- [ ] **Step 2: Run.** Expect FAIL.
- [ ] **Step 3: Implement.**
  - Wrap `Popover open` with a `PopoverAnchor virtualRef` pointing at the target element. Use the existing `PopoverContent` with `aria-labelledby` on the title and `onInteractOutside={e => e.preventDefault()}`. Close on Esc via `onEscapeKeyDown`, so Radix only closes the top layer. Set `onOpenAutoFocus` to focus the primary button and `onCloseAutoFocus` to focus `returnFocus ?? previouslyFocused`. Use `key={index}` so step changes replay the entrance. Override the content classes with a 4 px `slide-in-from-*-1` and `duration-240` in, and `duration-140` out, without zoom.
  - Blur: four `fixed` divs (`data-testid="tutorial-blur"`, `z-50`, `backdrop-blur-[3px] bg-background/40`, `pointer-events-auto`, `aria-hidden`), computed from `getBoundingClientRect()` inflated by 6 px, updated on `scroll` (capture) and `resize`, and with `requestAnimationFrame` throttling. A fifth outline div is `pointer-events-none ring-2 ring-ring rounded-[10px] [animation:tutorial-pulse_600ms]`.
  - Call `scrollIntoView({ block: 'center' })` on the target on each step.
  - Make sure the PopoverContent z-index sits above the blur (`z-[60]`).
  - CSS: under `@media (prefers-reduced-motion: reduce)`, `[data-tutorial] { animation: none !important; transition: none !important; }`.
- [ ] **Step 4: Run.** Expect PASS.
- [ ] **Step 5: Commit** `feat(frontend): add tutorial tip with blur and motion`

### Task 4: Immediate-action guard

**Files:**
- Create: `frontend/src/features/tutorials/use-guarded-action.ts`
- Modify: `frontend/src/features/tutorials/tutorial-layer.tsx` (the last step of a `kind: 'immediate'` tutorial shows **Cancel** and **Continue** instead of Done)
- Test: `frontend/src/features/tutorials/use-guarded-action.test.tsx`

**Interfaces:**
- Consumes: Task 2 `register`, `start`, `close`, Task 1.
- Produces: `useGuardedAction(def: { id: TutorialId; label: string; steps: TutorialStep[] }, handler: () => void): () => void`. It registers `kind: 'immediate'` with `onContinue: handler`. The returned function runs `handler` when seen, otherwise it calls `start(id)` (which marks seen).

- [ ] **Step 1: Write failing tests** with a "Download PDF" button using the guarded handler:
  - `first use shows tutorial and does not run`: the handler is not called.
  - `Cancel never runs`.
  - `Continue runs once`: double-click Continue, and the handler is called exactly once.
  - `second use runs directly`.
  - `replay via start() runs only on Continue`: Close does not call it, and Continue does.
- [ ] **Step 2: Run.** Expect FAIL.
- [ ] **Step 3: Implement.** Continue closes the tutorial first, then calls `onContinue` once. Guard with a ref reset per activation.
- [ ] **Step 4: Run.** Expect PASS.
- [ ] **Step 5: Commit** `feat(frontend): guard immediate actions behind first-use tutorial`

### Task 5: Take a tour entry points and shell wiring

**Files:**
- Create: `frontend/src/features/tutorials/take-a-tour.tsx`
- Modify: `frontend/src/features/shell/shell.tsx` (wrap the shell content in `TutorialProvider userId={session.user.id}`, and place `<TakeATourButton />` before `ReminderBell` in the office header and before `AccountMenu` in the driver header)
- Test: `frontend/src/features/tutorials/take-a-tour.test.tsx`

**Interfaces:**
- Consumes: `useTutorials()`.
- Produces: `TakeATourButton()` and `TutorialReplayLink({ id }: { id: TutorialId })`. The link is for dialog headers: a ghost `Button` reading "Take a tour".

- [ ] **Step 1: Write failing tests**:
  - `hidden when nothing registered`: no button named "Take a tour".
  - `replays the form when one is registered`: a page and a form are registered. A click starts the form's tutorial.
  - `opens a menu when the page has immediate actions`: items "This page" and "Download PDF". Choosing an item starts that tutorial.
  - `plain button with only a page`: a click starts the page tutorial with no menu.
  - `focus returns to Take a tour after close`.
  - `TutorialReplayLink starts its id`.
  - Existing `shell` and `navigation` tests still pass.
- [ ] **Step 2: Run.** Expect FAIL.
- [ ] **Step 3: Implement.** The button is a `Button variant="ghost" size="icon"` with lucide `CircleHelp` and `aria-label="Take a tour"`, sized `size-11 md:size-8` like `SidebarTrigger`. The menu is the existing `DropdownMenu`. Pass `returnFocus` as the button element.
- [ ] **Step 4: Run** `pnpm exec vitest run src/features/tutorials src/features/shell`. Expect PASS.
- [ ] **Step 5: Commit** `feat(frontend): add take a tour replay in headers and dialogs`

### Task 6: Workflow safety tests (the T-7.1 acceptance criteria)

**Files:**
- Test: `frontend/src/features/tutorials/tutorial-workflows.test.tsx`

**Interfaces:**
- Consumes: everything above, plus the existing `Dialog`, `AlertDialog`, `Input`, and `Button`.

- [ ] **Step 1: Write the tests** (they should pass if Tasks 2 to 5 are right; any failure is a bug to fix in the owning file):
  - **Form**: a Dialog with `useTutorial({ id: 'action:demo.create' })`, a plate input, and a submit spy. Type `ABC 1234`, then press Next, Back, Close, then replay via `TutorialReplayLink` and press Done. The input still reads `ABC 1234`, the dialog is open, and the submit spy count is 0. Clicking the form's own Save calls the spy once.
  - **Confirmation**: an AlertDialog with `useTutorial({ id: 'action:demo.void' })`. Step through and close. The AlertDialog is still open and the confirm spy count is 0. The real Confirm calls it once.
  - **Immediate**: covered in Task 4. Add one end-to-end-style case through `TakeATourButton`'s menu.
  - **Independence**: a page and an action with the same suffix (`page:demo` and `action:demo.create`) keep separate seen flags.
- [ ] **Step 2: Run** `pnpm exec vitest run src/features/tutorials`. Expect PASS.
- [ ] **Step 3: Commit** `test(frontend): cover tutorial input preservation and explicit actions`

### Task 7: Look at it and verify

- [ ] **Step 1:** In a scratch, uncommitted change, register a two-step `page:dashboard` tutorial on `/dashboard`, and a form tutorial on one Dialog. Run `pnpm dev` and capture 1440 and 390 screenshots with `impeccable shot`. Check that the tip is sharp, the blur covers everything else, the outline sits on the target, light and dark themes are correct, and reduced motion (emulated) shows the same states. Revert the scratch change.
- [ ] **Step 2:** Run `impeccable detect --json --changed` and fix findings.
- [ ] **Step 3:** In `frontend/`, run `pnpm exec tsc --noEmit`, `pnpm run lint`, `pnpm exec vitest run`, `pnpm run build`, and `pnpm exec playwright test` for the shell specs (the header changed). All must pass.
- [ ] **Step 4:** Merge `origin/development`, run `sync-docs` check mode, and commit.

## Docs impact

- **UI flows** (`docs/ui-flows.md`): add §6 Design notes, "Guided tutorials". It covers the Take a tour header button and menu, the dialog header link, the tip anatomy, blur, motion and reduced motion, keyboard behavior, and the immediate-action Continue and Cancel.
- **Test plan** (`docs/test-plan.md`): add coverage matrix rows AC-44.1, AC-44.4, AC-44.5, AC-45.1 to AC-45.4. Add an F16 table in §3.1 with TC-44.1, TC-44.4, TC-44.5, TC-45.1, TC-45.2, TC-45.3, and TC-45.4 (FE unit), mapped to Tasks 1 to 6. AC-44.2, AC-44.3, and AC-44.6 are left to the coverage tasks.
- **Tech design and ADR-0013**: no change (the build matches them).
- **PRD, data model, API**: none.
- Change note: `docs/changes/223-shared-tutorial-controls.md`.
