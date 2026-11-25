import { formatErrorResponse, HttpError, httpErrorResponse } from '@/server/http/errors';
import { acceptInviteSchema } from '@/server/invites/schema';
import { acceptInvite } from '@/server/invites/service';
import { applyDefaultMemberPermissions } from '@/server/members/defaultPermissions';
import { requireOnboardingIdentity } from '@/server/onboarding/bootstrap';

export const runtime = 'nodejs';

export async function POST(req: Request): Promise<Response> {
  let identity;
  try {
    identity = await requireOnboardingIdentity(req);
  } catch (error) {
    if (error instanceof HttpError) return httpErrorResponse(error);
    return formatErrorResponse(503, 'AUTH_PROVIDER_UNAVAILABLE', '인증 상태를 확인할 수 없습니다');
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
    const result = await acceptInvite(parsed.data, identity);
    if (!result.ok) return formatErrorResponse(400, 'INVITE_INVALID', '유효하지 않은 초대입니다');
    await applyDefaultMemberPermissions(result.company_id, result.member_id);
    return Response.json(result, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return formatErrorResponse(500, 'INTERNAL_SERVER_ERROR', '서버 내부 오류가 발생했습니다');
  }
}
