import { defineRoute } from '@/server/http/defineRoute';
import { formatErrorResponse } from '@/server/http/errors';
import {
  linesSchema, resolveDocument, validDocumentId, versionSchema,
} from '@/server/documents/shared';
import { replaceDocumentLines, type ReplaceInput } from '@/server/documents/write';

export async function PUT(
  req: Request,
  context: { params: Promise<{ doc: string; id: string }> }
) {
  const { doc, id } = await context.params;
  const resolved = resolveDocument(doc);
  if (!resolved) return formatErrorResponse(404, 'DOCUMENT_NOT_FOUND', '등록되지 않은 문서입니다');
  if (!validDocumentId(id)) return formatErrorResponse(404, 'NOT_FOUND', '문서를 찾을 수 없습니다');
  const { document, header } = resolved;
  if (header.readOnly) return formatErrorResponse(405, 'READ_ONLY_RESOURCE', '읽기 전용 자원입니다');
  return defineRoute<ReplaceInput>({
    method: 'PUT', action: 'update', resourceType: header.resourceType,
    schema: versionSchema.extend({ lines: linesSchema(document) }).strict(),
    handler: (ctx) => replaceDocumentLines(ctx, document, header, id),
  })(req, context);
}
