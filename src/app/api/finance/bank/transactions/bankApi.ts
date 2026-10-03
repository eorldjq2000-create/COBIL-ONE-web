import { NextRequest, NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { db } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import { checkWritePermission } from '@/utils/permissions';
import { checkViewPermission } from '@/utils/permissions/serverPermissions';

export class BankApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

type VerifyResult = Awaited<ReturnType<typeof verifyUser>>;
export type BankAuth =
  | { ok: true; uid: string; cc: string; userData: NonNullable<VerifyResult['userData']> }
  | { ok: false; res: NextResponse };

const deny = (error: string, status: number): BankAuth => ({ ok: false, res: NextResponse.json({ error }, { status }) });

/** 회사는 토큰에서만 읽는다. view = canViewFinance, write = canWriteFinance(master·admin 은 통과) */
export async function authorize(req: NextRequest, mode: 'view' | 'write'): Promise<BankAuth> {
  const r = await verifyUser(req);
  if (r.error || !r.userData || !r.uid) return deny(r.error || 'Unauthorized', r.status || 401);
  const cc = r.userData.company_code as string | undefined;
  if (!cc) return deny('소속 회사 정보가 누락되었습니다.', 400);
  if (mode === 'view') {
    const ok = await checkViewPermission(r.uid, cc, 'canViewFinance', db, r.userData);
    return ok ? { ok: true, uid: r.uid, cc, userData: r.userData } : deny('재무 열람 권한이 없습니다.', 403);
  }
  const admin = r.userData.role === 'master' || r.userData.role === 'admin';
  const ok = admin || (await checkWritePermission(r.uid, cc, 'canWriteFinance', db));
  return ok ? { ok: true, uid: r.uid, cc, userData: r.userData } : deny('재무 쓰기 권한이 없습니다.', 403);
}

export const companyRef = (cc: string): FirebaseFirestore.DocumentReference => db.collection('Companies').doc(cc);

/** 문서 id 로 쓸 값에 경로 구분자가 섞이지 않게 막는다 */
export function safeId(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.trim() || raw.includes('/') || raw.length > 300) {
    throw new BankApiError(400, 'INVALID_INPUT', '잘못된 ID 입니다.');
  }
  return raw;
}

export function failure(e: unknown): NextResponse {
  if (e instanceof ZodError) {
    return NextResponse.json({ error: e.issues[0]?.message || '잘못된 요청입니다.', code: 'INVALID_INPUT' }, { status: 400 });
  }
  const x = e as { status?: unknown; code?: unknown; message?: string };
  if (typeof x?.status === 'number' && x.status < 500 && typeof x.code === 'string') {
    return NextResponse.json({ error: x.message, code: x.code }, { status: x.status });
  }
  return apiError(e);
}
