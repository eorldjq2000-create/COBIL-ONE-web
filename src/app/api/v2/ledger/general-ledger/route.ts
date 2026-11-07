import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { fetchGeneralLedger } from '@/server/finance/ledger';

const GeneralLedgerQuerySchema = z.object({
  account_id: z.string().uuid(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  tax_unit_id: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
  cursor: z.string().optional(),
});

export const GET = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'journal_entry',
  readOnly: true,
  schema: GeneralLedgerQuerySchema,
  handler: async (ctx) => {
    const { client, companyId, input } = ctx;
    const result = await fetchGeneralLedger(client, companyId, input);
    return result;
  },
});
