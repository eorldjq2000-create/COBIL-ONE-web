import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { authorizePortalAdmin } from '../_auth';
import { createPortalInvite } from '@/services/portal/portalInvite';
import { getAdminDb, getAdminApp } from '@/lib/firebase-admin';
import { getAuth } from 'firebase-admin/auth';
import { PortalError } from '@/lib/portal/portalEmail';

const InviteBodySchema = z
  .object({
    client_id: z.string().min(1),
    email: z.string().min(1),
    name: z.string().min(1).max(40),
  })
  .strict();

export async function POST(req: NextRequest): Promise<NextResponse> {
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

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json(
      { error: '잘못된 JSON 본문입니다.', code: 'INVALID_JSON' },
      { status: 400 }
    );
  }

  const parseRes = InviteBodySchema.safeParse(rawBody);
  if (!parseRes.success) {
    return NextResponse.json(
      { error: '입력값이 올바르지 않습니다.', code: 'INVALID_INPUT' },
      { status: 400 }
    );
  }

  try {
    const db = getAdminDb();
    const adminAuth = getAuth(getAdminApp());
    const result = await createPortalInvite(
      db,
      authRes,
      adminAuth,
      parseRes.data,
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
      { error: '초대 생성 중 서버 오류가 발생했습니다.', code: 'INTERNAL_ERROR' },
      { status: 500 }
    );
  }
}
