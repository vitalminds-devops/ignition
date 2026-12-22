'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ArrowUpRight, CalendarDays } from 'lucide-react';
import Link from 'next/link';
import { Fragment, useState } from 'react';
import type { ReactNode } from 'react';
import { Cell, Pie, PieChart } from 'recharts';
import { DatePicker } from '@/components/forms/date-picker';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from '@/components/ui/chart';
import { Skeleton } from '@/components/ui/skeleton';
import { Progress } from '@/components/ui/progress';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/components/ui/empty';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemSeparator,
  ItemTitle,
} from '@/components/ui/item';
import { PlateChip } from '@/components/plate-chip';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { StatusBadge } from '@/components/status-badge';
import { vehicleStatusLabels, vehicleStatuses } from '@/features/vehicles/api';
import { ApprovalNotice } from './approval-notice';
import { useTutorial } from '@/features/tutorials/tutorial-provider';
import { getBrowserApi } from '@/lib/api-client';
import {
  formatLiters,
  formatManilaDate,
  formatManilaDateTime,
  formatMoney,
} from '@/lib/formatters';
import type { DashboardData, DashboardSections } from './api';

const complianceLabels = {
  COMPLIANT: 'Compliant',
  EXPIRING_SOON: 'Expiring soon',
  EXPIRED: 'Expired',
  MISSING: 'Missing',
} as const;
const renewalLabels = {
  REGISTRATION: 'Registration',
  INSURANCE: 'Insurance',
  TOP_LOAD: 'Top load',
  DRIVER_LICENSE: 'Driver license',
};
const labels: Record<keyof DashboardSections, string> = {
  fleet: 'Fleet status',
  compliance: 'Compliance',
  jobOrders: 'Job orders',
  checklists: 'Checklists',
  fuel: 'Fuel usage',
  lowStockParts: 'Low-stock parts',
  recentActivity: 'Recent activity',
};

type Range = { from?: string; to?: string };

const DASHBOARD_TUTORIAL = [
  {
    target: 'navigation',
    title: 'Move between pages',
    body: 'Use the navigation to open vehicles, compliance, drivers, and the other pages your role allows.',
  },
  {
    target: 'plate-search',
    title: 'Find a vehicle by plate',
    body: 'Search a plate, brand, or model from any page. Ctrl+K opens it too.',
  },
  {
    target: 'dashboard-fleet',
    title: 'Check the fleet status',
    body: 'Open a status to see the vehicles in it, such as those under maintenance.',
  },
  {
    target: 'dashboard-compliance-status',
    title: 'Check compliance',
    body: 'Open a status to see its vehicles. The expiry board below lists upcoming renewals.',
  },
  {
    target: 'dashboard-jobOrders',
    title: 'Follow job orders',
    body: 'See job orders by status, including those waiting for your approval.',
  },
  {
    target: 'dashboard-fuel-header',
    title: 'Review fuel use',
    body: 'Set From and To dates, then apply them to see liters, spend, and the top vehicles for that period.',
  },
];

/** Registers once the sections have loaded, so steps inside them aren't skipped at start. */
function DashboardTutorial() {
  useTutorial({
    id: 'page:dashboard',
    label: 'This page',
    steps: DASHBOARD_TUTORIAL,
  });
  return null;
}

