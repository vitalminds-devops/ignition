import { z } from 'zod';
import { inspectionItems } from './api';
import type { InspectionItem } from './api';

const MAX_TOOLS = 20;
const result = z.enum(['GOOD', 'BAD', 'FOR_REPAIR'], {
  error: 'Choose Good, Bad, or For repair.',
});
export const READING_PATTERN = /^\d{1,9}(\.\d)?$/;
const reading = z
  .string()
  .regex(READING_PATTERN, 'Enter the reading, up to 9 digits and one decimal.');

const toolSchema = z.object({
  name: z.string().trim().min(1, 'Enter the tool.').max(100),
  quantity: z.string().regex(/^[1-9]\d{0,3}$/, 'Enter 1 or more.'),
  condition: result,
  notes: z.string().trim().max(500, 'Use 500 characters or fewer.'),
});

/** §4.11: one form for the six steps; each step validates only its own fields. */
export const tripFormSchema = z.object({
  vehicleId: z.string().min(1, 'Choose a vehicle.'),
  startedAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, 'Enter the date and time.'),
  startOffset: z.string(),
  originSiteId: z.string().min(1, 'Choose where the trip starts.'),
  destinationSiteId: z.string().min(1, 'Choose where the trip goes.'),
  odometerIn: reading,
  odometerInPhotoId: z.string().min(1, 'Add a photo of the odometer.'),
  inspection: z.object(
    Object.fromEntries(
      inspectionItems.map(({ key }) => [key, result]),
    ) as Record<InspectionItem, typeof result>,
  ),
  tools: z.array(toolSchema).max(MAX_TOOLS, 'Add up to 20 tools.'),
  remarks: z
    .string()
    .trim()
    .min(1, 'Enter remarks.')
    .max(2000, 'Use 2,000 characters or fewer.'),
  comments: z.string().trim().max(2000, 'Use 2,000 characters or fewer.'),
  // Office corrections of a Completed trip only (AC-30.1); empty otherwise.
  odometerOut: z.union([reading, z.literal('')]),
  odometerOutPhotoId: z.string(),
});

export type TripFormValues = z.infer<typeof tripFormSchema>;
export type ToolValues = TripFormValues['tools'][number];
export { MAX_TOOLS };

export const tripSteps = [
  {
    title: 'Vehicle and trip',
    fields: ['vehicleId', 'startedAt', 'originSiteId', 'destinationSiteId'],
  },
  { title: 'Odometer in', fields: ['odometerIn', 'odometerInPhotoId'] },
  { title: 'Inspection', fields: ['inspection'] },
  { title: 'Tools carried', fields: ['tools'] },
  { title: 'Remarks', fields: ['remarks', 'comments'] },
  { title: 'Review', fields: [] },
] as const satisfies readonly {
  title: string;
  fields: readonly (keyof TripFormValues)[];
}[];

export const endTripSchema = z.object({
  odometerOut: reading,
  odometerOutPhotoId: z.string().min(1, 'Add a photo of the odometer.'),
});
export type EndTripValues = z.infer<typeof endTripSchema>;
