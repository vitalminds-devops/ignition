'use client';

import type { SortingState } from '@tanstack/react-table';
import type { ColumnDef } from '@/components/data-table';
import Link from 'next/link';
import { useMemo } from 'react';
import type { JSX } from 'react';
import { DataTable } from '@/components/data-table';
import { DataTableColumnHeader } from '@/components/data-table-column-header';
import { PlateChip } from '@/components/plate-chip';
import { vehicleUrl } from '@/features/vehicles/api';
import { formatManilaDate } from '@/lib/formatters';
import { carWashUrl } from './api';
import type { CarWash } from './api';
import { CarWashPhoto } from './car-wash-photo';

const LINK =
  'rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2';

function washColumns(
  withVehicle: boolean,
  canSort: boolean,
): ColumnDef<CarWash>[] {
  return [
    {
      accessorKey: 'washDate',
      enableSorting: canSort,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Wash date" />
      ),
      cell: ({ row: { original } }) => (
        <Link href={carWashUrl(original.id)} className={LINK}>
          <time dateTime={original.washDate}>
            {formatManilaDate(original.washDate)}
          </time>
        </Link>
      ),
    },
    ...(withVehicle
      ? [
          {
            id: 'vehicle',
            header: 'Vehicle',
            cell: ({ row: { original } }) => (
              <Link href={vehicleUrl(original.vehicle.id)} className={LINK}>
                <PlateChip>{original.vehicle.plateNumber}</PlateChip>
              </Link>
            ),
          } satisfies ColumnDef<CarWash>,
        ]
      : []),
    {
      id: 'driver',
      header: 'Driver',
      cell: ({ row: { original } }) => original.driver.name,
    },
    { accessorKey: 'location', header: 'Location' },
    {
      id: 'photo',
      header: 'Photo',
      cell: ({ row: { original } }) => (
        <CarWashPhoto
          photo={original.photo}
          className="my-1 size-10"
          hasTutorial
        />
      ),
    },
  ];
}

export function CarWashTable({
  rows,
  loading,
  withVehicle = true,
  sorting,
  onSortingChange,
}: {
  rows: CarWash[];
  loading: boolean;
  withVehicle?: boolean;
  sorting?: SortingState;
  onSortingChange?: (next: SortingState) => void;
}): JSX.Element {
  const canSort = !!onSortingChange;
  const columns = useMemo(
    () => washColumns(withVehicle, canSort),
    [withVehicle, canSort],
  );
  return (
    <DataTable
      caption="Car washes"
      columns={columns}
      rows={rows}
      rowId={(wash) => wash.id}
      isLoading={loading}
      sorting={sorting}
      onSortingChange={onSortingChange}
    />
  );
}
