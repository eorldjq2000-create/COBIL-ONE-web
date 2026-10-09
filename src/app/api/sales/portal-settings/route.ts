import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { authorizePortalAdmin } from '../portal-users/_auth';
import { getAdminDb } from '@/lib/firebase-admin';

const PortalSettingsSchema = z
  .object({
    show_ledger: z.boolean(),
  })
  .strict();

export async function PUT(req: NextRequest): Promise<NextResponse> {
  const authRes = await authorizePortalAdmin(req);
  if (authRes instanceof NextResponse) {
    return authRes;
  }

  const role = authRes.userData?.role;
  if (role !== 'master' && role !== 'admin') {
    return NextResponse.json(
      { error: '대표 또는 관리자만 변경할 수 있습니다.', code: 'PORTAL_SETTINGS_FORBIDDEN' },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(req.url);
  if (searchParams.has('company_code') || Array.from(searchParams.keys()).length > 0) {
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

  if (rawBody && typeof rawBody === 'object' && 'company_code' in rawBody) {
    return NextResponse.json(
      { error: 'company_code 필드는 허용되지 않습니다.', code: 'INVALID_INPUT' },
      { status: 400 }
    );
  }

  const parseRes = PortalSettingsSchema.safeParse(rawBody);
  if (!parseRes.success) {
    return NextResponse.json(
      { error: '입력값이 올바르지 않습니다.', code: 'INVALID_INPUT' },
      { status: 400 }
    );
  }

  try {
    const db = getAdminDb();
    await db.collection('Companies').doc(authRes.company_code).set(
      { portal_settings: { show_ledger: parseRes.data.show_ledger } },
      { merge: true }
    );
    return NextResponse.json(
      { success: true, show_ledger: parseRes.data.show_ledger },
      { status: 200 }
    );
  } catch {
    return NextResponse.json(
      { error: '설정 저장 중 오류가 발생했습니다.', code: 'INTERNAL_ERROR' },
      { status: 500 }
    );
  }
}
