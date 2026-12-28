'use client';

import { useQuery } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { DetailCard, DetailRow, DetailSection } from '@/components/detail-list';
import { HistoryList } from '@/components/history-list';
import { EmptyState, ErrorState, StatusPage } from '@/components/page-states';
import { PlateChip } from '@/components/plate-chip';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useTutorial } from '@/features/tutorials/tutorial-provider';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import {
  formatManilaDate,
  formatMoney,
  formatOdometer,
} from '@/lib/formatters';
import { cn } from '@/lib/utils';
import { JobOrderFormBreadcrumb } from './job-order-form-breadcrumb';
import {
  getJobOrder,
  JOB_ORDER_STATUSES,
  jobOrderKeys,
  jobOrdersPath,
  jobOrderUrl,
  SERVICE_TYPES,
} from './api';
import type { JobOrder, JobOrderStatus } from './api';
import { JobOrderActions } from './job-order-actions';
import { JobOrderForm } from './job-order-form';
import { JobOrderReceipts } from './job-order-receipts';
import { JobOrderStatusBadge } from './job-order-status-badge';

const STEPS: JobOrderStatus[] = [
  'DRAFT',
  'FOR_APPROVAL',
  'APPROVED',
  'IN_PROGRESS',
  'COMPLETED',
];
const EVENT_LABELS: Record<string, string> = {
  CREATE: 'Created',
  SUBMIT: 'Submitted for approval',
  RETURN: 'Returned for changes',
  APPROVE: 'Approved',
  START: 'Work started',
  HOLD: 'Put on hold',
  RESUME: 'Work resumed',
  COMPLETE: 'Completed',
  CANCEL: 'Cancelled',
  REOPEN_FOR_CHANGE: 'Sent back for approval after a change',
};

interface JobOrderEvent {
  id: string;
  action: string;
  note: string | null;
  actor: { id: string; name: string };
  createdAt: string;
}

function useJobOrder(id: string) {
  return useQuery({
    queryKey: jobOrderKeys.detail(id),
    queryFn: ({ signal }) => getJobOrder(id, signal),
    retry: false,
  });
}

/** Loading, not found, and error states around a loaded job order. */
function WithJobOrder({
  id,
  children,
}: {
  id: string;
  children: (order: JobOrder) => ReactNode;
}) {
  const query = useJobOrder(id);
  if (query.isPending) return <Skeleton className="h-56 w-full rounded-xl" />;
  if (
    query.error instanceof ApiError &&
    (query.error.status === 404 || query.error.status === 400)
  )
    return (
      <StatusPage title="Job order not found">
        This job order could not be found.
      </StatusPage>
    );
  if (query.isLoadingError)
    return (
      <ErrorState
        isWholePage
        retry={() => void query.refetch()}
        requestId={
          query.error instanceof ApiError ? query.error.requestId : undefined
        }
      />
    );
  return children(query.data);
}

function Breadcrumb({ order }: { order: JobOrder }) {
  return (
    <p className="text-sm text-muted-foreground">
      <Link href={jobOrdersPath} className="hover:underline">
        Job orders
      </Link>{' '}
      / <span className="font-mono">{order.number}</span>
    </p>
  );
}

/** Draft → For approval → Approved → In progress → Completed; On hold sits on In progress. */
function Stepper({ status }: { status: JobOrderStatus }) {
  if (status === 'CANCELLED') return null;
  const current = STEPS.indexOf(status === 'ON_HOLD' ? 'IN_PROGRESS' : status);
  return (
    <ol
      aria-label="Progress"
      className="flex flex-wrap items-center gap-2"
      data-tour="job-order-progress"
    >
      {STEPS.map((step, index) => {
        const isDone = index < current || status === 'COMPLETED';
        const isCurrent = index === current && status !== 'COMPLETED';
        return (
          <Badge
            key={step}
            asChild
            variant="outline"
            className={cn(
              'h-7 gap-1.5 px-3 text-[13px] font-normal',
              isCurrent
                ? 'border-foreground font-semibold'
                : 'text-muted-foreground',
            )}
          >
            <li aria-current={isCurrent ? 'step' : undefined}>
              {isDone && <Check aria-hidden className="size-3.5" />}
              {JOB_ORDER_STATUSES[step].label}
              {isCurrent && status === 'ON_HOLD' && ' (on hold)'}
            </li>
          </Badge>
        );
      })}
    </ol>
  );
}

