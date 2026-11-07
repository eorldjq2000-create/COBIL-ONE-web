import { uploadLocalFile } from '@/server/files/uploadService';
import { formatErrorResponse, HttpError } from '@/server/http/errors';

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ token: string }> }
): Promise<Response> {
  if (process.env.OBJECT_STORE === 'r2') {
    return formatErrorResponse(404, 'NOT_FOUND', '로컬 업로드 엔드포인트를 지원하지 않습니다');
  }
  try {
    const { token } = await params;
    return Response.json(await uploadLocalFile(req, token));
  } catch (error) {
    if (error instanceof HttpError) {
      return formatErrorResponse(error.status, error.code, '업로드 요청을 처리할 수 없습니다');
    }
    console.error('[files/upload] failed');
    return formatErrorResponse(500, 'INTERNAL_SERVER_ERROR', '업로드 처리 중 오류가 발생했습니다');
  }
}