export function Dashboard({
  canApprove,
  sections,
}: {
  canApprove: boolean;
  sections: Record<keyof DashboardSections, boolean>;
}) {
  const [range, setRange] = useState<Range>({});
  const [draft, setDraft] = useState<Range | null>(null);
  const query = useQuery({
    queryKey: ['dashboard', range],
    queryFn: ({ signal }) => {
      const params = new URLSearchParams();
      if (range.from) params.set('from', range.from);
      if (range.to) params.set('to', range.to);
      return getBrowserApi().request<DashboardData>('/dashboard?' + params, {
        signal,
      });
    },
    placeholderData: keepPreviousData,
    retry: false,
  });
  const data = query.data;
  const selected = draft ?? { from: data?.from, to: data?.to };
  const approval = data?.jobOrders?.awaitingMyApproval;
  const complianceTotal = data?.compliance
    ? Object.values(data.compliance.counts).reduce(
        (sum, count) => sum + count,
        0,
      )
    : 0;

  function widget(
    key: keyof DashboardSections,
    content: ReactNode,
    controls?: ReactNode,
  ) {
    if (!sections[key]) return null;
    const fuelLoading = key === 'fuel' && query.isPlaceholderData;
    const pending = query.isPending || fuelLoading;
    const failed = query.isError || data?.sectionErrors?.includes(key);
    if (!pending && !failed && data?.[key] === null) return null;
    return (
      <Card className="min-w-0" data-tour={`dashboard-${key}`}>
        <CardHeader data-tour={`dashboard-${key}-header`}>
          <CardTitle role="heading" aria-level={2}>
            {labels[key]}
          </CardTitle>
          {controls}
        </CardHeader>
        <CardContent aria-busy={pending}>
          {pending ? (
            <Skeleton aria-label={`Loading ${labels[key]}`} className="h-24" />
          ) : failed ? (
            <div className="space-y-2">
              <p role="alert" className="text-sm text-danger">
                Could not load {labels[key].toLowerCase()}.
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void query.refetch()}
              >
                Try again
              </Button>
            </div>
          ) : (
            content
          )}
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
      {!query.isPending && <DashboardTutorial />}
      {canApprove && approval !== undefined && (
        <ApprovalNotice count={approval} />
      )}
      {widget('fleet', data?.fleet && <Fleet data={data.fleet} />)}
      {widget(
        'compliance',
        data?.compliance && (
          <div className="space-y-6">
            <div
              className="grid grid-cols-2 gap-3 xl:grid-cols-4"
              data-tour="dashboard-compliance-status"
            >
              {Object.entries(data.compliance.counts).map(([key, count]) => {
                const status = key as keyof typeof complianceStyles;
                const style = complianceStyles[status];
                const percent = complianceTotal
                  ? Math.round((count / complianceTotal) * 100)
                  : 0;
                return (
                  <Link
                    key={key}
                    href={`/vehicles?compliance=${key}`}
                    className="group rounded-xl border p-3 transition-colors hover:bg-muted/60 sm:p-4"
                  >
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <span className={`size-2 rounded-full ${style.dot}`} />
                      {complianceLabels[status]}
                      <ArrowUpRight
                        aria-hidden
                        className="ml-auto size-3.5 opacity-0 transition-opacity group-hover:opacity-100"
                      />
                    </div>
                    <div className="mt-3 flex items-baseline gap-2">
                      <span className="text-2xl font-semibold tabular-nums">
                        {count}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {percent}%
                      </span>
                    </div>
                    <Progress
                      value={percent}
                      aria-label={`${complianceLabels[status]}: ${percent}%`}
                      className={`mt-3 h-1.5 bg-muted ${style.bar}`}
                    />
                  </Link>
                );
              })}
            </div>

            <section
              aria-labelledby="upcoming-expiries-title"
              className="space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 id="upcoming-expiries-title" className="font-medium">
                    Upcoming renewals and expiries
                  </h3>
                  <p className="text-sm text-muted-foreground">
                    The next items that need attention
                  </p>
                </div>
                <Button asChild variant="outline" size="sm">
                  <Link href="/expiring">
                    Open expiry board <ArrowUpRight aria-hidden />
                  </Link>
                </Button>
              </div>
              {data.compliance.upcoming.length ? (
                <ItemGroup
                  aria-label="Upcoming renewals and expiries"
                  className="rounded-xl border bg-card px-3"
                >
                  {data.compliance.upcoming.map((item, index) => {
                    const href = item.vehicle
                      ? `/vehicles/${item.vehicle.id}?tab=compliance`
                      : item.driver
                        ? `/drivers/${item.driver.id}`
                        : undefined;
                    return (
                      <Fragment key={`${item.kind}-${item.recordId}`}>
                        {index > 0 && <ItemSeparator />}
                        <Item role="listitem" size="sm" className="px-1">
                          <ItemMedia>
                            <CalendarDays
                              aria-hidden
                              className="size-4 text-muted-foreground"
                            />
                          </ItemMedia>
                          <ItemContent>
                            <ItemTitle>
                              {item.vehicle ? (
                                <Link
                                  href={`/vehicles/${item.vehicle.id}?tab=compliance`}
                                  aria-label={`View vehicle ${item.vehicle.plateNumber}`}
                                >
                                  <PlateChip>
                                    {item.vehicle.plateNumber}
                                  </PlateChip>
                                </Link>
                              ) : item.driver && href ? (
                                <Link href={href} className="hover:underline">
                                  {item.driver.name}
                                </Link>
                              ) : (
                                (item.driver?.name ?? 'Record')
                              )}
                            </ItemTitle>
                            <ItemDescription>
                              {renewalLabels[item.kind]}
                            </ItemDescription>
                          </ItemContent>
                          <ItemActions className="ml-auto flex-col items-end gap-0.5 sm:flex-row sm:gap-2">
                            <span className="text-sm text-muted-foreground">
                              Due{' '}
                              <time dateTime={item.dueDate}>
                                {formatManilaDate(item.dueDate)}
                              </time>
                            </span>
                          </ItemActions>
                        </Item>
                      </Fragment>
                    );
                  })}
                </ItemGroup>
              ) : (
                <Empty className="min-h-36 rounded-xl border bg-card p-6">
                  <EmptyHeader>
                    <EmptyTitle>No upcoming expiries</EmptyTitle>
                    <EmptyDescription>
                      Renewals and license expiries will appear here when they
                      are due.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              )}
            </section>
          </div>
        ),
      )}
      <div className="grid gap-5 xl:grid-cols-2 empty:hidden">
        {widget(
          'jobOrders',
          data?.jobOrders && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                {data.jobOrders.awaitingApproval +
                  data.jobOrders.inProgress +
                  data.jobOrders.onHold}{' '}
                job orders across approval, active, and paused work
              </p>
              <ItemGroup
                aria-label="Job orders by status"
                className="rounded-xl border bg-card px-3"
              >
                <Item role="listitem" size="sm" className="px-1">
                  <ItemContent>
                    <ItemTitle>
                      <Link
                        href="/job-orders?status=FOR_APPROVAL"
                        className="hover:underline"
                      >
                        Open approval queue
                      </Link>
                    </ItemTitle>
                    <ItemDescription>
                      Review work waiting for a decision
                    </ItemDescription>
                  </ItemContent>
                  <ItemActions className="ml-auto grid grid-cols-[3rem_9rem] gap-2">
                    <span className="w-12 text-right text-lg font-semibold tabular-nums">
                      {data.jobOrders.awaitingApproval}
                    </span>
                    <span className="flex w-36 justify-end">
                      <StatusBadge tone="progress" icon="waiting">
                        For approval
                      </StatusBadge>
                    </span>
                  </ItemActions>
                </Item>
                <ItemSeparator />
                <Item role="listitem" size="sm" className="px-1">
                  <ItemContent>
                    <ItemTitle>
                      <Link
                        href="/job-orders?status=IN_PROGRESS"
                        className="hover:underline"
                      >
                        View work underway
                      </Link>
                    </ItemTitle>
                    <ItemDescription>
                      Job orders currently being worked on
                    </ItemDescription>
                  </ItemContent>
                  <ItemActions className="ml-auto grid grid-cols-[3rem_9rem] gap-2">
                    <span className="w-12 text-right text-lg font-semibold tabular-nums">
                      {data.jobOrders.inProgress}
                    </span>
                    <span className="flex w-36 justify-end">
                      <StatusBadge tone="progress">In progress</StatusBadge>
                    </span>
                  </ItemActions>
                </Item>
                <ItemSeparator />
                <Item role="listitem" size="sm" className="px-1">
                  <ItemContent>
                    <ItemTitle>
                      <Link
                        href="/job-orders?status=ON_HOLD"
                        className="hover:underline"
                      >
                        Review paused work
                      </Link>
                    </ItemTitle>
                    <ItemDescription>
                      Job orders waiting for follow-up
                    </ItemDescription>
                  </ItemContent>
                  <ItemActions className="ml-auto grid grid-cols-[3rem_9rem] gap-2">
                    <span className="w-12 text-right text-lg font-semibold tabular-nums">
                      {data.jobOrders.onHold}
                    </span>
                    <span className="flex w-36 justify-end">
                      <StatusBadge tone="warning" icon="pause">
                        On hold
                      </StatusBadge>
                    </span>
                  </ItemActions>
                </Item>
              </ItemGroup>
            </div>
          ),
        )}
        {widget(
          'checklists',
          data?.checklists && (
            <ItemGroup
              aria-label="Checklists needing attention"
              className="rounded-xl border bg-card px-3"
            >
              <Item role="listitem" size="sm" className="px-1">
                <ItemContent>
                  <ItemTitle>
                    <Link
                      href="/checklists?hasIssues=true"
                      className="hover:underline"
                    >
                      Review flagged inspections
                    </Link>
                  </ItemTitle>
                  <ItemDescription>
                    Checklists reporting one or more issues
                  </ItemDescription>
                </ItemContent>
                <ItemActions className="ml-auto grid grid-cols-[3rem_6rem] gap-2">
                  <span className="w-12 text-right text-lg font-semibold tabular-nums">
                    {data.checklists.flagged}
                  </span>
                  <span className="flex w-24 justify-end">
                    <StatusBadge tone="danger">Issues</StatusBadge>
                  </span>
                </ItemActions>
              </Item>
              <ItemSeparator />
              <Item role="listitem" size="sm" className="px-1">
                <ItemContent>
                  <ItemTitle>
                    <Link
                      href="/checklists?overdue=true"
                      className="hover:underline"
                    >
                      Review overdue checklists
                    </Link>
                  </ItemTitle>
                  <ItemDescription>Open for more than 24 hours</ItemDescription>
                </ItemContent>
                <ItemActions className="ml-auto grid grid-cols-[3rem_6rem] gap-2">
                  <span className="w-12 text-right text-lg font-semibold tabular-nums">
                    {data.checklists.overdue}
                  </span>
                  <span className="flex w-24 justify-end">
                    <StatusBadge tone="warning">Overdue</StatusBadge>
                  </span>
                </ItemActions>
              </Item>
            </ItemGroup>
          ),
        )}
      </div>
      {widget(
        'fuel',
        data?.fuel && <Fuel data={data.fuel} from={data.from} to={data.to} />,
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            setRange(selected);
          }}
        >
          <div className="w-40 shrink-0">
            <DatePicker
              label="From"
              value={selected.from}
              max={selected.to}
              onChange={(from) =>
                setDraft({ ...selected, from: from ?? undefined })
              }
            />
          </div>
          <div className="w-40 shrink-0">
            <DatePicker
              label="To"
              value={selected.to}
              min={selected.from}
              onChange={(to) => setDraft({ ...selected, to: to ?? undefined })}
            />
          </div>
          <Button type="submit" variant="outline">
            Apply dates
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setDraft(null);
              setRange({});
            }}
          >
            Current month
          </Button>
        </form>,
      )}
      <div className="grid gap-5 xl:grid-cols-2 empty:hidden">
        {widget(
          'lowStockParts',
          data?.lowStockParts &&
            (data.lowStockParts.length ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium">
                      {data.lowStockParts.length} parts at or below minimum
                    </span>
                    <StatusBadge tone="danger">Low stock</StatusBadge>
                  </div>
                  <Button asChild variant="outline" size="sm">
                    <Link href="/spare-parts?lowStock=true&isActive=true">
                      View parts <ArrowUpRight aria-hidden />
                    </Link>
                  </Button>
                </div>
                <ItemGroup
                  aria-label="Low-stock parts"
                  className="rounded-xl border bg-card px-3"
                >
                  {data.lowStockParts.slice(0, 5).map((part, index) => (
                    <Fragment key={part.id}>
                      {index > 0 && <ItemSeparator />}
                      <Item role="listitem" size="sm" className="px-1">
                        <ItemContent>
                          <ItemTitle>
                            <Link
                              href={'/spare-parts/' + part.id}
                              className="hover:underline"
                            >
                              {part.code} / {part.name}
                            </Link>
                          </ItemTitle>
                          <ItemDescription>
                            Minimum {part.minimumStock}
                          </ItemDescription>
                        </ItemContent>
                        <ItemActions className="ml-auto flex-col items-end gap-0.5">
                          <span className="text-sm font-semibold tabular-nums">
                            {part.currentStock}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            On hand
                          </span>
                        </ItemActions>
                      </Item>
                    </Fragment>
                  ))}
                </ItemGroup>
                {data.lowStockParts.length > 5 && (
                  <p className="text-xs text-muted-foreground">
                    Showing 5 of {data.lowStockParts.length} low-stock parts.
                  </p>
                )}
              </div>
            ) : (
              <Empty className="min-h-36 rounded-xl border bg-card p-6">
                <EmptyHeader>
                  <EmptyTitle>No low-stock parts</EmptyTitle>
                  <EmptyDescription>
                    Active parts are at or above their minimum stock levels.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            )),
        )}
        {widget(
          'recentActivity',
          data?.recentActivity &&
            (data.recentActivity.length ? (
              <ItemGroup
                aria-label="Recent activity"
                className="rounded-xl border bg-card px-3"
              >
                {data.recentActivity.map((entry, index) => {
                  const initials =
                    entry.actor?.name
                      .trim()
                      .split(/\s+/)
                      .map((name) => name[0])
                      .slice(0, 2)
                      .join('')
                      .toUpperCase() || 'S';
                  return (
                    <Fragment key={entry.id}>
                      {index > 0 && <ItemSeparator />}
                      <Item role="listitem" size="sm" className="px-1">
                        <ItemMedia>
                          <Avatar aria-hidden size="sm">
                            <AvatarFallback>{initials}</AvatarFallback>
                          </Avatar>
                        </ItemMedia>
                        <ItemContent className="min-w-0">
                          <ItemTitle className="max-w-full truncate">
                            {entry.description}
                          </ItemTitle>
                          <ItemDescription>
                            {entry.actor?.name ?? 'System'}
                            {' | '}
                            <time dateTime={entry.createdAt}>
                              {formatManilaDateTime(entry.createdAt)}
                            </time>
                          </ItemDescription>
                        </ItemContent>
                      </Item>
                    </Fragment>
                  );
                })}
              </ItemGroup>
            ) : (
              <Empty className="min-h-36 rounded-xl border bg-card p-6">
                <EmptyHeader>
                  <EmptyTitle>No recent activity</EmptyTitle>
                  <EmptyDescription>
                    Updates will appear here as work is recorded.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            )),
        )}
      </div>
    </div>
  );
}

