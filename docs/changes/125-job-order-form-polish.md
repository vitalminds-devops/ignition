# #125 Polish the job order form

- UI flows: §4.10 material lines reorder by dragging a handle (mouse, touch, keyboard), replacing the up and down buttons; Other cost moves next to the materials cost and total under "Materials and cost".
- Tech design: Project libraries adds `@dnd-kit/core` + `@dnd-kit/sortable`.
- ADR: added ADR-0007 (dnd-kit for sortable lists).
- UI flows: the job order form pages open with a Breadcrumb (Job orders › New job order, or Job orders › {number} › Edit).
