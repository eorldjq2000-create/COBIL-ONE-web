'use client';

import { useState } from 'react';
import { z } from 'zod';
import { v2Fetch } from '@/lib/v2/client';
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
  const [saving, setSaving] = useState(false);

  const act = async (body: Record<string, unknown>) => {
    if (!profiles.context.enabled) throw new Error('회사·지점을 선택하세요.');
    setSaving(true);
    try {
      await v2Fetch('/api/v2/hr/insurance', {
        method: 'POST',
        body: JSON.stringify(body),
        ...profiles.context,
      });
      await Promise.all([profiles.refetch(), events.refetch(), ledger.refetch()]);
    } finally {
      setSaving(false);
    }
  };

  const refetch = async () => {
    await Promise.all([profiles.refetch(), events.refetch(), ledger.refetch()]);
  };

  return {
    profiles: profiles.data ?? [], events: events.data ?? [], ledger: ledger.data ?? [],
    loading: profiles.loading || events.loading || ledger.loading,
    error: profiles.error || events.error || ledger.error,
    saving, act, refetch, context: profiles.context,
  };
}
