import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';
import {
  buildHwpxContentDisposition,
  exportMarkdownToHwpx,
  sanitizeExportFilename,
} from '@/server/documents/kordoc';

const exportRequestSchema = z
  .object({
    markdown: z.string().optional(),
    template: z.string().optional(),
    variables: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
    preset: z.enum(['official', 'report']).optional(),
    filename: z.string().max(255).optional(),
  })
  .refine((data) => Boolean(data.markdown?.trim() || data.template?.trim()), {
    message: '변환할 마크다운 또는 템플릿 본문이 필요합니다',
  });

const exportJsonRoute = defineRoute({
  method: 'POST',
  schema: exportRequestSchema,
  successStatus: 200,
  idempotencyStoreBody: false,
  handler: async (ctx) => {
    const buffer = await exportMarkdownToHwpx(ctx.input.markdown ?? '', {
      preset: ctx.input.preset,
      template: ctx.input.template,
      variables: ctx.input.variables,
    });

    if (buffer.byteLength === 0) {
      throw new HttpError(500, 'EXPORT_FAILED', 'HWPX 문서 생성에 실패했습니다');
    }

    return {
      hwpxBase64: buffer.toString('base64'),
      filename: sanitizeExportFilename(ctx.input.filename),
    };
  },
});

export async function POST(
  req: Request,
  context?: { params?: Promise<Record<string, string>> | Record<string, string> }
): Promise<Response> {
  const res = await exportJsonRoute(req, context);
  if (!res.ok) {
    return res;
  }

  const payload = (await res.json()) as { hwpxBase64: string; filename: string };
  const binary = Buffer.from(payload.hwpxBase64, 'base64');

  return new Response(new Uint8Array(binary), {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.hancom.hwpx',
      'Content-Disposition': buildHwpxContentDisposition(payload.filename),
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
