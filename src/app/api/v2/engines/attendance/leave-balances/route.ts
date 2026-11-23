import { defineRoute } from '@/server/http/defineRoute';
import { balanceSchema } from '@/server/engines/attendance/schema';
import { readLedgerBalances } from '@/server/hr/leave/ledgerBalances';

export const GET = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'leave_ledger',
  readOnly: true,
  schema: balanceSchema,
  handler: async ({ client, companyId, branchId, input }) => ({ rows: await readLedgerBalances(client, companyId, branchId ?? null, input) }),
});
