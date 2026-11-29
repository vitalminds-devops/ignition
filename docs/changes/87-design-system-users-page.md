# #87 Apply the design system and redesign the Users page

- UI flows §3 `/admin/users*`: Add user and Edit user Dialogs, row Actions column (DropdownMenu), user count in the header, skeleton loading, `/admin/users/new` redirects to the list; components add DropdownMenu.
- UI flows §4.2: the user form is used in the Add and Edit Dialogs and on `/admin/users/{id}`.
- Test plan §3.2: added TC-UI-01 (Add user Dialog), TC-UI-02 (row Actions menu), TC-UI-03 (Edit Dialog).
- DESIGN.md: status note says the system is applied to the shared tokens and components.
- UI flows §3 `/admin/users*`: the Username column is separate (mono) so rows stay 40 px.
- DESIGN.md and UI flows §6: corner radius set to the Mixed option (pills for buttons, badges, and filter chips; 10 px fields, tables, menus, and alerts; 12 px cards and dialogs).
- DESIGN.md: added Forms (FormField, FormSection, SwitchField) and Dialogs (anatomy, sizes, header, footer, behavior) standards.
- UI flows §4.2: the user form is grouped into Person, Sign-in, and Access sections; §6 adds the forms and dialogs rule.
- DESIGN.md and UI flows §6: status badges become outline pills with the tone color only in the icon (StatusBadge); Approved and Completed show the done tone in lists; tone names are danger, warning, progress, done, neutral.
- UI flows §3 `/admin/users*`: Status shows Active with the done check and Inactive with the neutral minus.
- UI flows §4.2: the temporary password takes a full row, show/hide sits inside the field, and Generate sits in the label row. Generated passwords are readable, e.g. `k7mp-4xra-93tq` (3 groups of 4 from 31 characters without look-alikes, about 59 bits), replacing 36 hex characters. DESIGN.md Forms documents field actions.
- DESIGN.md Dialogs: on open, focus goes to the dialog itself instead of the first field, so nothing is highlighted or selected.
- DESIGN.md Buttons: standalone text actions use outline or secondary, never ghost; clickable elements show the pointer cursor.
- DESIGN.md Forms: buttons inside a field have no container of their own; the field keeps one rounded shape on hover.
- DESIGN.md and UI flows §6: the app logo is the truck tile with "VMS" again (`AppLogoMark`); the plate chip is only for real plates.
- UI flows §3: `/admin/users/{id}` becomes a read-only detail page with Edit in a Dialog and Deactivate in a ⋯ menu. Test plan: added TC-UI-04. DESIGN.md: added the Detail pages pattern (DetailCard, DetailSection, DetailRow).
- shadcn alignment: added the shadcn Field, Avatar, Breadcrumb, Spinner, Sonner, ButtonGroup, and Checkbox components; forms, auth forms, avatars, the user breadcrumb, button progress, and toasts use them. DESIGN.md adds the Data tables pattern and the "use the shadcn component first" rule.
- UI flows §3 `/admin/users*`: toolbar with faceted Role, Status, and Approval filters; sorting by the Name and Username headers (the "Sort by" select and the "Newest first" order are removed). §6 and the components lists name the data-table pieces instead of FilterBar.
