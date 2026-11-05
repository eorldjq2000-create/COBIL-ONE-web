export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { checkModuleEntitlement } from '@/lib/moduleEntitlement';
import { getAdminDb } from '@/lib/firebase-admin';
import { qmsDenied } from '@/lib/qms/qmsPermission';
import { calculateCertificationUrgency } from '@/lib/qms/certifications/urgency';
import { transitionCertification, updateCertification } from '@/services/qms/certifications/certRecordService';
import { updateCertSchema, transitionCertSchema } from '@/services/qms/certifications/certValidation';
import { InvalidCertificationTransitionError } from '@/lib/qms/certifications/transitions';
import { AccountingMonthLockedError } from '@/lib/finance/monthLock';
import type { CertificationRecord, CertificationHistory } from '@/lib/qms/certifications/types';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse>;
export async function GET(
  req: NextRequest,
  context: { params: any }
): Promise<NextResponse>;
export async function GET(req: NextRequest, { params }: { params: any }) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }
    const { company_code, role } = authResult.userData;
    if (!company_code) {
      return NextResponse.json({ error: '회사 코드가 누락되었습니다.' }, { status: 401 });
    }

    const entitlement = await checkModuleEntitlement(company_code, 'qms', role);
    if (!entitlement.allowed) {
      return NextResponse.json({ error: entitlement.reason || 'QMS 모듈 권한이 없습니다.' }, { status: 403 });
    }
    { const d = await qmsDenied(authResult.uid, authResult.userData, 'view'); if (d) return d; }

    const { id } = await params;
    const adminDb = getAdminDb();
    const docRef = adminDb.collection('Companies').doc(company_code).collection('qms_certifications').doc(id);
    const snap = await docRef.get();
    if (!snap.exists) {
      return NextResponse.json({ error: '해당 인증 문서를 찾을 수 없습니다.' }, { status: 404 });
    }

    const cert = { id: snap.id, ...snap.data() } as CertificationRecord;
    const historySnap = await docRef.collection('history').orderBy('recorded_at', 'desc').get();
    const history: CertificationHistory[] = historySnap.docs.map((d: any) => ({
      id: d.id,
      ...d.data(),
    }));

    const urgencyInfo = calculateCertificationUrgency(cert.expires, cert.surveillance_dates);

    return NextResponse.json({
      success: true,
      certification: { ...cert, urgencyInfo },
      history,
    });
  } catch {
    return NextResponse.json({ error: '인증 상세 조회 중 오류가 발생했습니다.' }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse>;
export async function PATCH(
  req: NextRequest,
  context: { params: any }
): Promise<NextResponse>;
export async function PATCH(req: NextRequest, { params }: { params: any }) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }
    const { company_code, role, user_name } = authResult.userData;
    if (!company_code) {
      return NextResponse.json({ error: '회사 코드가 누락되었습니다.' }, { status: 401 });
    }

    const entitlement = await checkModuleEntitlement(company_code, 'qms', role);
    if (!entitlement.allowed) {
      return NextResponse.json({ error: entitlement.reason || 'QMS 모듈 권한이 없습니다.' }, { status: 403 });
    }
    { const d = await qmsDenied(authResult.uid, authResult.userData, 'write'); if (d) return d; }

    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const adminDb = getAdminDb();
    const userContext = {
      uid: authResult.uid,
      user_name,
      role,
      branch_uid: typeof authResult.userData.branch_uid === 'string' ? authResult.userData.branch_uid : null,
    };

    if ('next_status' in body) {
      const parsedTrans = transitionCertSchema.safeParse(body);
      if (!parsedTrans.success) {
        return NextResponse.json({ error: '상태 전이 파라미터가 올바르지 않습니다.' }, { status: 400 });
      }
      const updated = await transitionCertification(
        adminDb,
        company_code,
        id,
        parsedTrans.data.next_status,
        parsedTrans.data.reason || '',
        userContext
      );
      return NextResponse.json({ success: true, certification: updated });
    }

    const parsedUpdate = updateCertSchema.safeParse(body);
    if (!parsedUpdate.success) {
      return NextResponse.json({ error: '수정 파라미터가 올바르지 않습니다.' }, { status: 400 });
    }
    const updated = await updateCertification(adminDb, company_code, id, parsedUpdate.data, userContext);
    return NextResponse.json({ success: true, certification: updated });
  } catch (err: unknown) {
    if (err instanceof InvalidCertificationTransitionError || (err as { name?: string })?.name === 'InvalidCertificationTransitionError') {
      return NextResponse.json({ error: '허용되지 않은 상태 전이입니다.', code: 'INVALID_TRANSITION' }, { status: 400 });
    }
    if ((err as { message?: string })?.message === 'CERTIFICATION_NOT_FOUND') {
      return NextResponse.json({ error: '해당 인증 문서를 찾을 수 없습니다.' }, { status: 404 });
    }
    if (err instanceof AccountingMonthLockedError || (err as { code?: string })?.code === 'ACCOUNTING_MONTH_LOCKED') {
      return NextResponse.json({ error: '해당 월은 회계 마감된 달입니다.', code: 'ACCOUNTING_MONTH_LOCKED' }, { status: 409 });
    }
    return NextResponse.json({ error: '인증 수정 중 오류가 발생했습니다.' }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse>;
export async function DELETE(
  req: NextRequest,
  context: { params: any }
): Promise<NextResponse>;
export async function DELETE(req: NextRequest, { params }: { params: any }) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }
    const { company_code, role, user_name } = authResult.userData;
    if (!company_code) {
      return NextResponse.json({ error: '회사 코드가 누락되었습니다.' }, { status: 401 });
    }

    const entitlement = await checkModuleEntitlement(company_code, 'qms', role);
    if (!entitlement.allowed) {
      return NextResponse.json({ error: entitlement.reason || 'QMS 모듈 권한이 없습니다.' }, { status: 403 });
    }
    { const d = await qmsDenied(authResult.uid, authResult.userData, 'write'); if (d) return d; }

    const { id } = await params;
    const adminDb = getAdminDb();
    const updated = await transitionCertification(
      adminDb,
      company_code,
      id,
      'CANCELLED',
      '인증 취소/폐기',
      { uid: authResult.uid, user_name, role, branch_uid: typeof authResult.userData.branch_uid === 'string' ? authResult.userData.branch_uid : null }
    );

    return NextResponse.json({ success: true, certification: updated });
  } catch {
    return NextResponse.json({ error: '인증 삭제 중 오류가 발생했습니다.' }, { status: 500 });
  }
}
