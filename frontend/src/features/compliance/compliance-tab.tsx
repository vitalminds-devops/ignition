'use client';

import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { EmptyState, ErrorState } from '@/components/page-states';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from '@/components/ui/item';
import { Skeleton } from '@/components/ui/skeleton';
import { vehicleKeys } from '@/features/vehicles/api';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { formatManilaDate } from '@/lib/formatters';
import {
  COMPLIANCE_TYPES,
  complianceKeys,
  complianceTypeLabels,
  listPeriods,
} from './api';
import type { CompliancePeriod, ComplianceType } from './api';
import { PeriodDialog } from './period-dialog';
import { ReasonDialog } from './reason-dialog';
import type { TutorialRegistration } from '@/features/tutorials/tutorial-model';
import { DocumentActions } from './document-actions';

const VOID_TUTORIAL: TutorialRegistration = {
  id: 'action:compliance-period.void',
  label: 'Void period',
  steps: [
    {
      target: 'reason',
      title: 'Say why you’re voiding it',
      body: 'The reason shows on the voided period and in the vehicle history.',
    },
    {
      target: 'reason-confirm',
      title: 'Void the period',
      body: 'It stays listed as Voided and stops counting toward compliance.',
    },
  ],
};

export interface CompliancePermissions {
  canCreate: boolean;
  canUpdate: boolean;
  canVoid: boolean;
}

function CoverageText({ period }: { period: CompliancePeriod }) {
  if (period.status === 'VOIDED')
    return (
      <StatusBadge tone="neutral" icon="off">
        Voided
      </StatusBadge>
    );
  if (period.coverage === 'UPCOMING')
    return <StatusBadge tone="neutral">Upcoming</StatusBadge>;
  if (period.coverage === 'EXPIRING_SOON')
    return <StatusBadge tone="warning">Expiring soon</StatusBadge>;
  // A past period that a renewal replaced is history, not an exception.
  if (period.coverage === 'EXPIRED')
    return (
      <span className="text-muted-foreground">
        Ended {formatManilaDate(period.endDate)}
      </span>
    );
  return <span className="text-muted-foreground">Active</span>;
}

/** Registration, insurance, and top load timelines for one Company vehicle (US-09 to US-11, US-46). */
export function ComplianceTab({
  vehicleId,
  csrfToken,
  isDisposed,
  hasTopLoad,
  permissions,
}: {
  vehicleId: string;
  csrfToken: string;
  isDisposed: boolean;
  hasTopLoad: boolean;
  permissions: CompliancePermissions;
}) {
  const periods = useInfiniteQuery({
    queryKey: complianceKeys.periods(vehicleId),
    queryFn: ({ signal, pageParam }) =>
      listPeriods(vehicleId, signal, pageParam),
    initialPageParam: 1,
    getNextPageParam: ({ meta }, _pages, page) =>
      page < meta.totalPages ? page + 1 : undefined,
    retry: false,
  });
  if (periods.isPending)
    return <Skeleton aria-label="Loading periods" className="h-48" />;
  if (!periods.data)
    return (
      <ErrorState
        retry={() => void periods.refetch()}
        requestId={
          periods.error instanceof ApiError
            ? periods.error.requestId
            : undefined
        }
      />
    );
  const history = periods.data.pages.flatMap(({ data }) => data);
  return (
    <div className="grid gap-8">
      {COMPLIANCE_TYPES.map((type) => {
        // BR-40: top load counts only with Has top load on; its old periods stay editable (AC-46.3).
        const isApplicable = type !== 'TOP_LOAD' || hasTopLoad;
        return (
          <PeriodSection
            key={type}
            type={type}
            vehicleId={vehicleId}
            csrfToken={csrfToken}
            periods={history}
            isApplicable={isApplicable}
            canAdd={permissions.canCreate && !isDisposed && isApplicable}
            permissions={permissions}
          />
        );
      })}
      {periods.hasNextPage && (
        <Button
          type="button"
          variant="outline"
          isPending={periods.isFetchingNextPage}
          onClick={() => void periods.fetchNextPage()}
        >
          Load older periods
        </Button>
      )}
      {periods.isFetchNextPageError && (
        <p role="alert">Could not load older periods. Try again.</p>
      )}
    </div>
  );
}

