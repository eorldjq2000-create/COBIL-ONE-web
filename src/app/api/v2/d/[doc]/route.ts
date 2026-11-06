import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { formatErrorResponse } from '@/server/http/errors';
import { linesSchema, resolveDocument } from '@/server/documents/shared';
import { createDocument, type CreateInput } from '@/server/documents/write';

export async function POST(
  req: Request,
  context: { params: Promise<{ doc: string }> }
) {
  const { doc } = await context.params;
  const resolved = resolveDocument(doc);
  if (!resolved) return formatErrorResponse(404, 'DOCUMENT_NOT_FOUND', '등록되지 않은 문서입니다');
  const { document, header } = resolved;
  if (header.readOnly) return formatErrorResponse(405, 'READ_ONLY_RESOURCE', '읽기 전용 자원입니다');
  return defineRoute<CreateInput>({
    method: 'POST', action: 'create', resourceType: header.resourceType,
    successStatus: 201,
    schema: z.object({ header: header.createSchema.strict(), lines: linesSchema(document) }).strict(),
    handler: (ctx) => createDocument(ctx, document, header),
  })(req, context);
}
