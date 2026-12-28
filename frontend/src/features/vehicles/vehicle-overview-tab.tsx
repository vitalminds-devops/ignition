'use client';

import { useQuery } from '@tanstack/react-query';
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from 'recharts';
import { ErrorState } from '@/components/page-states';
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from '@/components/ui/chart';
import type { ChartConfig } from '@/components/ui/chart';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { fuelKeys, listFuelEntries } from '@/features/fuel/api';
import { ApiError } from '@/lib/api-client';
import {
  formatLiters,
  formatManilaDate,
  formatMoney,
  formatOdometer,
} from '@/lib/formatters';
import { getVehicleSummary, vehicleKeys } from './api';
import type { VehicleSummary } from './api';

// shortcut: the chart reads up to 100 fill-ups in the range; group in the API if ranges get longer.
const CHART_LIMIT = 100;
const chartConfig = {
  liters: { label: 'Liters', color: 'var(--chart-2)' },
} satisfies ChartConfig;
const monthFormat = new Intl.DateTimeFormat('en-PH', {
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
const currentManilaYear = () =>
  Number(
    new Intl.DateTimeFormat('en', {
      year: 'numeric',
      timeZone: 'Asia/Manila',
    }).format(new Date()),
  );

function chartYear(range: string): number {
  const params = new URLSearchParams(range);
  const selectedYear =
    params.get('to')?.slice(0, 4) ?? params.get('from')?.slice(0, 4);
  return selectedYear && /^\d{4}$/.test(selectedYear)
    ? Number(selectedYear)
    : currentManilaYear();
}

/**
 * Liters per month as display numbers. Amounts are summed in milliliters
 * (integers), so three-decimal readings never drift.
 */
export function litersByMonth(
  entries: { purchaseDate: string; liters: string }[],
  year: number,
): { month: string; liters: number }[] {
  const totals = new Map<string, number>(
    Array.from({ length: 12 }, (_, index) => [
      `${year}-${String(index + 1).padStart(2, '0')}`,
      0,
    ]),
  );
  for (const { purchaseDate, liters } of entries) {
    const key = purchaseDate.slice(0, 7);
    if (!totals.has(key)) continue;
    const milliliters = Math.round(Number(liters) * 1000);
    totals.set(key, (totals.get(key) ?? 0) + milliliters);
  }
  return [...totals.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, milliliters]) => ({
      month: monthFormat.format(new Date(key + '-01T00:00:00Z')),
      liters: milliliters / 1000,
    }));
}

function Tile({
  label,
  value,
  note,
}: {
  label: string;
  value: string;
  note?: string;
}) {
  return (
    <Card className="content-start gap-1 px-5 py-4">
      <dt className="text-[13px] text-muted-foreground">{label}</dt>
      <dd className="font-mono text-xl font-semibold">{value}</dd>
      {note && <dd className="text-[13px] text-muted-foreground">{note}</dd>}
    </Card>
  );
}

function SummaryTiles({ summary }: { summary: VehicleSummary }) {
  const { fuel, maintenance } = summary;
  return (
    <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <Tile
        label="Liters"
        value={formatLiters(fuel.liters)}
        note={`${fuel.entries} ${fuel.entries === 1 ? 'fill-up' : 'fill-ups'}`}
      />
      <Tile label="Fuel spend" value={formatMoney(fuel.spend)} />
      <Tile
        label="Distance"
        value={fuel.distance ? formatOdometer(fuel.distance) : '—'}
      />
      <Tile
        label="Km per liter"
        value={fuel.kmPerLiter ?? 'Not enough data'}
        note={fuel.kmPerLiter ? undefined : 'Needs two odometer readings'}
      />
      <Tile
        label="Maintenance cost"
        value={formatMoney(maintenance.totalCost)}
        note={`${maintenance.jobOrders} ${maintenance.jobOrders === 1 ? 'job order' : 'job orders'}`}
      />
    </dl>
  );
}

function FuelByMonth({
  vehicleId,
  range,
}: {
  vehicleId: string;
  range: string;
}) {
  const year = chartYear(range);
  const query = new URLSearchParams(range);
  query.set('vehicleId', vehicleId);
  query.set('from', `${year}-01-01`);
  query.set('to', `${year}-12-31`);
  query.set('pageSize', String(CHART_LIMIT));
  const key = query.toString();
  const entries = useQuery({
    queryKey: fuelKeys.list(key),
    queryFn: ({ signal }) => listFuelEntries(key, signal),
    retry: false,
  });
  if (entries.isPending)
    return <Skeleton aria-label="Loading fuel by month" className="h-56" />;
  if (entries.isError) return null;
  const data = litersByMonth(entries.data.data, year);
  if (!entries.data.data.length) return null;
  return (
    <Card className="p-5">
      <figure className="grid gap-3">
        <figcaption className="text-sm font-semibold">
          Liters by month · {year}
        </figcaption>
        <ChartContainer
          config={chartConfig}
          className="aspect-auto h-56 w-full"
          aria-hidden
        >
          {/* Screen readers get the table below, so the hidden chart must not take keyboard focus. */}
          <LineChart
            accessibilityLayer={false}
            data={data}
            margin={{ top: 8, right: 28, left: 0, bottom: 0 }}
          >
            <CartesianGrid vertical={false} />
            <XAxis
              dataKey="month"
              tickLine={false}
              axisLine={false}
              interval={0}
              tickFormatter={(month: string) => month.slice(0, 3)}
            />
            <YAxis
              width={48}
              tickLine={false}
              axisLine={false}
              tickFormatter={(value: number) => value.toLocaleString('en-PH')}
            />
            <ChartTooltip
              cursor={false}
              content={<ChartTooltipContent indicator="dot" />}
            />
            <Line
              dataKey="liters"
              type="monotone"
              stroke="var(--color-liters)"
              strokeWidth={2}
              dot={{ r: 3, fill: 'var(--color-liters)' }}
              activeDot={{ r: 5 }}
            />
          </LineChart>
        </ChartContainer>
        <table className="sr-only">
          <caption>Liters by month</caption>
          <thead>
            <tr>
              <th scope="col">Month</th>
              <th scope="col">Liters</th>
            </tr>
          </thead>
          <tbody>
            {data.map(({ month, liters }) => (
              <tr key={month}>
                <th scope="row">{month}</th>
                <td>{formatLiters(liters)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </figure>
    </Card>
  );
}

/** AC-06.2: fuel totals and km per liter for the range, plus maintenance (BR-15). */
export function VehicleOverviewTab({
  vehicleId,
  range,
  canReadFuel,
}: {
  vehicleId: string;
  range: string;
  canReadFuel: boolean;
}) {
  const summary = useQuery({
    queryKey: vehicleKeys.summary(vehicleId, range),
    queryFn: ({ signal }) => getVehicleSummary(vehicleId, range, signal),
    retry: false,
  });
  if (summary.isPending)
    return <Skeleton aria-label="Loading summary" className="h-28" />;
  if (summary.isError)
    return (
      <ErrorState
        retry={() => void summary.refetch()}
        requestId={
          summary.error instanceof ApiError
            ? summary.error.requestId
            : undefined
        }
      />
    );
  const { from, to } = summary.data;
  return (
    <div className="grid gap-4">
      <p className="text-[13px] text-muted-foreground">
        {from && to
          ? `${formatManilaDate(from)} to ${formatManilaDate(to)}`
          : 'All dates'}
      </p>
      <SummaryTiles summary={summary.data} />
      {canReadFuel && <FuelByMonth vehicleId={vehicleId} range={range} />}
    </div>
  );
}
