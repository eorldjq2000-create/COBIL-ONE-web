import { defineRoute } from '@/server/http/defineRoute';
import { ackSchema } from '@/server/edi/w4/schemas';
import { acknowledgeEdiDocument } from '@/server/edi/w4/ack';

export const runtime = 'nodejs';
export const POST = defineRoute({
  method: 'POST',
  resourceType: 'edi_document',
  action: 'update',
  requireMfa: true,
  schema: ackSchema,
  successStatus: 200,
  handler: acknowledgeEdiDocument,
});
