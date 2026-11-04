import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { checkViewPermission } from '@/utils/permissions/serverPermissions';
import { getMrpRun } from '@/lib/mrp/mrpRunStore';

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const userCompanyCode = authResult.userData.company_code;

    if (!userCompanyCode) {
      return NextResponse.json({ error: '소속 회사 정보가 누락되었습니다.' }, { status: 403 });
    }

    const uid = authResult.uid || (authResult.userData && authResult.userData.uid) || '';
    const callerRole = authResult.userData.role as string | undefined;
    const isMasterOrAdmin = callerRole === 'master' || callerRole === 'admin';
    const canView =
      isMasterOrAdmin ||
      (await checkViewPermission(uid, userCompanyCode, 'canViewProduction', db, authResult.userData));
    if (!canView) {
      return NextResponse.json({ error: '생산/MRP 조회 권한이 없습니다. (권한: canViewProduction)' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const runId = searchParams.get('runId');

    if (runId) {
      const run = await getMrpRun(db, userCompanyCode, runId);
      if (!run) {
        return NextResponse.json({ error: '해당 실행 이력을 찾을 수 없습니다.' }, { status: 404 });
      }
      return NextResponse.json({ success: true, run });
    }

    const snap = await db
      .collection('Companies')
      .doc(userCompanyCode)
      .collection('MrpRuns')
      .orderBy('createdAt', 'desc')
      .limit(20)
      .get();

    const runs = snap.docs.map((doc: any) => {
      const data = doc.data();
      const materials = Array.isArray(data.materials) ? data.materials : [];
      const unassignedVendorCount = materials.filter(
        (m: any) => !m.preferredVendorId || m.vendorStatus === '거래처 미지정'
      ).length;

      let createdTimestamp = data['createdAt'];
      if (createdTimestamp && typeof createdTimestamp.toDate === 'function') {
        createdTimestamp = createdTimestamp.toDate().toISOString();
      }

      return {
        runId: doc.id,
        productId: data.productId,
        qty: data.qty,
        dueDate: data.dueDate,
        totalEstimatedCost: data.totalEstimatedCost,
        unassignedVendorCount,
        ['createdAt']: createdTimestamp,
      };
    });

    return NextResponse.json({ success: true, runs });
  } catch (error: any) {
    return apiError(error);
  }
}