function StateAlerts({ order }: { order: JobOrder }) {
  if (order.status === 'DRAFT' && order.returnNote)
    return (
      <Alert variant="warning">
        <AlertTitle>Returned for changes</AlertTitle>
        <AlertDescription className="whitespace-pre-wrap">
          {order.returnNote}
        </AlertDescription>
      </Alert>
    );
  if (order.status === 'ON_HOLD' && order.holdReason)
    return (
      <Alert variant="warning">
        <AlertTitle>On hold</AlertTitle>
        <AlertDescription>{order.holdReason}</AlertDescription>
      </Alert>
    );
  if (order.status === 'CANCELLED' && order.cancelReason)
    return (
      <Alert>
        <AlertTitle>Cancelled</AlertTitle>
        <AlertDescription>{order.cancelReason}</AlertDescription>
      </Alert>
    );
  return null;
}

function MaterialsTable({ order }: { order: JobOrder }) {
  const money = (amount: { amount: string; currency: 'PHP' }) => (
    <span className="font-mono">{formatMoney(amount)}</span>
  );
  return (
    <section aria-labelledby="materials-heading" className="min-w-0 space-y-3">
      <h2 id="materials-heading" className="text-base font-semibold">
        Materials
      </h2>
      <div className="overflow-x-auto rounded-xl border bg-card shadow-surface [scrollbar-width:none]">
        <Table
          containerProps={{
            tabIndex: 0,
            role: 'region',
            'aria-label': 'Materials table',
            className:
              'focus-visible:outline-2 focus-visible:-outline-offset-2',
          }}
        >
          <TableHeader>
            <TableRow>
              <TableHead>Material</TableHead>
              <TableHead className="text-right">Quantity</TableHead>
              <TableHead>Unit</TableHead>
              <TableHead className="text-right">Unit price</TableHead>
              <TableHead className="text-right">Amount</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {order.materials.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="text-muted-foreground">
                  No materials.
                </TableCell>
              </TableRow>
            )}
            {order.materials.map((line) => (
              <TableRow key={line.id}>
                <TableCell>
                  {line.sparePart && (
                    <span className="mr-2 font-mono text-muted-foreground">
                      {line.sparePart.code}
                    </span>
                  )}
                  {line.description}
                  {line.remarks && (
                    <span className="block text-[13px] text-muted-foreground">
                      {line.remarks}
                    </span>
                  )}
                </TableCell>
                <TableCell className="text-right font-mono">
                  {line.quantity}
                </TableCell>
                <TableCell>{line.unit}</TableCell>
                <TableCell className="text-right">
                  {money(line.unitPrice)}
                </TableCell>
                <TableCell className="text-right">
                  {money(line.lineTotal)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            {(
              [
                ['Materials cost', order.materialsCost],
                ['Other cost', order.otherCost],
                ['Total', order.totalCost],
              ] as const
            ).map(([label, amount]) => (
              <TableRow key={label}>
                <TableCell colSpan={4} className="text-right">
                  {label}
                </TableCell>
                <TableCell className="text-right">{money(amount)}</TableCell>
              </TableRow>
            ))}
          </TableFooter>
        </Table>
      </div>
    </section>
  );
}

function useJobOrderEvents(orderId: string) {
  return useQuery({
    queryKey: [...jobOrderKeys.detail(orderId), 'events'],
    queryFn: ({ signal }) =>
      getBrowserApi().request<JobOrderEvent[]>(
        jobOrderUrl(orderId) + '/events',
        { signal },
      ),
    retry: false,
  });
}

function Timeline({ orderId }: { orderId: string }) {
  const events = useJobOrderEvents(orderId);
  return (
    <section aria-labelledby="timeline-heading" className="min-w-0 space-y-3">
      <h2 id="timeline-heading" className="text-base font-semibold">
        Timeline
      </h2>
      {events.isPending ? (
        <Skeleton className="h-24 w-full rounded-xl" />
      ) : events.isError ? (
        <ErrorState retry={() => void events.refetch()} />
      ) : events.data.length === 0 ? (
        <EmptyState title="Nothing has happened since it was created." />
      ) : (
        <ol>
          {events.data.map((event) => (
            <li key={event.id} className="group relative pb-5 pl-6 last:pb-0">
              <span
                aria-hidden
                className="absolute top-1.5 left-0.5 size-2 rounded-full bg-foreground"
              />
              <span
                aria-hidden
                className="absolute top-4 -bottom-1 left-[5.5px] w-px bg-input group-last:hidden"
              />
              <p className="font-medium">
                {EVENT_LABELS[event.action] ?? event.action}
              </p>
              <p className="text-[13px] text-muted-foreground">
                {event.actor.name} · {formatManilaDate(event.createdAt)}
              </p>
              {event.note && (
                <p className="mt-1 break-words whitespace-pre-wrap">
                  {event.note}
                </p>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function RequestSection({ order }: { order: JobOrder }) {
  return (
    <DetailSection title="Request" layout="grid" columns={3}>
      <DetailRow label="Complaint" isWide>
        {order.complaint}
      </DetailRow>
      <DetailRow label="Date requested">
        {formatManilaDate(order.dateRequested)}
      </DetailRow>
      <DetailRow label="Driver">{order.driver?.name}</DetailRow>
      <DetailRow label="Mechanic">{order.mechanic?.name}</DetailRow>
      <DetailRow label="Odometer">
        {order.odometer && formatOdometer(order.odometer)}
      </DetailRow>
      {order.approvedBy && (
        <DetailRow label="Approved by">
          {order.approvedBy.name}
          {order.approvedAt && ' · ' + formatManilaDate(order.approvedAt)}
        </DetailRow>
      )}
      {order.sourceChecklistId && (
        <DetailRow label="From trip checklist">
          <Link
            href={'/checklists/' + encodeURIComponent(order.sourceChecklistId)}
            className="underline"
          >
            Open checklist
          </Link>
        </DetailRow>
      )}
    </DetailSection>
  );
}

function WorkSection({ order }: { order: JobOrder }) {
  const hasWork = Boolean(
    order.diagnosis ||
    order.workDescription ||
    order.remarks ||
    order.dateStarted ||
    order.dateCompleted,
  );
  return (
    <DetailSection
      title="Work"
      layout="grid"
      columns={3}
      empty={hasWork ? undefined : 'No work recorded yet.'}
    >
      <DetailRow label="Diagnosis" isWide>
        {order.diagnosis}
      </DetailRow>
      <DetailRow label="Work description" isWide>
        {order.workDescription}
      </DetailRow>
      <DetailRow label="Date started">
        {order.dateStarted && formatManilaDate(order.dateStarted)}
      </DetailRow>
      <DetailRow label="Date completed">
        {order.dateCompleted && formatManilaDate(order.dateCompleted)}
      </DetailRow>
      <DetailRow label="Remarks" isWide>
        {order.remarks}
      </DetailRow>
    </DetailSection>
  );
}

function Details({ order }: { order: JobOrder }) {
  const events = useJobOrderEvents(order.id);
  // Job orders imported from the legacy system have no Created event.
  const isTimelineIncomplete =
    events.isError ||
    (events.isSuccess &&
      !events.data.some(({ action }) => action === 'CREATE'));
  return (
    <DetailCard>
      <RequestSection order={order} />
      <WorkSection order={order} />
      {isTimelineIncomplete && (
        <DetailSection title="People" layout="grid" columns={3}>
          <DetailRow label="Created by">{order.createdBy.name}</DetailRow>
          <DetailRow label="Submitted by">{order.submittedBy?.name}</DetailRow>
          <DetailRow label="Completed by">{order.completedBy?.name}</DetailRow>
        </DetailSection>
      )}
    </DetailCard>
  );
}

const JOB_ORDER_TUTORIAL = [
  {
    target: 'job-order-actions',
    title: 'Act on this job order',
    body: 'Print it, or take the next step. Only the steps you can take now are shown.',
  },
  {
    target: 'job-order-progress',
    title: 'Follow its progress',
    body: 'See where it is between Draft and Completed.',
  },
  {
    target: 'job-order-receipts',
    title: 'Keep the receipts',
    body: 'Open the receipts and invoices for this job order, or attach them when you can.',
  },
  {
    target: 'job-order-sections',
    title: 'Open the history',
    body: 'See every change made to this job order.',
  },
];

/** `/job-orders/{id}` (UI flows): actions come only from `allowedActions`. */
export function JobOrderDetail({
  id,
  csrfToken,
}: {
  id: string;
  csrfToken: string;
}) {
  useTutorial({
    id: 'page:job-order-detail',
    label: 'This page',
    steps: JOB_ORDER_TUTORIAL,
  });
  return (
    <WithJobOrder id={id}>
      {(order) => (
        <section className="min-w-0 space-y-6">
          <header className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-2">
              <Breadcrumb order={order} />
              <h1 className="font-mono text-2xl font-semibold tracking-tight">
                {order.number}
              </h1>
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <JobOrderStatusBadge status={order.status} />
                <Link href={`/vehicles/${order.vehicle.id}`}>
                  <PlateChip>{order.vehicle.plateNumber}</PlateChip>
                </Link>
                <span>
                  {order.vehicle.brand} {order.vehicle.model}
                </span>
                <span>{SERVICE_TYPES[order.serviceType]}</span>
                <span className="font-mono">
                  {formatMoney(order.totalCost)}
                </span>
              </div>
            </div>
            <JobOrderActions order={order} csrfToken={csrfToken} />
          </header>
          <Stepper status={order.status} />
          <StateAlerts order={order} />
          <Tabs defaultValue="details">
            <TabsList
              aria-label="Job order sections"
              data-tour="job-order-sections"
            >
              <TabsTrigger value="details">Details</TabsTrigger>
              <TabsTrigger value="history">History</TabsTrigger>
            </TabsList>
            <TabsContent value="details" className="@container">
              <div className="grid gap-6 @4xl:grid-cols-[minmax(0,1fr)_17rem]">
                <div className="grid min-w-0 content-start gap-6">
                  <Details order={order} />
                  <MaterialsTable order={order} />
                  <JobOrderReceipts order={order} csrfToken={csrfToken} />
                </div>
                <Timeline orderId={order.id} />
              </div>
            </TabsContent>
            <TabsContent value="history">
              <HistoryList
                url={jobOrderUrl(order.id)}
                queryKey={[...jobOrderKeys.detail(order.id), 'history']}
              />
            </TabsContent>
          </Tabs>
        </section>
      )}
    </WithJobOrder>
  );
}

/** `/job-orders/{id}/edit`, open only while the record allows `update`. */
export function EditJobOrder({
  id,
  csrfToken,
}: {
  id: string;
  csrfToken: string;
}) {
  return (
    <WithJobOrder id={id}>
      {(order) =>
        order.allowedActions.includes('update') ? (
          <section className="min-w-0 space-y-6">
            <header className="space-y-2">
              <JobOrderFormBreadcrumb order={order} />
              <h1 className="text-2xl font-semibold tracking-tight">
                Edit job order
              </h1>
            </header>
            <JobOrderForm order={order} csrfToken={csrfToken} />
          </section>
        ) : (
          <StatusPage title="This job order can’t be edited">
            Completed and cancelled job orders, and ones you can&apos;t change,
            are read only.
          </StatusPage>
        )
      }
    </WithJobOrder>
  );
}
