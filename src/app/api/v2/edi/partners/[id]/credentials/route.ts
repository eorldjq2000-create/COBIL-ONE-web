import { defineRoute } from '@/server/http/defineRoute';
import { credentialsSchema } from '@/server/edi/w4/schemas';
import { setCredentials } from '@/server/edi/w4/credentials';

export const runtime = 'nodejs';
export const POST = defineRoute({
  method: 'POST',
  resourceType: 'edi_partner',
  action: 'update',
  requireMfa: true,
  schema: credentialsSchema,
  successStatus: 200,
  handler: setCredentials,
});