function PeriodSection({
  type,
  vehicleId,
  csrfToken,
  periods,
  isApplicable,
  canAdd,
  permissions,
}: {
  type: ComplianceType;
  vehicleId: string;
  csrfToken: string;
  periods: CompliancePeriod[];
  isApplicable: boolean;
  canAdd: boolean;
  permissions: CompliancePermissions;
}) {
  const label = complianceTypeLabels[type];
  const rows = periods.filter((period) => period.type === type);
  return (
    <section aria-labelledby={'section-' + type} className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={'section-' + type} className="text-base font-semibold">
          {label}
        </h2>
        {!isApplicable && (
          <span className="text-[13px] text-muted-foreground">
            Not applicable: this vehicle has no top load.
          </span>
        )}
        {canAdd && (
          <PeriodDialog
            vehicleId={vehicleId}
            type={type}
            periods={periods}
            csrfToken={csrfToken}
            trigger={
              <Button variant="secondary" size="sm">
                <Plus aria-hidden />
                Add {label.toLowerCase()} period
              </Button>
            }
          />
        )}
      </div>
      {rows.length ? (
        <ItemGroup className="divide-y rounded-lg border bg-card">
          {rows.map((period) => (
            <PeriodRow
              key={period.id}
              period={period}
              periods={periods}
              vehicleId={vehicleId}
              csrfToken={csrfToken}
              permissions={permissions}
            />
          ))}
        </ItemGroup>
      ) : (
        isApplicable && (
          <EmptyState title={`No ${label.toLowerCase()} periods yet.`} />
        )
      )}
    </section>
  );
}

function PeriodRow({
  period,
  periods,
  vehicleId,
  csrfToken,
  permissions,
}: {
  period: CompliancePeriod;
  periods: CompliancePeriod[];
  vehicleId: string;
  csrfToken: string;
  permissions: CompliancePermissions;
}) {
  const queryClient = useQueryClient();
  const [isVoiding, setIsVoiding] = useState(false);
  const isVoided = period.status === 'VOIDED';

  async function voidPeriod(reason: string): Promise<void> {
    await getBrowserApi().request(
      `/compliance-periods/${encodeURIComponent(period.id)}/void`,
      {
        method: 'POST',
        csrfToken,
        json: { reason },
      },
    );
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: complianceKeys.periods(vehicleId),
      }),
      queryClient.invalidateQueries({
        queryKey: complianceKeys.latestPeriods(vehicleId),
      }),
      queryClient.invalidateQueries({ queryKey: complianceKeys.boards }),
      queryClient.invalidateQueries({
        queryKey: vehicleKeys.detail(vehicleId),
      }),
    ]);
    toast.success('Period voided');
  }

  return (
    <Item role="listitem" size="sm" className="rounded-none">
      <ItemContent className="min-w-0">
        <ItemTitle
          className={
            isVoided ? 'font-normal text-muted-foreground line-through' : ''
          }
        >
          {formatManilaDate(period.startDate)} –{' '}
          {formatManilaDate(period.endDate)}
        </ItemTitle>
        <ItemDescription className="font-mono text-[13px]">
          {period.referenceNumber}
        </ItemDescription>
        {isVoided && period.voidReason && (
          <ItemDescription className="text-[13px]">
            Voided: {period.voidReason}
          </ItemDescription>
        )}
      </ItemContent>
      <ItemActions className="flex-wrap">
        <CoverageText period={period} />
        <PeriodDocuments period={period} />
        {!isVoided && permissions.canUpdate && (
          <PeriodDialog
            vehicleId={vehicleId}
            type={period.type}
            periods={periods}
            period={period}
            csrfToken={csrfToken}
            trigger={
              <Button variant="outline" size="sm">
                Edit
              </Button>
            }
          />
        )}
        {!isVoided && permissions.canVoid && (
          <ReasonDialog
            title="Void this period?"
            description="The period stays in history as Voided and stops counting toward compliance."
            confirmLabel="Void period"
            destructive
            open={isVoiding}
            onOpenChange={setIsVoiding}
            onConfirm={voidPeriod}
            tutorial={VOID_TUTORIAL}
            trigger={
              <Button variant="outline" size="sm">
                Void
              </Button>
            }
          />
        )}
      </ItemActions>
    </Item>
  );
}

/** AC-12.5: registration shows the OR and the CR separately; insurance and top load keep one document. */
function PeriodDocuments({ period }: { period: CompliancePeriod }) {
  if (period.type === 'TOP_LOAD')
    return (
      <DocumentActions
        document={period.document}
        label="Document"
        viewLabel="View document"
        downloadLabel="Download document"
        hasTutorials
      />
    );
  if (period.type === 'INSURANCE')
    return (
      <DocumentActions
        document={period.document}
        label="Policy"
        viewLabel="View policy"
        downloadLabel="Download policy"
        hasTutorials
      />
    );
  return (
    <>
      <DocumentActions
        document={period.document}
        label="OR"
        viewLabel="View OR"
        downloadLabel="Download OR"
        hasTutorials
      />
      {period.crDocument ? (
        <DocumentActions
          document={period.crDocument}
          label="CR"
          viewLabel="View CR"
          downloadLabel="Download CR"
          hasTutorials
        />
      ) : (
        <span className="text-[13px] text-muted-foreground">
          CR not uploaded
        </span>
      )}
    </>
  );
}
