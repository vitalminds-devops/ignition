# #87 Apply the design system and redesign the Users page

- UI flows §3 `/admin/users*`: Add user and Edit user Dialogs, row Actions column (DropdownMenu), user count in the header, skeleton loading, `/admin/users/new` redirects to the list; components add DropdownMenu.
- UI flows §4.2: the user form is used in the Add and Edit Dialogs and on `/admin/users/{id}`.
- Test plan §3.2: added TC-UI-01 (Add user Dialog), TC-UI-02 (row Actions menu), TC-UI-03 (Edit Dialog).
- DESIGN.md: status note says the system is applied to the shared tokens and components.
- UI flows §3 `/admin/users*`: the Username column is separate (mono) so rows stay 40 px.
- DESIGN.md and UI flows §6: corner radius set to the Mixed option (pills for buttons, badges, and filter chips; 10 px fields, tables, menus, and alerts; 12 px cards and dialogs).
