import { NextRequest, NextResponse } from 'next/server';
import { authorizePortalAdmin } from '@/app/api/sales/portal-users/_auth';
import { resendInvite } from '@/services/portal/portalInviteOps';
import { getAdminDb } from '@/lib/firebase-admin';
import { PortalError } from '@/lib/portal/portalEmail';
import { validatePortalPathId } from '@/lib/portal/portalQuery';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ inviteId: string }> | { inviteId: string } }
): Promise<NextResponse> {
  const idempotencyKey =
    req.headers.get('idempotency-key') || req.headers.get('Idempotency-Key');
  if (!idempotencyKey || !idempotencyKey.trim()) {
    return NextResponse.json(
      { error: 'Idempotency-Key 헤더는 필수입니다.', code: 'INVALID_HEADER' },
      { status: 400 }
    );
  }

  const authRes = await authorizePortalAdmin(req);
  if (authRes instanceof NextResponse) {
    return authRes;
  }

  const { inviteId } = await Promise.resolve(context.params);
  if (!validatePortalPathId(inviteId)) {
    return NextResponse.json(
      { error: '초대를 찾을 수 없습니다.', code: 'NOT_FOUND' },
      { status: 404 }
    );
  }

  const { searchParams } = new URL(req.url);
  if (Array.from(searchParams.keys()).length > 0) {
    return NextResponse.json(
      { error: '쿼리 파라미터는 허용되지 않습니다.', code: 'INVALID_QUERY' },
      { status: 400 }
    );
  }

  const text = await req.text();
  if (text.trim().length > 0) {
    try {
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === 'object' && Object.keys(parsed).length > 0) {
        return NextResponse.json(
          { error: '허용되지 않은 본문 필드입니다.', code: 'INVALID_INPUT' },
          { status: 400 }
        );
      }
    } catch {
      return NextResponse.json(
        { error: '잘못된 JSON 본문입니다.', code: 'INVALID_JSON' },
        { status: 400 }
      );
    }
  }

  try {
    const db = getAdminDb();
    const result = await resendInvite(
      db,
      authRes,
      inviteId,
      idempotencyKey.trim(),
      Date.now()
    );
    return NextResponse.json(result, { status: 200 });
  } catch (cause: unknown) {
    if (cause instanceof PortalError) {
      return NextResponse.json(
        { error: cause.message, code: cause.code },
        { status: cause.status }
      );
    }
    return NextResponse.json(
      { error: '초대 재발송 중 오류가 발생했습니다.', code: 'INTERNAL_ERROR' },
      { status: 500 }
    );
  }
}
