import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { checkRateLimit } from '@/lib/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  let adminSession;
  try {
    adminSession = await verifyAdmin(request);
  } catch (caught: any) {
    const isForbidden = String(caught).includes('AUTH_FORBIDDEN');
    return createErrorResponse(isForbidden ? '권한이 없습니다.' : '인증에 실패했습니다.', isForbidden ? 403 : 401);
  }

  const rateCheck = await checkRateLimit(`admin_privacy_cert_${adminSession.uid}`, 30, 3600);
  if (!rateCheck.success) {
    return createErrorResponse('요청이 너무 많습니다. 잠시 후 다시 시도해주세요.', 429);
  }

  const { id } = await params;
  if (!id) return createErrorResponse('요청 ID가 필요합니다.', 400);

  try {
    const docSnap = await adminDb.collection('PrivacyRequests').doc(id).get();
    if (!docSnap.exists) {
      return createErrorResponse('개인정보 요구를 찾을 수 없습니다.', 404);
    }

    const reqData = docSnap.data() as {
      company_code: string;
      type: string;
      status: string;
      subject_ref: string;
      received_at: string;
      updated_at?: string;
    };

    if (reqData.type !== 'DELETION') {
      return createErrorResponse('파기 요구(DELETION) 건만 파기 확인서를 발급할 수 있습니다.', 400);
    }

    if (reqData.status !== 'DONE') {
      return createErrorResponse('처리가 완료(DONE)된 건만 파기 확인서를 발급할 수 있습니다.', 400);
    }

    const companySnap = await adminDb.collection('Companies').doc(reqData.company_code).get();
    const compData = (companySnap.data() || {}) as {
      company_name?: string;
      business_number?: string;
      biz_no?: string;
    };

    const certificate_no = `CERT-DEL-${id.slice(0, 8).toUpperCase()}`;
    const issued_at = new Date().toISOString();

    const certificate = {
      certificate_no,
      company_code: reqData.company_code,
      company_name: compData.company_name || reqData.company_code,
      business_number: compData.business_number || compData.biz_no || '-',
      subject_ref: reqData.subject_ref,
      request_type: reqData.type,
      received_at: reqData.received_at,
      completed_at: reqData.updated_at || issued_at,
      destruction_method: '영구 삭제 및 복구 불가능 조치 (개인정보 보호법 제21조)',
      issuer: '주식회사 코빌 개인정보 보호책임자',
      issued_at,
    };

    await logAuditEvent('ISSUE_DESTRUCTION_CERTIFICATE', adminSession, {
      target_id: id,
      company_code: reqData.company_code,
      certificate_no,
    });

    return NextResponse.json({ success: true, certificate });
  } catch {
    return createErrorResponse('파기 확인서 발급에 실패했습니다.', 500);
  }
}
