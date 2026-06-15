import { z } from "zod";

export const SingleEventSchema = z.object({
  userId: z.string().min(1).max(255),
  event: z.string().min(1).max(255),
  timestamp: z.string().datetime().optional(),
  properties: z.record(z.unknown()).optional(),
  eventId: z.string().max(255).optional(),
});

export const BatchEventSchema = z.array(SingleEventSchema).min(1).max(1000);

export const IngestPayloadSchema = z.union([SingleEventSchema, BatchEventSchema]);

export const DateRangeSchema = z.object({
  from: z.string().datetime(),
  to: z.string().datetime(),
});

export const FunnelSchema = z.object({
  steps: z.array(z.string().min(1).max(255)).min(2).max(20),
  from: z.string().datetime(),
  to: z.string().datetime(),
});

export type SingleEvent = z.infer<typeof SingleEventSchema>;
export type IngestPayload = z.infer<typeof IngestPayloadSchema>;
export type DateRange = z.infer<typeof DateRangeSchema>;
