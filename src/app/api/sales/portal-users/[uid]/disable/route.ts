import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { authorizePortalAdmin } from '@/app/api/sales/portal-users/_auth';
import { disablePortalUser } from '@/services/portal/portalUserDisable';
import { getAdminDb, getAdminApp } from '@/lib/firebase-admin';
import { getAuth } from 'firebase-admin/auth';
import { PortalError } from '@/lib/portal/portalEmail';
import { validatePortalPathId } from '@/lib/portal/portalQuery';

const DisableBodySchema = z
  .object({
    reason: z.string().min(1).max(200),
  })
  .strict();

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ uid: string }> | { uid: string } }
): Promise<NextResponse> {
  const authRes = await authorizePortalAdmin(req);
  if (authRes instanceof NextResponse) {
    return authRes;
  }

  const { uid } = await Promise.resolve(context.params);
  if (!validatePortalPathId(uid)) {
    return NextResponse.json(
      { error: '포털 사용자를 찾을 수 없습니다.', code: 'NOT_FOUND' },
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

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json(
      { error: '잘못된 JSON 본문입니다.', code: 'INVALID_JSON' },
      { status: 400 }
    );
  }

  const parseRes = DisableBodySchema.safeParse(rawBody);
  if (!parseRes.success) {
    return NextResponse.json(
      { error: '사유를 1자 이상 200자 이하로 입력해야 합니다.', code: 'INVALID_INPUT' },
      { status: 400 }
    );
  }

  try {
    const db = getAdminDb();
    const adminAuth = getAuth(getAdminApp());
    const result = await disablePortalUser(
      db,
      adminAuth,
      authRes,
      uid,
      parseRes.data,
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
      { error: '포털 계정 사용 중지 처리 중 오류가 발생했습니다.', code: 'INTERNAL_ERROR' },
      { status: 500 }
    );
  }
}
