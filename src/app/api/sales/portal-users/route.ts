import { NextRequest, NextResponse } from 'next/server';
import { authorizePortalAdmin } from './_auth';
import { listPortalUsers } from '@/services/portal/portalUserList';
import { getAdminDb } from '@/lib/firebase-admin';
import { PortalError } from '@/lib/portal/portalEmail';

export async function GET(req: NextRequest): Promise<NextResponse> {
  const authRes = await authorizePortalAdmin(req);
  if (authRes instanceof NextResponse) {
    return authRes;
  }

  const { searchParams } = new URL(req.url);
  const keys = Array.from(searchParams.keys());
  if (keys.some((k) => k !== 'client_id')) {
    return NextResponse.json(
      { error: '허용되지 않은 쿼리 파라미터가 포함되어 있습니다.', code: 'INVALID_QUERY' },
      { status: 400 }
    );
  }

  const clientIds = searchParams.getAll('client_id');
  if (clientIds.length !== 1 || !clientIds[0].trim()) {
    return NextResponse.json(
      { error: 'client_id 파라미터는 필수이며 중복될 수 없습니다.', code: 'INVALID_CLIENT_ID' },
      { status: 400 }
    );
  }

  const clientId = clientIds[0].trim();

  try {
    const db = getAdminDb();
    const role = authRes.userData?.role;
    const canManageSettings = role === 'master' || role === 'admin';
    const result = await listPortalUsers(
      db,
      authRes.company_code,
      clientId,
      Date.now(),
      canManageSettings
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
      { error: '포털 사용자 목록을 불러오는 중 오류가 발생했습니다.', code: 'INTERNAL_ERROR' },
      { status: 500 }
    );
  }
}
