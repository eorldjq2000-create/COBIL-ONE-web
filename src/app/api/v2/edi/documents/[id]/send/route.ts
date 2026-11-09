import { defineRoute } from '@/server/http/defineRoute';
import { ediVersionSchema } from '@/server/edi/w4/schemas';
import { sendEdiDocument } from '@/server/edi/w4/send';

export const runtime = 'nodejs';
export const POST = defineRoute({
  method: 'POST',
  resourceType: 'edi_document',
  action: 'approve',
  requireMfa: true,
  schema: ediVersionSchema,
  successStatus: 200,
  handler: sendEdiDocument,
});
