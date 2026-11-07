import { defineRoute } from '@/server/http/defineRoute';
import { formatErrorResponse, HttpError } from '@/server/http/errors';
import { getObjectStore } from '@/server/storage/objectStore';
import { presignUrl } from '@/server/storage/presign';
import { DOWNLOAD_URL_TTL_SEC } from '@/server/files/types';

const download = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'file_object',
  readOnly: true,
  handler: async ctx => {
    const result = await ctx.client.query(
      `SELECT bucket, object_key, mime_type, original_name FROM app.file_object
       WHERE company_id = $1 AND id = $2 AND status = 'AVAILABLE'`,
      [ctx.companyId, ctx.params.id]);
    const file = result.rows[0];
    if (!file) throw new HttpError(404, 'NOT_FOUND', '파일을 찾을 수 없습니다');
    if (process.env.OBJECT_STORE === 'r2') {
      return {
        download_url: presignUrl({
          method: 'GET', bucket: file.bucket, key: file.object_key,
          expiresSec: DOWNLOAD_URL_TTL_SEC, accountId: process.env.R2_ACCOUNT_ID,
          accessKeyId: process.env.R2_ACCESS_KEY_ID || '',
          secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || '',
        }),
        expires_in: DOWNLOAD_URL_TTL_SEC,
      };
    }
    return file;
  },
});

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
): Promise<Response> {
  const params = await context.params;
  const response = await download(req, { params });
  if (response.status !== 200 || process.env.OBJECT_STORE === 'r2') return response;
  try {
    // defineRoute emits JSON; only the local binary response needs this adapter.
    const file = await response.json();
    const data = await getObjectStore().get(file.object_key);
    return new Response(new Uint8Array(data), {
      status: 200,
      headers: {
        'content-type': file.mime_type,
        'content-length': String(data.byteLength),
        'content-disposition': `attachment; filename="${encodeURIComponent(file.original_name)}"`,
      },
    });
  } catch {
    console.error('[files/download] failed');
    return formatErrorResponse(500, 'INTERNAL_SERVER_ERROR', '파일 다운로드 처리 중 오류가 발생했습니다');
  }
}
