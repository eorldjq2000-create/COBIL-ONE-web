import { z } from 'zod';
import { verifyAccessToken } from '@/server/auth/verifyAccessToken';
import { readFeatureFlags } from '@/server/auth/readFeatureFlags';
import { withReadRequest } from '@/server/db/withReadRequest';
import { formatErrorResponse, HttpError } from '@/server/http/errors';

export const runtime = 'nodejs';

export async function GET(req: Request): Promise<Response> {
  const authorization = req.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) return formatErrorResponse(401, 'UNAUTHORIZED', '인증이 필요합니다');
  let user;
  try { user = await verifyAccessToken(authorization.slice(7).trim()); }
  catch { return formatErrorResponse(401, 'UNAUTHORIZED', '인증이 필요합니다'); }
  const company = z.uuid().safeParse(req.headers.get('x-company-id'));
  const branch = z.uuid().nullable().safeParse(req.headers.get('x-branch-id'));
  if (!company.success || !branch.success || new URL(req.url).search) return formatErrorResponse(400, 'VALIDATION_ERROR', '회사·지점 입력값을 확인하세요');
  try {
    const result = await withReadRequest({ user_id: user.id, companyId: company.data, branchId: branch.data },
      client => readFeatureFlags(client, company.data));
    return Response.json(result, { headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
  } catch (error) {
    if (error instanceof HttpError) return formatErrorResponse(error.status, error.code, error.message);
    if ((error as { code?: string })?.code === '42501') return formatErrorResponse(403, 'FORBIDDEN', '회사·지점 접근 권한이 없습니다');
    return formatErrorResponse(503, 'FLAGS_UNAVAILABLE', '기능 설정을 확인할 수 없습니다');
  }
}
