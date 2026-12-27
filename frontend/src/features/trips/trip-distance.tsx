import type { JSX } from 'react';
import { formatOdometer } from '@/lib/formatters';

const READING = /^\d+(\.\d)?$/;

export function distanceTenths(
  odometerIn: string,
  odometerOut: string,
): number {
  return Math.round(Number(odometerOut) * 10 - Number(odometerIn) * 10);
}

/** BR-29, shown as either reading is typed; the API saves the exact decimal. */
export function TripDistance({
  odometerIn,
  odometerOut,
}: {
  odometerIn: string;
  odometerOut: string;
}): JSX.Element {
  const tenths =
    READING.test(odometerIn) && READING.test(odometerOut)
      ? distanceTenths(odometerIn, odometerOut)
      : -1;
  return (
    <div className="rounded-xl border p-4" aria-live="polite">
      <p className="text-sm text-muted-foreground">Trip distance</p>
      <p className="font-mono text-2xl font-semibold">
        {tenths >= 0 ? formatOdometer(tenths / 10) : '—'}
      </p>
    </div>
  );
}
