import { definePortalRoute } from '@/server/portal/w4/definePortalRoute';
import { getPortalInvoiceById } from '@/server/portal/w4/invoices';

export const GET = definePortalRoute({
  method: 'GET',
  readOnly: true,
  handler: async ({ client, session, params }) => {
    return await getPortalInvoiceById(client, session, params.id);
  },
});
