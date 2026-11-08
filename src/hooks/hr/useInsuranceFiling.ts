'use client';

import { z } from 'zod';
import { row, useHrRows } from './useHrRows';

const profileSchema = z.object({ ...row, employee_id: z.uuid(), insurance_type: z.string(),
  acquired_on: z.string().nullable(), lost_on: z.string().nullable(), monthly_compensation_krw: z.string().nullable(), status: z.string() });
const eventSchema = z.object({ ...row, insurance_profile_id: z.uuid(), event_type: z.string(), event_date: z.string(), status: z.string() });
const ledgerSchema = z.object({ ...row, employee_id: z.uuid(), insurance_type: z.string(), period_month: z.string(),
  employee_amount_krw: z.string(), employer_amount_krw: z.string(), adjustment_amount_krw: z.string() });

export function useInsuranceFiling() {
  const profiles = useHrRows('insurance-profiles', profileSchema);
  const events = useHrRows('insurance-events', eventSchema);
  const ledger = useHrRows('insurance-ledgers', ledgerSchema);
  return { profiles: profiles.data ?? [], events: events.data ?? [], ledger: ledger.data ?? [],
    loading: profiles.loading || events.loading || ledger.loading, error: profiles.error || events.error || ledger.error };
}
