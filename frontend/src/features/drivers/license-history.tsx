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
import { DocumentActions } from '@/features/compliance/document-actions';
import { ReasonDialog } from '@/features/compliance/reason-dialog';
import type { TutorialRegistration } from '@/features/tutorials/tutorial-model';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { formatManilaDate, manilaToday } from '@/lib/formatters';
import { driverKeys, driverLicenseUrl, listDriverLicenses } from './api';
import type { Driver, DriverLicense, LicenseStatus } from './api';
import { LicenseDialog, refreshDriverLicenses } from './license-dialog';

const VOID_TUTORIAL: TutorialRegistration = {
  id: 'action:driver-license.void',
  label: 'Void license',
  steps: [
    {
      target: 'reason',
      title: 'Say why you’re voiding it',
      body: 'The reason shows on the voided license in the history.',
    },
    {
      target: 'reason-confirm',
      title: 'Void the license',
      body: 'It stays listed as Voided and stops counting. The previous license counts again.',
    },
  ],
};

/** AC-47.3: every license entry, voided ones marked; changes for Admins and Fleet Officers (AC-47.4). */
export function LicenseHistory({
  driver,
  csrfToken,
  canUpdate,
}: {
  driver: Driver;
  csrfToken: string;
  canUpdate: boolean;
}) {
  const licenses = useInfiniteQuery({
    queryKey: driverKeys.licenses(driver.id),
    queryFn: ({ signal, pageParam }) =>
      listDriverLicenses(driver.id, signal, pageParam),
    initialPageParam: 1,
    getNextPageParam: ({ meta }, _pages, page) =>
      page < meta.totalPages ? page + 1 : undefined,
    retry: false,
  });
  const canChange = canUpdate && !driver.anonymizedAt;
  return (
    <section
      aria-labelledby="license-history"
      className="grid gap-3"
      data-tour="driver-licenses"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="license-history" className="text-base font-semibold">
          License history
        </h2>
        {canChange && driver.isActive && (
          <LicenseDialog
            driverId={driver.id}
            currentExpiry={driver.licenseExpiresOn}
            csrfToken={csrfToken}
            trigger={
              <Button variant="secondary" size="sm">
                <Plus aria-hidden />
                Add renewed license
              </Button>
            }
          />
        )}
      </div>
      {licenses.isPending && (
        <Skeleton aria-label="Loading licenses" className="h-32" />
      )}
      {licenses.isError && !licenses.data && (
        <ErrorState
          retry={() => void licenses.refetch()}
          requestId={
            licenses.error instanceof ApiError
              ? licenses.error.requestId
              : undefined
          }
        />
      )}
      {licenses.data && (
        <LicenseRows
          licenses={licenses.data.pages.flatMap(({ data }) => data)}
          csrfToken={csrfToken}
          canChange={canChange}
          currentStatus={driver.licenseStatus}
        />
      )}
      {licenses.hasNextPage && (
        <Button
          type="button"
          variant="outline"
          isPending={licenses.isFetchingNextPage}
          onClick={() => void licenses.fetchNextPage()}
        >
          Load older licenses
        </Button>
      )}
      {licenses.isFetchNextPageError && (
        <p role="alert">Could not load older licenses. Try again.</p>
      )}
    </section>
  );
}

function LicenseRows({
  licenses,
  csrfToken,
  canChange,
  currentStatus,
}: {
  licenses: DriverLicense[];
  csrfToken: string;
  canChange: boolean;
  currentStatus: LicenseStatus;
}) {
  if (!licenses.length) return <EmptyState title="No licenses yet." />;
  return (
    <ItemGroup
      aria-label="Licenses"
      className="divide-y rounded-lg border bg-card"
    >
      {licenses.map((license) => (
        <LicenseRow
          key={license.id}
          license={license}
          csrfToken={csrfToken}
          canChange={canChange}
          currentStatus={currentStatus}
        />
      ))}
    </ItemGroup>
  );
}

