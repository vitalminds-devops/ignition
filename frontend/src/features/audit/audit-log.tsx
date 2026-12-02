'use client';

import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Fragment, useState } from 'react';
import { DataTablePagination } from '@/components/data-table-pagination';
import { Combobox } from '@/components/forms/combobox';
import { DatePicker } from '@/components/forms/date-picker';
import { EmptyState, ErrorState } from '@/components/page-states';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { allOptions } from '@/features/spare-parts/api';
import { getBrowserApi } from '@/lib/api-client';
import { formatManilaDateTime } from '@/lib/formatters';

interface AuditEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  actor: { id: string; name: string } | null;
  changes: Record<string, { from: unknown; to: unknown }> | null;
  metadata: Record<string, unknown> | null;
  requestId: string | null;
  createdAt: string;
}

type Filters = {
  actorId?: string;
  entityType?: string;
  action?: string;
  from?: string;
  to?: string;
};
type UserOption = {
  id: string;
  firstName: string;
  lastName: string;
  username: string;
};
const pageSizes = [20, 50, 100] as const;

function words(value: string) {
  return value.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]/g, ' ');
}

function display(value: unknown): string {
  if (value == null) return '—';
  return typeof value === 'string' ? value : JSON.stringify(value);
}

export function AuditLog() {
  const [filters, setFilters] = useState<Filters>({});
  const [draft, setDraft] = useState<Filters>({});
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [expanded, setExpanded] = useState<string[]>([]);
  const users = useQuery({
    queryKey: ['audit', 'actor-options'],
    queryFn: ({ signal }) => allOptions<UserOption>('/users', {}, signal),
  });
  const log = useQuery({
    queryKey: ['audit', 'logs', filters, page, pageSize],
    queryFn: ({ signal }) => {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
      });
      for (const [name, value] of Object.entries(filters)) {
        if (value?.trim()) params.set(name, value.trim());
      }
      return getBrowserApi().list<AuditEntry>('/audit-logs?' + params, {
        signal,
      });
    },
    retry: false,
  });

  return (
    <section className="min-w-0 space-y-5">
      <h1 className="text-2xl font-semibold tracking-tight">Audit log</h1>
      <Card>
        <CardContent>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              setPage(1);
              setExpanded([]);
              setFilters(draft);
            }}
          >
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              <div>
                <Combobox
                  label="Actor"
                  options={[
                    { value: 'all', label: 'All users' },
                    ...(users.data ?? []).map((user) => ({
                      value: user.id,
                      label: `${user.firstName} ${user.lastName} (${user.username})`,
                    })),
                  ]}
                  value={draft.actorId ?? 'all'}
                  onChange={(value) =>
                    setDraft({
                      ...draft,
                      actorId: value === 'all' ? undefined : value,
                    })
                  }
                  disabled={users.isPending || users.isError}
                />
                {users.isError && (
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    onClick={() => void users.refetch()}
                  >
                    Retry loading users
                  </Button>
                )}
              </div>
              <div className="grid content-start gap-2">
                <Label htmlFor="audit-type">Record type</Label>
                <Input
                  id="audit-type"
                  maxLength={40}
                  value={draft.entityType ?? ''}
                  placeholder="e.g. Vehicle"
                  onChange={(event) =>
                    setDraft({ ...draft, entityType: event.target.value })
                  }
                />
              </div>
              <div className="grid content-start gap-2">
                <Label htmlFor="audit-action">Action</Label>
                <Input
                  id="audit-action"
                  maxLength={60}
                  value={draft.action ?? ''}
                  placeholder="e.g. vehicle.updated"
                  onChange={(event) =>
                    setDraft({ ...draft, action: event.target.value })
                  }
                />
              </div>
              <DatePicker
                label="From"
                value={draft.from}
                max={draft.to}
                onChange={(from) =>
                  setDraft({ ...draft, from: from ?? undefined })
                }
              />
              <DatePicker
                label="To"
                value={draft.to}
                min={draft.from}
                onChange={(to) => setDraft({ ...draft, to: to ?? undefined })}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="submit">Apply filters</Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setDraft({});
                  setFilters({});
                  setPage(1);
                  setExpanded([]);
                }}
              >
                Clear filters
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
      {log.isPending ? (
        <Skeleton aria-label="Loading audit log" className="h-56" />
      ) : log.isError ? (
        <ErrorState retry={() => void log.refetch()} />
      ) : !log.data.data.length ? (
        <EmptyState title="No audit entries found" />
      ) : (
        <div className="space-y-4">
          <div className="overflow-hidden rounded-lg border bg-card">
            <Table aria-label="Audit entries">
              <TableHeader>
                <TableRow>
                  <TableHead aria-sort="descending">Time (Manila)</TableHead>
                  <TableHead>Actor</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead>Record</TableHead>
                  <TableHead>Details</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {log.data.data.map((entry) => {
                  const open = expanded.includes(entry.id);
                  return (
                    <Fragment key={entry.id}>
                      <TableRow>
                        <TableCell>
                          <time dateTime={entry.createdAt}>
                            {formatManilaDateTime(entry.createdAt)}
                          </time>
                        </TableCell>
                        <TableCell>{entry.actor?.name ?? 'System'}</TableCell>
                        <TableCell className="font-mono text-xs">
                          {entry.action}
                        </TableCell>
                        <TableCell>{words(entry.entityType)}</TableCell>
                        <TableCell>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-expanded={open}
                            aria-controls={`audit-${entry.id}`}
                            onClick={() =>
                              setExpanded((current) =>
                                open
                                  ? current.filter((id) => id !== entry.id)
                                  : [...current, entry.id],
                              )
                            }
                          >
                            {open ? (
                              <ChevronDown aria-hidden />
                            ) : (
                              <ChevronRight aria-hidden />
                            )}
                            {open ? 'Hide details' : 'Show details'}
                          </Button>
                        </TableCell>
                      </TableRow>
                      <TableRow id={`audit-${entry.id}`} hidden={!open}>
                        <TableCell
                          colSpan={5}
                          className="bg-muted/40 whitespace-normal"
                        >
                          {open && <EntryDetails entry={entry} />}
                        </TableCell>
                      </TableRow>
                    </Fragment>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          <DataTablePagination
            label="Audit log pages"
            page={log.data.meta}
            pageSizes={pageSizes}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        </div>
      )}
    </section>
  );
}

function EntryDetails({ entry }: { entry: AuditEntry }) {
  const changes = Object.entries(entry.changes ?? {});
  return (
    <div className="space-y-3 p-2">
      <dl className="grid gap-1 text-xs sm:grid-cols-[6rem_1fr]">
        <dt className="text-muted-foreground">Record ID</dt>
        <dd className="font-mono break-all">{entry.entityId ?? '—'}</dd>
        <dt className="text-muted-foreground">Request ID</dt>
        <dd className="font-mono break-all">{entry.requestId ?? '—'}</dd>
      </dl>
      {changes.length > 0 ? (
        <Table aria-label="Field changes">
          <TableHeader>
            <TableRow>
              <TableHead>Field</TableHead>
              <TableHead>Before</TableHead>
              <TableHead>After</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {changes.map(([field, change]) => (
              <TableRow key={field}>
                <TableCell>{words(field)}</TableCell>
                <TableCell className="max-w-72 break-words whitespace-pre-wrap">
                  {display(change.from)}
                </TableCell>
                <TableCell className="max-w-72 break-words whitespace-pre-wrap">
                  {display(change.to)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <p className="text-sm text-muted-foreground">
          No field changes recorded.
        </p>
      )}
      {entry.metadata && (
        <dl className="grid gap-1 text-xs sm:grid-cols-[6rem_1fr]">
          {Object.entries(entry.metadata).map(([key, value]) => (
            <Fragment key={key}>
              <dt className="text-muted-foreground">{words(key)}</dt>
              <dd className="font-mono break-all">{display(value)}</dd>
            </Fragment>
          ))}
        </dl>
      )}
    </div>
  );
}
