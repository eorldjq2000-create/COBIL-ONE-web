import { defineRoute } from '@/server/http/defineRoute';
import { ListVatSchema } from '@/server/engines/vat/schema';
import { listVat } from '@/server/engines/vat/read';

export const GET = defineRoute({
  method: 'GET', action: 'read', resourceType: 'vat_return', readOnly: true,
  schema: ListVatSchema, handler: listVat,
});
