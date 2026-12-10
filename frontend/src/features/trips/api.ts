import { getBrowserApi } from '@/lib/api-client';

export const tripsPath = '/m/trips';
export const RECENT_TRIPS = 5;
export const TRIPS_PAGE_SIZE = 20;

export type InspectionResult = 'GOOD' | 'BAD' | 'FOR_REPAIR';

/** The 11 inspection items in the order the form asks them (AC-27.2). */
export const inspectionItems = [
  { key: 'brakes', label: 'Brakes' },
  { key: 'lights', label: 'Lights' },
  { key: 'oil', label: 'Oil' },
  { key: 'water', label: 'Water' },
  { key: 'battery', label: 'Battery' },
  { key: 'air', label: 'Air' },
  { key: 'gas', label: 'Gas' },
  { key: 'engine', label: 'Engine' },
  { key: 'tires', label: 'Tires' },
  { key: 'tools', label: 'Tools' },
  { key: 'self', label: 'Self' },
] as const;
export type InspectionItem = (typeof inspectionItems)[number]['key'];
export type Inspection = Record<InspectionItem, InspectionResult>;

export const resultLabels: Record<InspectionResult, string> = {
  GOOD: 'Good',
  BAD: 'Bad',
  FOR_REPAIR: 'For repair',
};

interface NamedRef {
  id: string;
  name: string;
}

export interface VehicleRef {
  id: string;
  plateNumber: string;
  brand: string;
  model: string;
}

export interface VehicleChoice extends VehicleRef {
  lastOdometerOut: string | null;
}

export interface NewTripContext {
  assignedVehicle: VehicleChoice | null;
  availableVehicles: VehicleChoice[];
  openChecklist: { id: string; vehicle: VehicleRef; startedAt: string } | null;
}

export interface TripSummary {
  id: string;
  vehicle: VehicleRef;
  driver: NamedRef;
  startedAt: string;
  status: 'OPEN' | 'COMPLETED';
  isOverdue: boolean;
  hasIssues: boolean;
  origin: NamedRef;
  destination: NamedRef;
  odometerIn: string;
  odometerOut: string | null;
  distance: string | null;
}

export interface ToolLine {
  lineNo: number;
  name: string;
  quantity: number;
  condition: InspectionResult;
  notes: string | null;
}

export interface OdometerPhoto {
  id: string;
  hasThumbnail: boolean;
}

export interface Trip extends TripSummary {
  odometerInPhoto: OdometerPhoto;
  odometerOutPhoto: OdometerPhoto | null;
  completedAt: string | null;
  inspection: Inspection;
  tools: ToolLine[];
  remarks: string;
  comments: string | null;
  createdBy: NamedRef;
  allowedActions: string[];
}

export const tripKeys = {
  all: ['checklists'] as const,
  context: ['checklists', 'new-context'] as const,
  list: (pageSize: number) => ['checklists', 'list', pageSize] as const,
  detail: (id: string) => ['checklists', 'detail', id] as const,
};

export function tripUrl(id: string): string {
  return tripsPath + '/' + encodeURIComponent(id);
}

/** One static page for every trip, so the service worker can serve it offline. */
export function endTripUrl(query: { id: string } | { start: string }): string {
  return tripsPath + '/end?' + new URLSearchParams(query).toString();
}

export function checklistUrl(id: string): string {
  return '/checklists/' + encodeURIComponent(id);
}

export function getNewTripContext(signal?: AbortSignal) {
  return getBrowserApi().request<NewTripContext>('/checklists/new-context', {
    signal,
  });
}

export function listTrips(pageSize: number, signal?: AbortSignal) {
  return getBrowserApi().list<TripSummary>(`/checklists?pageSize=${pageSize}`, {
    signal,
  });
}

export function getTrip(id: string, signal?: AbortSignal) {
  return getBrowserApi().request<Trip>(checklistUrl(id), { signal });
}
