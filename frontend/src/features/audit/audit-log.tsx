'use client';

import { useQuery } from '@tanstack/react-query';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  CirclePlus,
  Inbox,
} from 'lucide-react';
import { Fragment, useEffect, useId, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ButtonGroup } from '@/components/ui/button-group';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Skeleton } from '@/components/ui/skeleton';
import { Separator } from '@/components/ui/separator';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableCaption,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { allOptions } from '@/features/spare-parts/api';
import { useTutorial } from '@/features/tutorials/tutorial-provider';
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

const AUDIT_TUTORIAL = [
  {
    target: 'audit-filters',
    title: 'Narrow the entries',
    body: 'Filter by who made the change, the record type, the action, or the dates.',
  },
  {
    target: 'audit-entries',
    title: 'Inspect an entry',
    body: 'Each row shows who changed which record and when. View details shows the values before and after.',
  },
];

function words(value: string) {
  return value.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]/g, ' ');
}

function display(value: unknown): string {
  if (value == null) return String.fromCharCode(0x2014);
  return typeof value === 'string' ? value : JSON.stringify(value);
}

export function AuditLog() {
  useTutorial({
    id: 'page:audit-log',
    label: 'This page',
    steps: AUDIT_TUTORIAL,
  });
  const pageSizeId = useId();
  const [filters, setFilters] = useState<Filters>({});
  const [draft, setDraft] = useState<Filters>({});
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [expanded, setExpanded] = useState<string[]>([]);
  const [actorOpen, setActorOpen] = useState(false);
  const filterTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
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
  const selectedActor = users.data?.find((user) => user.id === draft.actorId);
  const hasFilters = Object.values({ ...filters, ...draft }).some((value) =>
    value?.trim(),
  );

  useEffect(
    () => () => {
      if (filterTimer.current) clearTimeout(filterTimer.current);
    },
    [],
  );

  function updateDraft(next: Filters) {
    setDraft(next);
    if (filterTimer.current) clearTimeout(filterTimer.current);
    filterTimer.current = setTimeout(() => {
      setFilters(next);
      setPage(1);
      setExpanded([]);
    }, 300);
  }

  function clearFilters() {
    if (filterTimer.current) clearTimeout(filterTimer.current);
    setDraft({});
    setFilters({});
    setPage(1);
    setExpanded([]);
  }

  return (
    <section className="min-w-0 space-y-5">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Audit log</h1>
        <p className="text-sm text-muted-foreground">
          Review system changes, who made them, and the values that changed.
        </p>
      </header>
      <div
        role="group"
        aria-label="Audit log filters"
        data-tour="audit-filters"
        className="flex flex-wrap items-end gap-2"
      >
        <div className="grid content-start gap-1.5">
          <Label htmlFor="audit-actor">Actor</Label>
          <Popover open={actorOpen} onOpenChange={setActorOpen}>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="outline"
                className="border-dashed"
                id="audit-actor"
                disabled={users.isPending || users.isError}
              >
                <CirclePlus aria-hidden />
                Actor
                {draft.actorId && (
                  <>
                    <Separator orientation="vertical" className="mx-0.5 h-4" />
                    <Badge
                      variant="neutral"
                      className="h-5 px-2 text-foreground"
                    >
                      {selectedActor
                        ? `${selectedActor.firstName} ${selectedActor.lastName}`
                        : 'Selected actor'}
                    </Badge>
                  </>
                )}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-64 p-0">
              <Command label="Actor">
                <CommandInput
                  aria-label="Search actors"
                  placeholder="Search actors"
                />
                <CommandList className="[scrollbar-width:none]">
                  <CommandEmpty>No actors found.</CommandEmpty>
                  <CommandGroup>
                    {(users.data ?? []).map((user) => {
                      const name = `${user.firstName} ${user.lastName}`;
                      const selected = user.id === draft.actorId;
                      return (
                        <CommandItem
                          key={user.id}
                          value={user.id}
                          keywords={[name, user.username]}
                          onSelect={() => {
                            updateDraft({
                              ...draft,
                              actorId: selected ? undefined : user.id,
                            });
                            setActorOpen(false);
                          }}
                        >
                          <Check
                            aria-hidden
                            className={selected ? 'opacity-100' : 'opacity-0'}
                          />
                          <span className="min-w-0 truncate">{name}</span>
                          <span className="ml-auto truncate text-xs text-muted-foreground">
                            {user.username}
                          </span>
                        </CommandItem>
                      );
                    })}
                  </CommandGroup>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
          {users.isError && (
            <Button
              type="button"
              variant="link"
              size="sm"
              className="h-auto justify-start px-0"
              onClick={() => void users.refetch()}
            >
              Retry loading users
            </Button>
          )}
        </div>
        <div className="grid content-start gap-1.5">
          <Label htmlFor="audit-type">Record type</Label>
          <Input
            id="audit-type"
            maxLength={40}
            value={draft.entityType ?? ''}
            placeholder="Vehicle"
            className="h-9 w-40"
            onChange={(event) =>
              updateDraft({ ...draft, entityType: event.target.value })
            }
          />
        </div>
        <div className="grid content-start gap-1.5">
          <Label htmlFor="audit-action">Action</Label>
          <Input
            id="audit-action"
            maxLength={60}
            value={draft.action ?? ''}
            placeholder="vehicle.updated"
            className="h-9 w-44"
            onChange={(event) =>
              updateDraft({ ...draft, action: event.target.value })
            }
          />
        </div>
        <div className="grid w-44 content-start gap-1.5">
          <Label htmlFor="audit-from">From</Label>
          <Input
            id="audit-from"
            type="date"
            max={draft.to}
            value={draft.from ?? ''}
            className="h-9"
            onChange={(event) =>
              updateDraft({ ...draft, from: event.target.value || undefined })
            }
          />
        </div>
        <div className="grid w-44 content-start gap-1.5">
          <Label htmlFor="audit-to">To</Label>
          <Input
            id="audit-to"
            type="date"
            min={draft.from}
            value={draft.to ?? ''}
            className="h-9"
            onChange={(event) =>
              updateDraft({ ...draft, to: event.target.value || undefined })
            }
          />
        </div>
        {hasFilters && (
          <Button type="button" variant="outline" onClick={clearFilters}>
            Clear filters
          </Button>
        )}
      </div>
      {/* Wraps every state so the entries step survives the first load. */}
      <div data-tour="audit-entries">
        {log.isPending ? (
          <Card>
            <CardContent className="space-y-3 pt-6">
              <Skeleton
                aria-label="Loading audit log"
                className="h-10 w-full"
              />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </CardContent>
          </Card>
        ) : log.isError ? (
          <Card>
            <CardHeader>
              <CardTitle>Could not load audit entries</CardTitle>
              <CardDescription>
                Try again. Your selected filters will be kept.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button variant="outline" onClick={() => void log.refetch()}>
                Try again
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            <Table
              className="text-left"
              aria-label="Audit entries"
              containerProps={{
                className:
                  'rounded-lg border bg-card shadow-surface focus-visible:outline-2 focus-visible:outline-offset-2',
                tabIndex: 0,
                role: 'region',
                'aria-label': 'Audit entries',
              }}
            >
              <TableCaption className="sr-only">Audit entries</TableCaption>
              <TableHeader>
                <TableRow className="border-b hover:bg-transparent">
                  <TableHead
                    aria-sort="descending"
                    className="sticky left-0 z-10 h-10 whitespace-nowrap bg-muted px-4 font-medium text-muted-foreground"
                  >
                    Time (Manila)
                  </TableHead>
                  <TableHead className="h-10 whitespace-nowrap bg-muted px-4 font-medium text-muted-foreground">
                    Actor
                  </TableHead>
                  <TableHead className="h-10 whitespace-nowrap bg-muted px-4 font-medium text-muted-foreground">
                    Action
                  </TableHead>
                  <TableHead className="h-10 whitespace-nowrap bg-muted px-4 font-medium text-muted-foreground">
                    Record
                  </TableHead>
                  <TableHead className="h-10 whitespace-nowrap bg-muted px-4 font-medium text-muted-foreground">
                    Details
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {log.data.data.length === 0 ? (
                  <TableRow className="hover:bg-transparent">
                    <TableCell colSpan={5} className="h-56 bg-card p-0">
                      <Empty className="h-full border-0">
                        <EmptyHeader>
                          <EmptyMedia variant="icon">
                            <Inbox aria-hidden />
                          </EmptyMedia>
                          <EmptyTitle>
                            {hasFilters
                              ? 'No audit entries match these filters'
                              : 'No audit entries yet'}
                          </EmptyTitle>
                          <EmptyDescription>
                            {hasFilters
                              ? 'Try changing your filters or clear them to see all entries.'
                              : 'Audit entries will appear here as changes are made.'}
                          </EmptyDescription>
                        </EmptyHeader>
                        {hasFilters && (
                          <EmptyContent>
                            <Button
                              type="button"
                              variant="outline"
                              onClick={clearFilters}
                            >
                              Clear filters
                            </Button>
                          </EmptyContent>
                        )}
                      </Empty>
                    </TableCell>
                  </TableRow>
                ) : (
                  log.data.data.map((entry) => {
                    const open = expanded.includes(entry.id);
                    return (
                      <Fragment key={entry.id}>
                        <TableRow className="group/row border-b last:border-b-0 hover:bg-transparent">
                          <TableCell className="sticky left-0 z-10 h-10 whitespace-nowrap bg-card px-4 transition-colors duration-150 group-hover/row:bg-muted">
                            <time dateTime={entry.createdAt}>
                              {formatManilaDateTime(entry.createdAt)}
                            </time>
                          </TableCell>
                          <TableCell className="h-10 whitespace-nowrap bg-card px-4 transition-colors duration-150 group-hover/row:bg-muted">
                            {entry.actor?.name ?? 'System'}
                          </TableCell>
                          <TableCell className="h-10 whitespace-nowrap bg-card px-4 transition-colors duration-150 group-hover/row:bg-muted">
                            <Badge
                              variant="outline"
                              className="font-mono font-normal"
                            >
                              {entry.action}
                            </Badge>
                          </TableCell>
                          <TableCell className="h-10 whitespace-nowrap bg-card px-4 transition-colors duration-150 group-hover/row:bg-muted">
                            <Badge variant="secondary">
                              {words(entry.entityType)}
                            </Badge>
                          </TableCell>
                          <TableCell className="h-10 whitespace-nowrap bg-card px-4 transition-colors duration-150 group-hover/row:bg-muted">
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
                              {open ? 'Hide details' : 'View details'}
                            </Button>
                          </TableCell>
                        </TableRow>
                        <TableRow
                          id={`audit-${entry.id}`}
                          hidden={!open}
                          className="border-b last:border-b-0 hover:bg-transparent"
                        >
                          <TableCell
                            colSpan={5}
                            className="bg-muted/30 px-4 py-4 whitespace-normal"
                          >
                            {open && (
                              <div className="space-y-4 p-2 sm:p-4">
                                <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[7rem_1fr]">
                                  <dt className="text-muted-foreground">
                                    Record ID
                                  </dt>
                                  <dd className="font-mono break-all">
                                    {entry.entityId ??
                                      String.fromCharCode(0x2014)}
                                  </dd>
                                  <dt className="text-muted-foreground">
                                    Request ID
                                  </dt>
                                  <dd className="font-mono break-all">
                                    {entry.requestId ??
                                      String.fromCharCode(0x2014)}
                                  </dd>
                                </dl>
                                {Object.keys(entry.changes ?? {}).length > 0 ? (
                                  <Table aria-label="Field changes">
                                    <TableHeader>
                                      <TableRow className="border-b hover:bg-transparent">
                                        <TableHead className="h-10 whitespace-nowrap bg-muted px-4 font-medium text-muted-foreground">
                                          Field
                                        </TableHead>
                                        <TableHead className="h-10 whitespace-nowrap bg-muted px-4 font-medium text-muted-foreground">
                                          Before
                                        </TableHead>
                                        <TableHead className="h-10 whitespace-nowrap bg-muted px-4 font-medium text-muted-foreground">
                                          After
                                        </TableHead>
                                      </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                      {Object.entries(entry.changes ?? {}).map(
                                        ([field, change]) => (
                                          <TableRow
                                            key={field}
                                            className="group/row border-b last:border-b-0 hover:bg-transparent"
                                          >
                                            <TableCell className="h-10 whitespace-nowrap bg-card px-4 transition-colors duration-150 group-hover/row:bg-muted">
                                              {words(field)}
                                            </TableCell>
                                            <TableCell className="h-10 max-w-72 whitespace-normal bg-card px-4 break-words transition-colors duration-150 group-hover/row:bg-muted">
                                              {display(change.from)}
                                            </TableCell>
                                            <TableCell className="h-10 max-w-72 whitespace-normal bg-card px-4 break-words transition-colors duration-150 group-hover/row:bg-muted">
                                              {display(change.to)}
                                            </TableCell>
                                          </TableRow>
                                        ),
                                      )}
                                    </TableBody>
                                  </Table>
                                ) : (
                                  <p className="text-sm text-muted-foreground">
                                    No field changes recorded.
                                  </p>
                                )}
                                {entry.metadata &&
                                  Object.keys(entry.metadata).length > 0 && (
                                    <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[7rem_1fr]">
                                      {Object.entries(entry.metadata).map(
                                        ([key, value]) => (
                                          <Fragment key={key}>
                                            <dt className="text-muted-foreground">
                                              {words(key)}
                                            </dt>
                                            <dd className="font-mono break-all">
                                              {display(value)}
                                            </dd>
                                          </Fragment>
                                        ),
                                      )}
                                    </dl>
                                  )}
                              </div>
                            )}
                          </TableCell>
                        </TableRow>
                      </Fragment>
                    );
                  })
                )}
              </TableBody>
            </Table>
            <nav
              aria-label="Audit log pages"
              className="flex flex-wrap items-center justify-end gap-x-6 gap-y-3"
            >
              <div className="flex items-center gap-2">
                <Label htmlFor={pageSizeId} className="whitespace-nowrap">
                  Rows per page
                </Label>
                <Select
                  value={String(log.data.meta.pageSize)}
                  onValueChange={(value) => {
                    setPageSize(Number(value));
                    setPage(1);
                  }}
                >
                  <SelectTrigger id={pageSizeId} size="sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent position="popper">
                    {pageSizes.map((size) => (
                      <SelectItem key={size} value={String(size)}>
                        {size}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <p
                aria-current="page"
                className="text-sm whitespace-nowrap text-muted-foreground"
              >
                Page {log.data.meta.page} of{' '}
                {Math.max(1, log.data.meta.totalPages)}
              </p>
              <ButtonGroup aria-label="Audit log pages">
                <Button
                  variant="outline"
                  size="icon-sm"
                  aria-label="First page"
                  title="First page"
                  disabled={log.data.meta.page <= 1}
                  onClick={() => setPage(1)}
                >
                  <ChevronsLeft aria-hidden />
                </Button>
                <Button
                  variant="outline"
                  size="icon-sm"
                  aria-label="Previous page"
                  title="Previous page"
                  disabled={log.data.meta.page <= 1}
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                >
                  <ChevronLeft aria-hidden />
                </Button>
                <Button
                  variant="outline"
                  size="icon-sm"
                  aria-label="Next page"
                  title="Next page"
                  disabled={log.data.meta.page >= log.data.meta.totalPages}
                  onClick={() => setPage((current) => current + 1)}
                >
                  <ChevronRight aria-hidden />
                </Button>
                <Button
                  variant="outline"
                  size="icon-sm"
                  aria-label="Last page"
                  title="Last page"
                  disabled={log.data.meta.page >= log.data.meta.totalPages}
                  onClick={() => setPage(Math.max(1, log.data.meta.totalPages))}
                >
                  <ChevronsRight aria-hidden />
                </Button>
              </ButtonGroup>
            </nav>
          </div>
        )}
      </div>
    </section>
  );
}
