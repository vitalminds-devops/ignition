# Ignition guided tour

> Draft for review · 2026-12-15 · F16, US-44

## Goal

Help first-time users find their way around Ignition and understand how to begin a task they are likely to do. Cover office users and Drivers. Offer the tour on their first visit and make it available to replay.

## Approaches

| Approach | What the user experiences |
|---|---|
| Live starting point and task preview (selected) | The tour points out where to begin in Ignition, then walks through example steps that work even when there are no records. |
| Guided live task | The user completes a real task with guidance. The experience depends on available records, permissions, and whether the user is ready to save. |
| Self-contained walkthrough | The whole tour runs in a preview. It works with an empty app, but offers less practice finding the real controls. |

## Experience

The first-visit offer lets the user start the tour or continue to their home page. The tour starts with a short orientation to the office navigation or driver tabs. It then points out the real starting control for one task and shows the remaining steps with sample content. Users can move through the steps, exit at any point, or replay the tour from an enduring entry point in each layout.

The previews use sample content and leave fleet records untouched. Steps follow the user's current permissions and available controls. The preview still explains where to begin when a control depends on app state, such as **Start trip** when the Driver already has an open trip.

### Proposed task examples

| Role | Everyday task | Where the tour starts |
|---|---|---|
| Admin | Create a user login | **Users**, then **Add user** |
| Fleet Officer | Check upcoming registration and insurance renewals | **Expiring** |
| Maintenance Officer | Draft a repair job order | **Job orders**, then **New job order** |
| Viewer | Find and preview a fleet report | **Reports** |
| Driver | Start and end a trip checklist | **Start trip** or **End trip** on the driver home |

### Example preview

> **Start and end a trip**
>
> On Home, tap **Start trip**. Confirm the vehicle, capture the odometer, and complete the inspection. When you return, tap **End trip** to record the final reading.

## Decisions for planning

- Proposed first-visit behavior is one offer per account in each browser or installed app. Confirm whether the offer should be remembered across devices before deciding where to store it.
- Decide the exact replay entry points and mobile presentation during UI planning. Use the existing accessible controls and check keyboard and touch navigation.