function addedBy({ createdBy, createdAt }: DriverLicense): string {
  if (!createdBy) return 'Added before license history';
  return `Added by ${createdBy.name} on ${formatManilaDate(createdAt)}`;
}

function LicenseRow({
  license,
  csrfToken,
  canChange,
  currentStatus,
}: {
  license: DriverLicense;
  csrfToken: string;
  canChange: boolean;
  currentStatus: LicenseStatus;
}) {
  const queryClient = useQueryClient();
  const [isVoiding, setIsVoiding] = useState(false);
  const isVoided = Boolean(license.voidedAt);

  async function voidLicense(reason: string): Promise<void> {
    await getBrowserApi().request(driverLicenseUrl(license.id) + '/void', {
      method: 'POST',
      csrfToken,
      json: { reason },
    });
    await refreshDriverLicenses(queryClient, license.driverId);
    toast.success('License voided');
  }

  return (
    <Item
      role="listitem"
      aria-label={`License expiring ${formatManilaDate(license.expiresOn)}`}
      size="sm"
      className="rounded-none"
    >
      <ItemContent className="min-w-0">
        <ItemTitle
          className={
            isVoided ? 'font-normal text-muted-foreground line-through' : ''
          }
        >
          Valid until {formatManilaDate(license.expiresOn)}
        </ItemTitle>
        <ItemDescription className="text-[13px]">
          {addedBy(license)}
        </ItemDescription>
        {isVoided && license.voidReason && (
          <ItemDescription className="text-[13px]">
            Voided: {license.voidReason}
          </ItemDescription>
        )}
      </ItemContent>
      <ItemActions className="flex-wrap">
        <EntryStatus license={license} currentStatus={currentStatus} />
        {isVoided && (
          <StatusBadge tone="neutral" icon="off">
            Voided
          </StatusBadge>
        )}
        <LicenseImages license={license} />
        {!isVoided && canChange && (
          <LicenseDialog
            driverId={license.driverId}
            license={license}
            csrfToken={csrfToken}
            trigger={
              <Button variant="outline" size="sm">
                Edit
              </Button>
            }
          />
        )}
        {!isVoided && canChange && (
          <ReasonDialog
            title="Void this license?"
            description="It stays in the license history as Voided and stops counting."
            confirmLabel="Void license"
            destructive
            open={isVoiding}
            onOpenChange={setIsVoiding}
            onConfirm={voidLicense}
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

/**
 * Like a compliance period's coverage: a past entry reads "Expired {date}" as
 * plain text (like "Ended"), the current one "Current" or an Expiring soon
 * badge. The driver header carries the Expired alarm.
 */
function EntryStatus({
  license,
  currentStatus,
}: {
  license: DriverLicense;
  currentStatus: LicenseStatus;
}) {
  if (license.voidedAt) return null;
  // Valid through its expiry day, so it reads Expired the day after.
  if (license.expiresOn < manilaToday())
    return (
      <span className="text-muted-foreground">
        Expired {formatManilaDate(license.expiresOn)}
      </span>
    );
  if (!license.isCurrent) return null;
  if (currentStatus === 'EXPIRING_SOON')
    return <StatusBadge tone="warning">Expiring soon</StatusBadge>;
  return <span className="text-muted-foreground">Current</span>;
}

/** The API checks access to license images for both preview and download (AC-25.4). */
function LicenseImages({ license }: { license: DriverLicense }) {
  if (!license.front && !license.back)
    return <span className="text-[13px] text-muted-foreground">No images</span>;
  return (
    <>
      {license.front && (
        <DocumentActions
          document={license.front}
          label="Front"
          viewLabel="View front"
          downloadLabel="Download front"
          hasTutorials
        />
      )}
      {license.back && (
        <DocumentActions
          document={license.back}
          label="Back"
          viewLabel="View back"
          downloadLabel="Download back"
          hasTutorials
        />
      )}
    </>
  );
}
