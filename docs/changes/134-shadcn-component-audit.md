# shadcn component audit (#134)

- DESIGN.md Components: Card for bordered containers, Item for row lists, Empty for empty sections. No behavior change.
- UI flows: the vehicle compliance tab's empty period list and an empty job order timeline use the standard EmptyState.
- Forms: DatePicker uses FormField (error with icon and hint line), and the temporary password's Copy is an icon inside the field.
