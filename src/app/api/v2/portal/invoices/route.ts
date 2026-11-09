import { definePortalRoute } from '@/server/portal/w4/definePortalRoute';
import { portalInvoiceQuerySchema } from '@/server/portal/w4/schemas';
import { listPortalInvoices } from '@/server/portal/w4/invoices';

export const GET = definePortalRoute({
  method: 'GET',
  readOnly: true,
  schema: portalInvoiceQuerySchema,
  handler: async ({ client, session, input }) => {
    return await listPortalInvoices(client, session, input);
  },
});
