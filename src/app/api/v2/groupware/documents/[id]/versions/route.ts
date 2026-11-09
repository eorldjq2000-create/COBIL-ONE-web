import { defineRoute } from '@/server/http/defineRoute';
import { DocumentVersionCreateSchema } from '@/server/groupware/w4/schemas';
import { createDocumentVersion } from '@/server/groupware/w4/documents';

export const POST = defineRoute({
  method: 'POST',
  schema: DocumentVersionCreateSchema,
  action: 'create',
  resourceType: 'doc_version',
  successStatus: 201,
  handler: async (ctx) => {
    const { client, companyId, memberId, params, input } = ctx;
    const documentId = params.id;
    return await createDocumentVersion(
      client,
      companyId,
      memberId,
      documentId,
      input
    );
  },
});