const fleetColors = [
  'var(--chart-1)',
  'var(--chart-2)',
  'var(--chart-3)',
  'var(--chart-4)',
  'var(--chart-5)',
  'var(--muted-foreground)',
  'var(--border)',
];

const complianceStyles = {
  COMPLIANT: {
    dot: 'bg-emerald-500',
    bar: '[&_[data-slot=progress-indicator]]:bg-emerald-500',
  },
  EXPIRING_SOON: {
    dot: 'bg-amber-500',
    bar: '[&_[data-slot=progress-indicator]]:bg-amber-500',
  },
  EXPIRED: {
    dot: 'bg-rose-500',
    bar: '[&_[data-slot=progress-indicator]]:bg-rose-500',
  },
  MISSING: {
    dot: 'bg-slate-400',
    bar: '[&_[data-slot=progress-indicator]]:bg-slate-400',
  },
} as const;

function Fleet({ data }: { data: NonNullable<DashboardSections['fleet']> }) {
  const entries = vehicleStatuses.map((status, index) => ({
    status,
    label: vehicleStatusLabels[status],
    value: data.byStatus[status],
    color: fleetColors[index],
  }));
  const chartData = entries.filter((entry) => entry.value > 0);
  const chartConfig = Object.fromEntries(
    entries.map(({ status, label, color }) => [status, { label, color }]),
  );
  return (
    <div className="grid items-center gap-5 md:grid-cols-[minmax(180px,0.8fr)_2fr]">
      <div className="relative mx-auto w-full max-w-56">
        <ChartContainer config={chartConfig} className="aspect-square w-full">
          <PieChart accessibilityLayer>
            <ChartTooltip content={<ChartTooltipContent nameKey="status" />} />
            <Pie
              data={chartData}
              dataKey="value"
              nameKey="status"
              innerRadius="68%"
              outerRadius="92%"
              paddingAngle={chartData.length > 1 ? 3 : 0}
              strokeWidth={0}
            >
              {chartData.map((entry) => (
                <Cell
                  key={entry.status}
                  fill={`var(--color-${entry.status})`}
                />
              ))}
            </Pie>
          </PieChart>
        </ChartContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-3xl font-semibold tabular-nums">
            {data.total}
          </span>
          <span className="text-xs text-muted-foreground">Total vehicles</span>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {entries.map(({ status, label, value, color }) => (
          <Link
            key={status}
            href={`/vehicles?status=${status}`}
            className="group flex min-w-0 items-center gap-2 rounded-lg border p-3 transition-colors hover:bg-muted"
          >
            <span
              className="size-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: color }}
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs text-muted-foreground">
                {label}
              </span>
              <span className="text-lg font-semibold tabular-nums">
                {value}
              </span>
            </span>
            <ArrowUpRight
              aria-hidden
              className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100"
            />
          </Link>
        ))}
      </div>
    </div>
  );
}

