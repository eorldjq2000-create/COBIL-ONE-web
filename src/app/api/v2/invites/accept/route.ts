import { verifyAccessToken } from '@/server/auth/verifyAccessToken';
import { formatErrorResponse } from '@/server/http/errors';
import { acceptInviteSchema, inviteIdentitySchema } from '@/server/invites/schema';
import { acceptInvite } from '@/server/invites/service';

export const runtime = 'nodejs';

export async function POST(req: Request): Promise<Response> {
  const authorization = req.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) {
    return formatErrorResponse(401, 'UNAUTHORIZED', '인증 토큰이 필요합니다');
  }
  let authUser;
  try {
    authUser = await verifyAccessToken(authorization.slice(7).trim());
  } catch {
    return formatErrorResponse(401, 'UNAUTHORIZED', '유효하지 않거나 만료된 토큰입니다');
  }
  const identity = inviteIdentitySchema.safeParse({ id: authUser.id, email: authUser.payload.email });
  if (!identity.success) {
    return formatErrorResponse(400, 'VALIDATION_ERROR', '인증 정보에 유효한 사용자와 이메일이 필요합니다');
  }
  let rawInput: unknown;
  try {
    rawInput = await req.json();
  } catch {
    return formatErrorResponse(400, 'INVALID_JSON', '요청 본문이 올바른 JSON 형식이 아닙니다');
  }
  const parsed = acceptInviteSchema.safeParse(rawInput);
  if (!parsed.success) {
    return formatErrorResponse(400, 'VALIDATION_ERROR', '초대 수락 입력값이 올바르지 않습니다');
  }
  try {
    const result = await acceptInvite(parsed.data, identity.data);
    if (!result.ok) return formatErrorResponse(400, 'INVITE_INVALID', '유효하지 않은 초대입니다');
    return Response.json(result, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return formatErrorResponse(500, 'INTERNAL_SERVER_ERROR', '서버 내부 오류가 발생했습니다');
  }
}
