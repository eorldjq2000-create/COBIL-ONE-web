export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { checkModuleEntitlement } from '@/lib/moduleEntitlement';
import { getAdminDb } from '@/lib/firebase-admin';
import { qmsDenied } from '@/lib/qms/qmsPermission';
import { scanAndSendCertificationReminders } from '@/services/qms/certifications/certReminderService';

export async function POST(req: NextRequest) {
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
    { const d = await qmsDenied(authResult.uid, authResult.userData, 'write'); if (d) return d; }

    const body = await req.json().catch(() => ({}));
    const baseDate = body.baseDate || undefined;

    const adminDb = getAdminDb();
    const result = await scanAndSendCertificationReminders(adminDb, company_code, baseDate);

    return NextResponse.json({ success: true, result });
  } catch {
    return NextResponse.json({ error: '기한 알림 발송 중 오류가 발생했습니다.' }, { status: 500 });
  }
}
