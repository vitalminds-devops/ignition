// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import type { ColumnDef } from '@/components/data-table';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { setupRadixDom } from '@/test/radix';
import { DataTable } from './data-table';
import { DataTableColumnHeader } from './data-table-column-header';

setupRadixDom();
afterEach(cleanup);

interface Row {
  id: string;
  number: string;
}

// Display columns (id and cell, no accessor) are how our lists opt in to server-side sorting.
const columns: ColumnDef<Row>[] = [
  {
    id: 'number',
    enableSorting: true,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Number" />
    ),
    cell: ({ row }) => row.original.number,
  },
  { id: 'note', header: 'Note', cell: () => 'Note' },
];

it('sorts a display column that opts in, and leaves the others plain', async () => {
  const onSortingChange = vi.fn();
  render(
    <DataTable
      caption="Rows"
      rows={[{ id: 'one', number: 'JO-2026-0001' }]}
      columns={columns}
      rowId={(row) => row.id}
      onSortingChange={onSortingChange}
    />,
  );
  expect(screen.getByRole('columnheader', { name: 'Number' })).toHaveAttribute(
    'aria-sort',
    'none',
  );
  expect(
    screen.getByRole('columnheader', { name: 'Note' }),
  ).not.toHaveAttribute('aria-sort');
  await userEvent.click(screen.getByRole('button', { name: 'Number' }));
  await userEvent.click(
    await screen.findByRole('menuitem', { name: 'Descending' }),
  );
  expect(onSortingChange).toHaveBeenCalledWith([{ id: 'number', desc: true }]);
});
