import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { HttpError, formatErrorResponse } from '@/server/http/errors';
import { MAX_KORDOC_BYTES, parseKoreanDocument } from '@/server/documents/kordoc';

const parseRequestSchema = z.object({
  fileBase64: z.string().min(1, '파일 데이터가 필요합니다'),
  filename: z.string().max(255).optional(),
});

const parseJsonRoute = defineRoute({
  method: 'POST',
  schema: parseRequestSchema,
  successStatus: 200,
  idempotencyStoreBody: false,
  handler: async (ctx) => {
    let buffer: Buffer;
    try {
      buffer = Buffer.from(ctx.input.fileBase64, 'base64');
    } catch {
      throw new HttpError(400, 'INVALID_BASE64', '올바른 Base64 파일 데이터가 아닙니다');
    }

    if (buffer.byteLength > MAX_KORDOC_BYTES) {
      throw new HttpError(413, 'FILE_TOO_LARGE', '파일 크기는 20MB를 초과할 수 없습니다');
    }

    const result = await parseKoreanDocument(buffer, {
      filename: ctx.input.filename,
    });

    if (!result.success) {
      const status = result.code === 'FILE_TOO_LARGE' ? 413 : 400;
      throw new HttpError(status, result.code, result.message);
    }

    return {
      success: true,
      fileType: result.fileType,
      markdown: result.markdown,
      blocks: result.blocks,
      metadata: result.metadata ?? null,
      warnings: result.warnings ?? [],
    };
  },
});

export async function POST(
  req: Request,
  context?: { params?: Promise<Record<string, string>> | Record<string, string> }
): Promise<Response> {
  const authHeader = req.headers.get('authorization');
  const contentType = req.headers.get('content-type') || '';

  if (authHeader?.startsWith('Bearer ') && contentType.includes('multipart/form-data')) {
    let formData: FormData;
    try {
      formData = await req.formData();
    } catch {
      return formatErrorResponse(400, 'INVALID_MULTIPART', '올바른 multipart/form-data 요청이 아닙니다');
    }

    const fileEntry = formData.get('file');
    if (!(fileEntry instanceof Blob)) {
      return formatErrorResponse(400, 'FILE_REQUIRED', '업로드할 HWP 또는 HWPX 파일이 필요합니다');
    }
    if (fileEntry.size > MAX_KORDOC_BYTES) {
      return formatErrorResponse(413, 'FILE_TOO_LARGE', '파일 크기는 20MB를 초과할 수 없습니다');
    }

    const arrayBuffer = await fileEntry.arrayBuffer();
    const filenameEntry = formData.get('filename');
    const filename =
      fileEntry instanceof File && fileEntry.name
        ? fileEntry.name
        : typeof filenameEntry === 'string' && filenameEntry.trim()
          ? filenameEntry.trim()
          : undefined;

    const forwardedHeaders = new Headers(req.headers);
    forwardedHeaders.delete('content-length');
    forwardedHeaders.set('content-type', 'application/json');

    const forwardedReq = new Request(req.url, {
      method: 'POST',
      headers: forwardedHeaders,
      body: JSON.stringify({
        fileBase64: Buffer.from(arrayBuffer).toString('base64'),
        filename,
      }),
    });
    return parseJsonRoute(forwardedReq, context);
  }

  return parseJsonRoute(req, context);
}
