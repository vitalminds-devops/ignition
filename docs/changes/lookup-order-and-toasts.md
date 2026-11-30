# Lookup ordering, toasts, and scrollbars

- Follow-up to #19 (lookups pages, US-37) and #125 (ADR-0007, dnd-kit).
- UI flows: Lookups reorder by dragging a row's handle (mouse, touch, keyboard), replacing the up and down buttons; values whose position changed get sortOrder = position.
- UI flows: Lookups add Sort A–Z at the right end of the tab row: one list at a time, after a confirm, natural case-insensitive name order across active and inactive values, saving only the values that moved.
- UI flows §Style and DESIGN.md: toasts have 16 px corners. DESIGN.md: toasts sit bottom right with an inline close button, neutral icons except a red error icon, and `toast.promise` for inline actions with no other pending state.
- Scrollbars show only while the pointer is over their area (globals.css); no doc change.
