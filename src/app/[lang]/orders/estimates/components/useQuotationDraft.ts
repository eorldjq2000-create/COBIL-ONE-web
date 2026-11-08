'use client';

import { useRef, useState } from 'react';
import { z } from 'zod';
import { useV2Mutation } from '@/hooks/v2/useV2Mutation';
import type { V2Context } from '@/lib/v2/client';

const draftSchema = z.object({
  party_id: z.uuid(),
  quotation_date: z.iso.date(),
  valid_until: z.iso.date().nullable(),
  lines: z.array(z.object({
    item_id: z.uuid(),
    quantity: z.string().regex(/^\d{1,14}(\.\d{1,6})?$/).refine(v => /[1-9]/.test(v)),
    unit_price: z.string().regex(/^\d{1,16}(\.\d{1,4})?$/),
  }).strict()).min(1),
}).strict().refine(v => v.valid_until === null || v.valid_until >= v.quotation_date);

export type QuotationDraft = z.infer<typeof draftSchema>;
interface SaveAttempt {
  scope: string;
  draft: QuotationDraft;
  headerKey: string;
  lineKeys: string[];
  id?: string;
  nextLine: number;
}

export function useQuotationDraft(context: V2Context) {
  const header = useV2Mutation<{ id: string }>('sales-quotations', context);
  const line = useV2Mutation('sales-quotation-lines', context);
  const attempt = useRef<SaveAttempt | null>(null);
  const busy = useRef(false);
  const [saving, setSaving] = useState(false);
  const [pendingScope, setPendingScope] = useState<string | null>(null);
  const scope = JSON.stringify([context.companyId, context.branchId]);

  const save = async (input: QuotationDraft) => {
    if (!context.companyId || busy.current) throw new Error('SELECT_REQUIRED');
    const draft = draftSchema.parse(input);
    if (attempt.current?.scope !== scope) attempt.current = null;
    const previous = attempt.current;
    if (previous && JSON.stringify(previous.draft) !== JSON.stringify(draft)) throw new Error('RETRY_REQUIRED');
    const current: SaveAttempt = previous ?? {
      scope, draft, headerKey: crypto.randomUUID(),
      lineKeys: draft.lines.map(() => crypto.randomUUID()), nextLine: 0,
    };
    attempt.current = current;
    busy.current = true;
    setSaving(true);
    setPendingScope(scope);
    try {
      if (!current.id) {
        const created = await header.mutate({
          party_id: draft.party_id, quotation_date: draft.quotation_date,
          valid_until: draft.valid_until,
        }, { headers: { 'Idempotency-Key': current.headerKey } });
        current.id = z.uuid().parse(created.id);
      }
      while (current.nextLine < draft.lines.length) {
        const index = current.nextLine;
        await line.mutate({
          quotation_id: current.id, line_no: index + 1, ...draft.lines[index],
        }, { headers: { 'Idempotency-Key': current.lineKeys[index] } });
        current.nextLine += 1;
      }
      attempt.current = null;
      setPendingScope(null);
      return current.id;
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  return { save, saving, pending: pendingScope === scope };
}
