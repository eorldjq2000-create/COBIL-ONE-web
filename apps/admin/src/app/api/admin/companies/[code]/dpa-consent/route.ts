import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse } from '@/lib/auth/verifyAdmin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ code: string }> }
) {
  try {
    await verifyAdmin(request);
  } catch (caught: any) {
    const isForbidden = String(caught).includes('AUTH_FORBIDDEN');
    return createErrorResponse(isForbidden ? '권한이 없습니다.' : '인증에 실패했습니다.', isForbidden ? 403 : 401);
  }

  const { code } = await params;
  if (!code) return createErrorResponse('고객사 코드가 필요합니다.', 400);

  try {
    const docSnap = await adminDb.collection('Companies').doc(code).get();
    if (!docSnap.exists) {
      return createErrorResponse('고객사를 찾을 수 없습니다.', 404);
    }

    const data = docSnap.data() || {};
    let dpa_agreed_at_str: string | null = null;
    if (data.dpa_agreed_at) {
      if (typeof data.dpa_agreed_at.toDate === 'function') {
        dpa_agreed_at_str = data.dpa_agreed_at.toDate().toISOString();
      } else if (typeof data.dpa_agreed_at === 'string') {
        dpa_agreed_at_str = data.dpa_agreed_at;
      } else if (data.dpa_agreed_at instanceof Date) {
        dpa_agreed_at_str = data.dpa_agreed_at.toISOString();
      }
    }

    return NextResponse.json({
      success: true,
      consent: {
        company_code: code,
        company_name: data.company_name || code,
        business_number: data.business_number || data.biz_no || '-',
        dpa_agreed_at: dpa_agreed_at_str,
        dpa_version: data.dpa_version || null,
        master_uid: data.master_uid || null,
      },
    });
  } catch {
    return createErrorResponse('DPA 동의 이력 조회에 실패했습니다.', 500);
  }
}
