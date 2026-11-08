import { defineRoute } from '@/server/http/defineRoute';
import { ediVersionSchema } from '@/server/edi/w4/schemas';
import { confirmEdiDocument } from '@/server/edi/w4/confirm';

export const runtime = 'nodejs';
export const POST = defineRoute({
  method: 'POST',
  resourceType: 'edi_document',
  action: 'approve',
  requireMfa: true,
  schema: ediVersionSchema,
  successStatus: 200,
  handler: confirmEdiDocument,
});
