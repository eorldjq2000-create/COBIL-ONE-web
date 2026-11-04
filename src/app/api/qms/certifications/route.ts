export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { checkModuleEntitlement } from '@/lib/moduleEntitlement';
import { getAdminDb } from '@/lib/firebase-admin';
import { qmsDenied } from '@/lib/qms/qmsPermission';
import { filterCertificationsByBranch } from '@/lib/qms/certifications/branchFilter';
import { calculateCertificationUrgency } from '@/lib/qms/certifications/urgency';
import { createCertSchema } from '@/services/qms/certifications/certValidation';
import { createCertification } from '@/services/qms/certifications/certRecordService';
import { AccountingMonthLockedError } from '@/lib/finance/monthLock';
import type { CertificationRecord } from '@/lib/qms/certifications/types';

export async function GET(req: NextRequest) {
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

    const adminDb = getAdminDb();
    const collRef = adminDb.collection('Companies').doc(company_code).collection('qms_certifications');
    const snapshot = await collRef.get();

    const rawList: CertificationRecord[] = snapshot.docs.map((doc: any) => ({
      id: doc.id,
      ...doc.data(),
    }));

    const branchScoped = filterCertificationsByBranch(rawList, authResult.userData);

    const statusParam = req.nextUrl.searchParams.get('status');
    const typeParam = req.nextUrl.searchParams.get('type');
    const searchParam = req.nextUrl.searchParams.get('search')?.toLowerCase().trim();

    let filtered = branchScoped;
    if (statusParam && statusParam !== 'ALL') {
      filtered = filtered.filter((c) => c.status === statusParam);
    }
    if (typeParam && typeParam !== 'ALL') {
      filtered = filtered.filter((c) => c.type === typeParam);
    }
    if (searchParam) {
      filtered = filtered.filter(
        (c) =>
          c.name.toLowerCase().includes(searchParam) ||
          c.cert_no.toLowerCase().includes(searchParam) ||
          c.body.toLowerCase().includes(searchParam)
      );
    }

    const certifications = filtered.map((cert) => ({
      ...cert,
      urgencyInfo: calculateCertificationUrgency(cert.expires, cert.surveillance_dates),
    }));

    certifications.sort((a, b) => {
      const timeA = new Date(a.expires).getTime() || 0;
      const timeB = new Date(b.expires).getTime() || 0;
      return timeA - timeB;
    });

    return NextResponse.json({ success: true, certifications });
  } catch {
    return NextResponse.json({ error: '인증 목록 조회 중 오류가 발생했습니다.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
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

    const body = await req.json().catch(() => null);
    const parsed = createCertSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: '입력 파라미터가 올바르지 않습니다.', details: parsed.error.format() }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const cert = await createCertification(adminDb, company_code, parsed.data, {
      uid: authResult.uid,
      user_name,
      role,
      branch_uid: typeof authResult.userData.branch_uid === 'string' ? authResult.userData.branch_uid : null,
    });

    return NextResponse.json({ success: true, certification: cert }, { status: 201 });
  } catch (err: unknown) {
    if (err instanceof AccountingMonthLockedError || (err as { code?: string })?.code === 'ACCOUNTING_MONTH_LOCKED') {
      return NextResponse.json({ error: '해당 월은 회계 마감된 달입니다.', code: 'ACCOUNTING_MONTH_LOCKED' }, { status: 409 });
    }
    return NextResponse.json({ error: '인증 등록 중 오류가 발생했습니다.' }, { status: 500 });
  }
}
