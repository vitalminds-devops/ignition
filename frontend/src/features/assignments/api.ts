import { getBrowserApi } from '@/lib/api-client';

export const assignmentsPath = '/assignments';
export const assignmentsPageSizes = [10, 20, 50, 100] as const;
export const ASSIGNMENT_CHANGED_MESSAGE =
  'This assignment changed. Refresh and try again.';

interface PersonRef {
  id: string;
  name: string;
}

export interface Assignment {
  id: string;
  driver: PersonRef;
  vehicle: { id: string; plateNumber: string; brand: string; model: string };
  startedAt: string;
  startedBy: PersonRef;
  endedAt: string | null;
  endedBy: PersonRef | null;
  endReason: string | null;
}

export interface CreateAssignmentBody {
  driverId: string;
  vehicleId: string;
  expectedDriverAssignmentId: string | null;
  expectedVehicleAssignmentId: string | null;
  note: string | null;
}

export const assignmentKeys = {
  all: ['assignments'] as const,
  list: (query: string) => ['assignments', 'list', query] as const,
};

const UUID_PATTERN = /^[0-9a-f-]{36}$/i;
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** The URL's search params, kept to what `GET /assignments` accepts. */
export function assignmentsQuery(input: URLSearchParams): URLSearchParams {
  const query = new URLSearchParams();
  for (const key of ['driverId', 'vehicleId']) {
    const value = input.get(key);
    if (value && UUID_PATTERN.test(value)) query.set(key, value);
  }
  if (input.get('current') === 'true') query.set('current', 'true');
  for (const key of ['from', 'to']) {
    const value = input.get(key);
    if (value && DAY_PATTERN.test(value)) query.set(key, value);
  }
  const page = Number(input.get('page'));
  if (Number.isSafeInteger(page) && page > 1) query.set('page', String(page));
  const pageSize = assignmentsPageSizes.find(
    (size) => String(size) === input.get('pageSize'),
  );
  if (pageSize && pageSize !== 20) query.set('pageSize', String(pageSize));
  return query;
}

export function listAssignments(query: string, signal?: AbortSignal) {
  return getBrowserApi().list<Assignment>(
    query ? assignmentsPath + '?' + query : assignmentsPath,
    { signal },
  );
}

/** The current assignment of a driver or a vehicle, or null. */
export async function getCurrentAssignment(
  filter: { driverId: string } | { vehicleId: string },
  signal?: AbortSignal,
): Promise<Assignment | null> {
  const query = new URLSearchParams({ ...filter, current: 'true' });
  const { data } = await listAssignments(query.toString(), signal);
  return data.at(0) ?? null;
}
export const assignmentNoteHint = 'Use 500 characters or fewer.';
