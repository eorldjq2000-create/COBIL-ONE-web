import { z } from "zod";

export const DepDoubleCheckSchema = z.object({
  cost: z.number().nonnegative(),
  salvage: z.number().nonnegative().default(0),
  life: z.number().positive(),
  currentYear: z.number().positive(),
  bookValuePrev: z.number().nonnegative().optional(),
  clientCalculated: z.number(),
  method: z.enum(['STRAIGHT_LINE', 'DECLINING_BALANCE']).optional().default('DECLINING_BALANCE'),
});

export const DepPostSchema = z.object({
  cost: z.number().nonnegative(),
  salvage: z.number().nonnegative().default(0),
  life: z.number().positive(),
  currentYear: z.number().positive(),
  bookValuePrev: z.number().nonnegative().optional(),
  method: z.enum(['STRAIGHT_LINE', 'DECLINING_BALANCE']).optional().default('DECLINING_BALANCE'),
  description: z.string().optional(),
});

export const CalcTaxPenaltySchema = z.object({
  unpaidTax: z.number().nonnegative(),
  delayDays: z.number().nonnegative(),
});

export const ProcessIfrs18ClassifySchema = z.object({
  relationType: z.string().optional(),
  transactionData: z.record(z.string(), z.any()).optional(),
});
