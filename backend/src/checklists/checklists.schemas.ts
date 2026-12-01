import { z } from 'zod';
import { idSchema, paginationQuerySchema } from '#src/common/schemas.js';
import {
  ChecklistStatus,
  InspectionResult,
} from '#src/generated/prisma/enums.js';

const MAX_TOOL_LINES = 20;

const result = z.enum(InspectionResult);

/** The 11 inspection items, each its own column (AC-27.2). */
const inspectionSchema = z.strictObject({
  brakes: result,
  lights: result,
  oil: result,
  water: result,
  battery: result,
  air: result,
  gas: result,
  engine: result,
  tires: result,
  tools: result,
  self: result,
});
export type Inspection = z.infer<typeof inspectionSchema>;
export const INSPECTION_ITEMS = inspectionSchema.keyof().options;
const reading = z
  .string()
  .trim()
  .regex(/^\d{1,9}(\.\d)?$/, 'Use a reading with up to one decimal.');

const toolSchema = z.strictObject({
  name: z.string().trim().min(1).max(100),
  quantity: z.number().int().min(1).max(9999),
  condition: result,
  notes: z.string().trim().max(500).nullable().optional(),
});

export const createChecklistSchema = z.strictObject({
  vehicleId: idSchema,
  // Ignored for Drivers, who always file for themselves; required for office roles.
  driverId: idSchema.optional(),
  startedAt: z.iso.datetime().pipe(z.coerce.date()),
  originSiteId: idSchema,
  destinationSiteId: idSchema,
  odometerIn: reading,
  odometerInPhotoId: idSchema,
  inspection: inspectionSchema,
  tools: z.array(toolSchema).max(MAX_TOOL_LINES).default([]),
  remarks: z.string().trim().min(1).max(2000),
  comments: z.string().trim().max(2000).nullable().optional(),
});

export const listChecklistsQuerySchema = paginationQuerySchema
  .extend({
    vehicleId: idSchema.optional(),
    driverId: idSchema.optional(),
    status: z.enum(ChecklistStatus).optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    sort: z.enum(['startedAt:desc', 'startedAt:asc']).default('startedAt:desc'),
  })
  .refine(({ from, to }) => !from || !to || from <= to, {
    path: ['to'],
    error: 'The end date must be on or after the start date.',
  });

export type CreateChecklistInput = z.infer<typeof createChecklistSchema>;
export type ListChecklistsQuery = z.infer<typeof listChecklistsQuerySchema>;
