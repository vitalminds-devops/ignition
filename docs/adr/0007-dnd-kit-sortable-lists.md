# 0007. Drag-to-reorder lists: dnd-kit

- **Status:** Accepted
- **Date:** 2026-11-30

## Context
The job order form's material lines (ui-flows §4.10) were reordered with up and down buttons, one step per click. The dev asked for drag-to-reorder (#125). The approved library list has no drag-and-drop pick. Dragging must work with a mouse, touch, and the keyboard, and announce moves to screen readers (NFR accessibility, WCAG 2.1 AA).

## Decision
- Use `@dnd-kit/core` and `@dnd-kit/sortable` (MIT) for sortable lists in the frontend.
- Each row has a drag handle that is its only activator, so fields inside the row keep normal typing and touch scrolling.
- Keyboard: focus the handle, Space to pick up, arrow keys to move, Space to drop, Esc to cancel. Announcements name rows by position ("Line 2"), not by internal ids.
- The list commits the new order once, on drop (`useFieldArray.move`).

## Consequences
- One small, tree-shakable dependency (about 15 KB gzipped for both packages), with no install scripts.
- Other sortable lists (for example the Admin lookup values, which still use up and down buttons) can adopt the same pattern later.
- The DndContext needs a stable `id` (`useId`) so server and client render the same ids.

## Alternatives considered
- **Native HTML5 drag and drop:** no touch support and no keyboard path; would need a separate keyboard implementation.
- **Hand-written pointer-event dragging:** about 100 lines to maintain, plus our own keyboard and screen reader handling.
- **`@hello-pangea/dnd`:** list-focused and accessible, but larger and built around its own drag model; dnd-kit fits React Hook Form's field array more directly.
