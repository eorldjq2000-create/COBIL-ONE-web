import { defineRoute } from '@/server/http/defineRoute';
import { receiveSchema } from '@/server/edi/w4/schemas';
import { receiveEdiDocument } from '@/server/edi/w4/receive';

export const runtime = 'nodejs';
export const POST = defineRoute({
  method: 'POST',
  resourceType: 'edi_document',
  action: 'create',
  requireMfa: false,
  schema: receiveSchema,
  successStatus: 201,
  handler: receiveEdiDocument,
});
