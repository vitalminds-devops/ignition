import { z } from 'zod';
import type { AuditLog, Prisma } from '#src/generated/prisma/client.js';

const storedChanges = z.record(
  z.string(),
  z.object({ from: z.json(), to: z.json() }),
);

interface HistoryChange {
  field: string;
  from: Prisma.JsonValue;
  to: Prisma.JsonValue;
}

interface HistoryEntry {
  id: string;
  action: string;
  actor: { id: string; name: string } | null;
  description: string;
  changes: HistoryChange[];
  createdAt: string;
}

export function formatHistoryEntry(
  row: Pick<AuditLog, 'id' | 'action' | 'entityType' | 'changes' | 'createdAt'>,
  actor: HistoryEntry['actor'],
): HistoryEntry {
  const stored = storedChanges.safeParse(row.changes);
  const changes = Object.entries(stored.data ?? {}).map(([field, change]) => ({
    field,
    ...change,
  }));
  const [first] = changes;
  const verb = row.action.split('.').at(-1) ?? row.action;
  const summary = capitalize(words(verb)) + ' ' + words(row.entityType);
  const description =
    changes.length === 1 && first ? describeChange(first) : summary;
  return {
    id: row.id,
    action: row.action,
    actor,
    description,
    changes,
    createdAt: row.createdAt.toISOString(),
  };
}

function describeChange({ field, from, to }: HistoryChange): string {
  return `Changed ${words(field)} from ${display(from)} to ${display(to)}`;
}

function display(value: Prisma.JsonValue): string {
  if (value === null) return 'empty';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function words(value: string): string {
  return value
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .toLowerCase();
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}
