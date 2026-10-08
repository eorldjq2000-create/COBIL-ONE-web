export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { qmsDenied } from '@/lib/qms/qmsPermission';
import { calculateSpc, type SpcInspectionInput } from '@/lib/qms/spc';
import { validateRange, toKstDateString } from '@/lib/qms/qmsReport';
import { apiError } from '@/lib/apiErrorResponse';

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }
    const { company_code } = authResult.userData;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code missing', code: 'COMPANY_CODE_MISSING' }, { status: 400 });
    }
    const d = await qmsDenied(authResult.uid, authResult.userData, 'view');
    if (d) return d;

    const { searchParams } = new URL(req.url);
    const specId = searchParams.get('specId');
    const itemNoStr = searchParams.get('itemNo');
    const from = searchParams.get('from');
    const to = searchParams.get('to');

    if (!specId) {
      return NextResponse.json({ error: 'specId is required', code: 'INVALID_INPUT' }, { status: 400 });
    }

    if (!itemNoStr || isNaN(Number(itemNoStr))) {
      return NextResponse.json({ error: 'valid itemNo is required', code: 'INVALID_INPUT' }, { status: 400 });
    }
    const itemNo = Number(itemNoStr);

    if (from || to) {
      if (!from || !to) {
        return NextResponse.json({ error: 'Both from and to dates are required', code: 'INVALID_RANGE' }, { status: 400 });
      }
      const rangeCheck = validateRange(from, to);
      if (!rangeCheck.valid) {
        return NextResponse.json({ error: rangeCheck.error, code: 'INVALID_RANGE' }, { status: 400 });
      }
    }

    const adminDb = getAdminDb();
    const coll = adminDb.collection('Companies').doc(company_code).collection('qms_inspection_results');
    const snap = await coll.where('spec_id', '==', specId).limit(201).get();

    const rawDocs: SpcInspectionInput[] = snap.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    }));

    const truncated = snap.docs.length > 200;
    const docsToProcess = rawDocs.slice(0, 200);

    const filteredDocs = docsToProcess.filter((doc) => {
      if (!from || !to) return true;
      const at = (doc.inspected_at || doc.created_at) as string | undefined;
      if (!at) return false;
      const kstDate = toKstDateString(at);
      if (!kstDate) return false;
      return kstDate >= from && kstDate <= to;
    });

    const spcResult = calculateSpc(filteredDocs, itemNo);

    return NextResponse.json({
      success: true,
      points: spcResult.points,
      limits: spcResult.limits,
      spec: spcResult.spec,
      reason: spcResult.reason,
      truncated,
    });
  } catch (error) {
    return apiError(error, '관리도 데이터 조회 중 서버 오류가 발생했습니다.');
  }
}
