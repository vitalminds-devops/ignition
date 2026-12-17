'use client';

import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import type { JSX } from 'react';
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
} from '@/components/page-states';
import { PlateChip } from '@/components/plate-chip';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useTutorial } from '@/features/tutorials/tutorial-provider';
import { ApiError } from '@/lib/api-client';
import type { ApiPage } from '@/lib/api-client';
import { formatManilaDate } from '@/lib/formatters';
import {
  carWashKeys,
  carWashesQuery,
  driverWashPath,
  listCarWashes,
} from './api';
import type { CarWash } from './api';
import { CarWashPhoto } from './car-wash-photo';

const WASH_TUTORIAL = [
  {
    target: 'wash-create',
    title: 'Record a car wash',
    body: 'Tap New car wash after washing your vehicle, with a photo of it washed.',
  },
  {
    target: 'wash-list',
    title: 'See your car washes',
    body: 'Your recorded washes, newest first, with the photo, date, and location.',
  },
];

export function DriverWashList({
  initial,
  initialQuery,
  canCreate,
}: {
  initial: ApiPage<CarWash>;
  initialQuery: string;
  canCreate: boolean;
}): JSX.Element {
  useTutorial({ id: 'page:wash', label: 'This page', steps: WASH_TUTORIAL });
  const router = useRouter();
  const params = carWashesQuery(useSearchParams());
  const query = params.toString();
  const washes = useQuery({
    queryKey: carWashKeys.list(query),
    queryFn: ({ signal }) => listCarWashes(query, signal),
    initialData: query === initialQuery ? initial : undefined,
    retry: false,
  });
  if (washes.error instanceof ApiError && washes.error.status === 403)
    return <ForbiddenState />;

  const meta = washes.data?.meta;
  function page(next: number): void {
    params.set('page', String(next));
    const search = carWashesQuery(params).toString();
    router.replace(search ? driverWashPath + '?' + search : driverWashPath);
  }

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Car washes</h1>
        {canCreate && (
          <Button asChild className="min-h-11" data-tour="wash-create">
            <Link href={driverWashPath + '/new'}>
              <Plus aria-hidden />
              New car wash
            </Link>
          </Button>
        )}
      </div>
      {washes.isPending ? (
        <Skeleton className="h-28 w-full rounded-xl" />
      ) : washes.isError ? (
        <ErrorState retry={() => void washes.refetch()} />
      ) : washes.data.data.length ? (
        <ul className="space-y-3">
          {washes.data.data.map((wash, index) => (
            // The first card, not the list: a long list leaves no room for the tip.
            <li key={wash.id} data-tour={index === 0 ? 'wash-list' : undefined}>
              <Card>
                <CardContent className="flex items-start gap-3">
                  <CarWashPhoto photo={wash.photo} className="size-16" />
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <PlateChip>{wash.vehicle.plateNumber}</PlateChip>
                      <time
                        dateTime={wash.washDate}
                        className="text-sm text-muted-foreground"
                      >
                        {formatManilaDate(wash.washDate)}
                      </time>
                    </div>
                    <p className="font-medium break-words">{wash.location}</p>
                    {wash.notes && (
                      <p className="text-sm break-words whitespace-pre-wrap text-muted-foreground">
                        {wash.notes}
                      </p>
                    )}
                  </div>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      ) : (
        <div data-tour="wash-list">
          <EmptyState title="No car washes yet" />
        </div>
      )}
      {meta && meta.totalPages > 1 && (
        <nav
          aria-label="Car wash pages"
          className="flex items-center justify-between gap-2"
        >
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={meta.page <= 1}
            onClick={() => page(meta.page - 1)}
          >
            Previous
          </Button>
          <span className="text-sm text-muted-foreground">
            Page {meta.page} of {meta.totalPages}
          </span>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={meta.page >= meta.totalPages}
            onClick={() => page(meta.page + 1)}
          >
            Next
          </Button>
        </nav>
      )}
    </section>
  );
}
