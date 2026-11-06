import { defineRoute } from '@/server/http/defineRoute';
import { formatErrorResponse } from '@/server/http/errors';
import { confirmDocument } from '@/server/documents/confirm';
import { resolveDocument, validDocumentId, versionSchema } from '@/server/documents/shared';

export async function POST(
  req: Request,
  context: { params: Promise<{ doc: string; id: string }> }
) {
  const { doc, id } = await context.params;
  const resolved = resolveDocument(doc);
  if (!resolved) return formatErrorResponse(404, 'DOCUMENT_NOT_FOUND', '등록되지 않은 문서입니다');
  if (!validDocumentId(id)) return formatErrorResponse(404, 'NOT_FOUND', '문서를 찾을 수 없습니다');
  const { document, header } = resolved;
  if (header.readOnly) return formatErrorResponse(405, 'READ_ONLY_RESOURCE', '읽기 전용 자원입니다');
  return defineRoute({
    method: 'POST', action: 'approve', resourceType: header.resourceType,
    successStatus: 200, schema: versionSchema,
    handler: (ctx) => confirmDocument(ctx, document, header, id),
  })(req, context);
}
