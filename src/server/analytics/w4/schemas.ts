import { z } from 'zod';

export const ALLOWED_BI_DIMENSIONS = [
  'date',
  'month',
  'status',
  'party',
  'item',
  'branch',
] as const;

export const ALLOWED_BI_METRICS = [
  'sales_amount',
  'order_count',
  'avg_order_value',
  'production_count',
  'expense_amount',
] as const;

export type BiDimension = (typeof ALLOWED_BI_DIMENSIONS)[number];
export type BiMetric = (typeof ALLOWED_BI_METRICS)[number];

export const biQuerySchema = z
  .object({
    dimension: z.enum(ALLOWED_BI_DIMENSIONS),
    metric: z.enum(ALLOWED_BI_METRICS),
    start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    branch_id: z.string().uuid().optional(),
    status: z.string().max(50).optional(),
    limit: z.coerce.number().int().min(1).max(1000).default(50),
    offset: z.coerce.number().int().min(0).default(0),
    sort_order: z.enum(['asc', 'desc']).default('desc'),
  })
  .strict();

export const kpiQuerySchema = z
  .object({
    period: z.enum(['today', 'this_month', 'this_quarter', 'this_year']).default('this_month'),
    start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    branch_id: z.string().uuid().optional(),
  })
  .strict();

export const exportQuerySchema = z
  .object({
    target: z.enum(['sales', 'production', 'bi', 'kpi', 'expenses']),
    format: z.literal('csv').default('csv'),
    start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    branch_id: z.string().uuid().optional(),
    dimension: z.enum(ALLOWED_BI_DIMENSIONS).optional(),
    metric: z.enum(ALLOWED_BI_METRICS).optional(),
  })
  .strict();

export const signalQuerySchema = z
  .object({
    since: z.string().optional(),
    module: z.string().max(50).optional(),
  })
  .strict();
