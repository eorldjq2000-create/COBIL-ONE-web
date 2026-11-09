import { defineRoute } from '@/server/http/defineRoute';
import { ediVersionSchema } from '@/server/edi/w4/schemas';
import { validateEdiDocument } from '@/server/edi/w4/validate';

export const runtime = 'nodejs';
export const POST = defineRoute({
  method: 'POST',
  resourceType: 'edi_document',
  action: 'update',
  requireMfa: false,
  schema: ediVersionSchema,
  successStatus: 200,
  handler: validateEdiDocument,
});
