import { NextResponse, type NextRequest } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';
import { taxProviderMode } from '@/lib/finance/taxInvoice/issueFlow/providerGate.server';

export const dynamic = 'force-dynamic';

/** 자동 발행 연결 여부 — 화면에는 불리언만 내보낸다(키·모드 원문 비공개) */
export async function GET(req: NextRequest) {
  const auth = await verifyUser(req);
  if (auth.status !== 200 || !auth.uid || !auth.userData?.company_code) {
    return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status !== 200 ? auth.status : 401 });
  }
  try {
    const mode = await taxProviderMode(getAdminDb());
    return NextResponse.json({ configured: mode !== null, testMode: mode !== null && mode !== 'live' });
  } catch (caught: unknown) {
    return apiError(caught, '자동 발행 연결 상태 조회 중 오류가 발생했습니다.');
  }
}
