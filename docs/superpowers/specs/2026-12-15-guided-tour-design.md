# Ignition guided tutorials

> Interaction design approved by the dev on 2026-12-15 · F16, US-44, US-45

## Goal

Help users learn where they are working. Give each supported page or action a short tutorial that can be dismissed and replayed in place. The app offers it once per account in each browser or installed app.

## Approaches

| Approach | What the user experiences |
|---|---|
| Current-page and action cues (selected) | Ignition highlights a local control when a user first visits the page or starts the action. The user stays on the current screen. |
| Guided live task across screens | The user follows a sequence of live controls across pages. The tour depends on available records, permissions, and navigation. |
| Self-contained preview | The user can explore the task even when the app is empty. The preview offers less practice finding the real controls. |

## Experience

- Office tutorials cover Dashboard, Vehicles, Expiring, and Reports. Driver tutorials cover Home and Trips. The Home cue points to **Start trip** or **End trip** according to the real trip state.
- A page tutorial begins only on that page. Its state belongs to the page type, so opening another record on an already-seen type does not trigger another tutorial. Replay from **Take a tour** covers the current page.
- Opening **New vehicle** for the first time starts a separate tutorial in the existing dialog. The cues cover ownership, vehicle details, and review before saving. **Tour this form** replays it on a later visit. Moving between tips, skipping, or finishing keeps the dialog open with its values.
- Keep the shadcn styling. Start each instruction with the action the user can take. Leave the target and instruction sharp and blur the surrounding UI while the tutorial is active.
- Give opening, moving forward or back, and closing a short transition. Use a small directional slide and fade for tips and a brief outline pulse for the target. Reduced motion keeps the cues and blur with immediate transitions.
- Use existing permission rules and local anchors. A missing or unavailable control must leave the user able to continue or close the tutorial.

## Planning

The [M7 milestone](../../build-plan.md#m7-post-10-onboarding) contains shared controls, office page tutorials, driver page tutorials, and the first-time New vehicle form tutorial. The three tour tasks can proceed in parallel after the shared controls. [ADR-0013](../../adr/0013-browser-tour-preferences.md) records the browser preference design.