function Stats({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`grid grid-cols-2 gap-2 lg:grid-rows-2 ${className ?? ''}`}>
      {children}
    </div>
  );
}

function Stat({
  label,
  value,
  href,
}: {
  label: string;
  value: ReactNode;
  href?: string;
}) {
  const display = (
    <>
      <span className="flex items-start justify-between gap-2 text-sm text-muted-foreground">
        {label}
        {href && <ArrowUpRight aria-hidden className="size-3.5 shrink-0" />}
      </span>
      <span className="text-xl font-semibold tabular-nums">{value}</span>
    </>
  );
  const className =
    'flex min-w-0 flex-col gap-1 rounded-lg border px-3 py-2 sm:min-w-28 sm:flex-1';
  return href ? (
    <Link href={href} className={className + ' hover:bg-muted'}>
      {display}
    </Link>
  ) : (
    <div className={className}>{display}</div>
  );
}

function Fuel({
  data,
  from,
  to,
}: {
  data: NonNullable<DashboardSections['fuel']>;
  from: string;
  to: string;
}) {
  const href = '/fuel?' + new URLSearchParams({ from, to });
  const highestVehicleSpend = Math.max(
    ...data.topVehicles.map(({ spend }) => Number(spend.amount)),
    0,
  );
  return (
    <div className="space-y-5">
      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <ItemGroup
          aria-label="Fuel use by consumer"
          className="rounded-xl border bg-card px-3"
        >
          <Item role="listitem" size="sm" className="px-1">
            <ItemContent className="min-w-0">
              <ItemTitle>
                <Link
                  href={href + '&consumerType=VEHICLE'}
                  className="hover:underline"
                >
                  Vehicle fuel <ArrowUpRight aria-hidden className="size-3.5" />
                </Link>
              </ItemTitle>
              <ItemDescription>
                {formatLiters(data.vehicles.liters)} recorded
              </ItemDescription>
            </ItemContent>
            <ItemActions className="ml-auto">
              <span className="text-lg font-semibold tabular-nums">
                {formatMoney(data.vehicles.spend)}
              </span>
            </ItemActions>
          </Item>
          <ItemSeparator />
          <Item role="listitem" size="sm" className="px-1">
            <ItemContent>
              <ItemTitle>
                <Link
                  href={href + '&consumerType=CONTAINER'}
                  className="hover:underline"
                >
                  Container fuel{' '}
                  <ArrowUpRight aria-hidden className="size-3.5" />
                </Link>
              </ItemTitle>
              <ItemDescription>
                {formatLiters(data.containers.liters)} recorded
              </ItemDescription>
            </ItemContent>
            <ItemActions className="ml-auto">
              <span className="text-lg font-semibold tabular-nums">
                {formatMoney(data.containers.spend)}
              </span>
            </ItemActions>
          </Item>
        </ItemGroup>
        <Stats className="lg:grid-cols-1">
          <Stat
            label="Average price per liter"
            value={
              data.averagePricePerLiter
                ? formatMoney(data.averagePricePerLiter)
                : '—'
            }
          />
          <Stat
            label="Fleet km/L"
            value={data.fleetKmPerLiter ?? 'Not enough data'}
          />
        </Stats>
      </div>
      <h3 className="font-medium">Top vehicles by fuel spend</h3>
      {data.topVehicles.length ? (
        <>
          <div
            role="list"
            aria-label="Top vehicles by fuel spend"
            className="space-y-3 rounded-xl border bg-card p-4"
          >
            {data.topVehicles.map(({ vehicle, liters, spend }) => {
              const amount = Number(spend.amount);
              const width =
                highestVehicleSpend > 0
                  ? (amount / highestVehicleSpend) * 100
                  : 0;
              return (
                <div
                  key={vehicle.id}
                  role="listitem"
                  className="grid grid-cols-[minmax(7rem,auto)_1fr_auto] items-center gap-x-3 gap-y-1"
                >
                  <Link
                    href={href + `&vehicleId=${vehicle.id}`}
                    className="row-span-2 truncate hover:underline"
                  >
                    <PlateChip>{vehicle.plateNumber}</PlateChip>
                  </Link>
                  <div
                    className="col-start-2 h-2.5 overflow-hidden rounded-full bg-muted"
                    role="img"
                    aria-label={`${formatMoney(spend)} fuel spend`}
                  >
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{ width: `${width}%` }}
                    />
                  </div>
                  <span className="col-start-3 row-span-2 text-sm font-medium tabular-nums">
                    {formatMoney(spend)}
                  </span>
                  <span className="col-start-2 text-xs text-muted-foreground">
                    {formatLiters(liters)} recorded
                  </span>
                </div>
              );
            })}
          </div>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          No vehicle fuel entries in this range.
        </p>
      )}
    </div>
  );
}
