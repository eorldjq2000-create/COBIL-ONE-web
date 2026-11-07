import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { fetchTrialBalance } from '@/server/finance/ledger';

const TrialBalanceQuerySchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  tax_unit_id: z.string().uuid().optional(),
});

export const GET = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'journal_entry',
  readOnly: true,
  schema: TrialBalanceQuerySchema,
  handler: async (ctx) => {
    const { client, companyId, input } = ctx;
    const result = await fetchTrialBalance(client, companyId, input);
    return result;
  },
});
