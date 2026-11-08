'use client';

import { z } from 'zod';
import { row, useHrRows } from './useHrRows';

const severanceSchema = z.object({ ...row, resignation_id: z.uuid(), employee_id: z.uuid(),
  service_days: z.number().int(), severance_amount_krw: z.string(), net_severance_krw: z.string(),
  payment_date: z.string().nullable(), status: z.string() });

export function useSeverance() {
  const query = useHrRows('severance-pays', severanceSchema);
  return { rows: query.data ?? [], loading: query.loading, error: query.error, refetch: query.refetch };
}
