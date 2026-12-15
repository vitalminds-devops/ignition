# T-7.1 Shared tutorial controls (#223)

> Short design, approved approach on 2026-12-15 · Builds on [the guided tour design](2026-12-15-guided-tour-design.md) · AC-44.1, AC-44.4, AC-44.5, US-45, ADR-0013

## Intent

Ship the one shared tutorial system that the coverage tasks (#224 to #236) plug into. This task registers no real page or action tutorial. It provides the cue, the blur, the motion, the per-account memory, replay, and one registration scheme for pages, forms, confirmations, and immediate actions. Clerks and Drivers learn a screen without training, and a tutorial never saves, downloads, or confirms anything by itself.

## Goals

- One active tutorial at a time. An action tutorial takes precedence over the page tutorial.
- First use starts a tutorial automatically. Later uses offer replay only.
- Entered form values, open dialogs, permissions, and confirmations are unaffected by opening, stepping through, closing, or replaying a tutorial.
- Works with keyboard and touch, in the browser and the installed driver app, with blocked storage, and with reduced motion.

## Non-goals

- Any real page or action tutorial (coverage tasks own those).
- Server-side preferences, analytics, or a tour library.

## Anti-goals

- A tutorial step that runs the action, closes the dialog, or clears input.
- A click on the blurred area reaching the UI underneath.

## Approaches

| Approach | Trade-off | Picked |
|---|---|---|
| A. Existing Radix Popover for the tip, four fixed blur panels around the target, CSS motion from `tw-animate-css` | No new package. Radix layer stacking makes Esc close the tip above an open Dialog without closing the Dialog. | **Yes**: matches the tech design ("existing shadcn/Radix controls") |
| B. Tour library (driver.js, react-joyride) | New package, restyling, and conflicts with Radix focus trapping in dialogs | No |
| C. Custom tip without Radix | Rebuilds positioning, focus, and layering Radix already provides | No |

## Decisions made with the dev

- **Take a tour** is a help icon in the office header (beside the reminder bell) and the driver header. It shows only when the current screen has a tutorial. It replays the open form's tutorial when one is registered, otherwise the page tutorial. When the page also registers immediate actions, it opens a menu: "This page" plus one item per action. Forms also get a **Take a tour** link in the dialog header.
- A click on the blurred area does nothing. The tip closes with its close button, Esc, or Done.
- Reduced motion keeps the blur as a still layer and removes all transitions and the pulse.

## Design

### Registration
- IDs are stable strings with a kind prefix: `page:vehicles`, `page:vehicle-profile`, `action:vehicle.create`. Page and action IDs never collide.
- `useTutorial({ id, steps })` registers a tutorial while the calling component is mounted. Pages call it at the page level. A form or confirmation calls it in its dialog content, so it registers when the dialog opens and unregisters when it closes.
- A step is `{ target, title, body }`. `target` names an anchor written as `data-tour="<name>"` on a real control. Controls the user cannot use are not rendered, so their steps drop out and permissions stay with the host UI.
- `useGuardedAction(id, steps, handler)` wraps an immediate action's handler. On first use it starts the tutorial instead of running the handler. The final tip offers **Continue**, which calls the same handler once, and **Cancel**. The action is also registered for the Take a tour menu. Replay behaves the same way: the action runs only on Continue.

### Precedence and lifecycle
- A provider in `AuthenticatedShell` holds the registry and the single active tutorial.
- When a tutorial registers and its ID is unseen for this scope, it starts. An action tutorial replaces an active page tutorial. A page tutorial never interrupts an active action tutorial.
- The tutorial is marked shown when its first tip appears (ADR-0013).
- At each step, steps whose anchor is missing or hidden are skipped. If none remain, the tutorial does not start, or it ends.

### Memory (ADR-0013)
- Key: `ignition.tutorial.v1.<context>.<userId>.<id>`, value `1`. `context` is `app` when running as the installed app (`display-mode: standalone` or iOS `navigator.standalone`), else `browser`.
- Only that key and flag are stored. If `localStorage` throws, an in-memory set keeps it for the current visit.

### Tip and blur
- The tip is the shadcn Popover anchored to the target, with a step count ("Step 2 of 4"), a title that starts with the action ("Choose the ownership"), a short body, and Back, Next or Done, plus a close button. The target scrolls into view when off screen.
- Four fixed panels cover everything except the target's rectangle (plus 6 px). They use `backdrop-blur` and a light scrim, sit above dialogs, and absorb pointer events. They follow the target on scroll and resize.
- The target gets a 2 px outline that follows its corners. The tip is a modal popover, so the target is not clickable while a tip shows (a non-modal tip outside a Dialog's React tree would count as an outside click and close the form). Close the tip to use the control.

### Keyboard and focus
- Opening moves focus to the tip. Tab stays within the tip. Esc closes the tip only, because Radix closes the top layer. Enter activates the focused button.
- Closing returns focus to the element that had it before the tutorial, or to the Take a tour button when replay started it.

### Motion (DESIGN.md Motion)
- Tip: fade and 4 px slide from the target's side, 240 ms in, 140 ms out, `cubic-bezier(0.16, 1, 0.3, 1)`. Changing steps replays the entrance at the new anchor.
- Blur panels: opacity fade 240 ms in, 140 ms out. Target outline: one 600 ms pulse per step.
- `prefers-reduced-motion: reduce`: no animation. The blur and outline appear immediately.

## Tests

Unit tests (Vitest and Testing Library) with sample fixtures:
- **Form**: typed values survive Next, Back, close, and replay. The dialog stays open, and submit is called only by the form's own button.
- **Confirmation**: the AlertDialog stays open through the tutorial, and confirm runs only from its own button.
- **Immediate action**: first use shows the tutorial and the handler is not called. Cancel never calls it. Continue calls it once. Replay from the menu calls it only on Continue.
- Memory: first visit, revisit, and replay are independent per account, context, and ID. Storage that throws falls back to memory.
- A missing anchor is skipped. All anchors missing means no tutorial. Esc closes the tip but not the dialog. Focus returns.
- Precedence: an action preempts a page, and a page never preempts an action.

## Left to the builder

- Internal file layout under `frontend/src/features/tutorials/`.
- Exact copy for the header button's accessible name and menu labels, within DESIGN.md's voice.
- Whether the four-panel layout uses one fixed container or four elements.
