import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { apiError } from '@/lib/apiErrorResponse';
import { checkWritePermission } from '@/utils/permissions/serverPermissions';
import { docBranchUid } from '@/lib/branch/docBranch';

export async function POST(request: NextRequest) {
  const authResult = await verifyUser(request);
  if (authResult.error) {
    return NextResponse.json({ error: authResult.error }, { status: authResult.status || 401 });
  }
  if (!authResult.uid || !authResult.userData?.company_code) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const company_code = authResult.userData.company_code;
  const uid = authResult.uid;

  const adminDb = getAdminDb();

  const isMasterOrAdmin = authResult.userData.role === 'master' || authResult.userData.role === 'admin';
  let canWrite = isMasterOrAdmin;
  if (!canWrite) {
    if (authResult.userData.role === 'viewer') {
      canWrite = false;
    } else {
      try {
        canWrite = await checkWritePermission(uid, company_code, 'canWriteProduction', adminDb);
      } catch {
        return NextResponse.json({ error: '권한 확인 실패' }, { status: 403 });
      }
    }
  }
  if (!canWrite) {
    return NextResponse.json({ error: '공정 실적 관리 권한이 없습니다.' }, { status: 403 });
  }

  try {
    const { stepId, moveQty, goodQty, reworkQty, scrapQty, workerName, memo } = await request.json();

    const gQty = typeof goodQty === 'number' ? goodQty : (typeof moveQty === 'number' ? moveQty : 0);
    const rQty = typeof reworkQty === 'number' ? reworkQty : 0;
    const sQty = typeof scrapQty === 'number' ? scrapQty : 0;
    const totalProcessed = gQty + rQty + sQty;

    if (!stepId || totalProcessed <= 0) {
      return NextResponse.json({ error: '유효한 stepId와 실적 수량(양품/재작업/폐기)을 입력하세요.' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const stepRef = adminDb.collection('Companies').doc(company_code).collection('Production_Routings').doc(stepId);
    const logsRef = adminDb.collection('Companies').doc(company_code).collection('Production_WorkLogs').doc();

    interface ProductionRoutingStep {
      totalQty?: number;
      completedQty?: number;
      reworkQty?: number;
      scrapQty?: number;
      status?: string;
      stationName?: string;
      item?: string;
      branch_uid?: unknown;
      [key: string]: unknown;
    }

    await adminDb.runTransaction(async (transaction) => {
      const stepDoc = await transaction.get(stepRef);
      if (!stepDoc.exists) {
        throw new Error('해당 공정 단계를 찾을 수 없습니다.');
      }

      const data = stepDoc.data() as ProductionRoutingStep | undefined;
      const totalQty = data?.totalQty || 0;
      const prevCompleted = data?.completedQty || 0;
      const prevRework = data?.reworkQty || 0;
      const prevScrap = data?.scrapQty || 0;

      const remaining = totalQty - prevCompleted - prevScrap;

      if (gQty + sQty > remaining) {
        throw new Error(`완료/폐기 수량 합계(${gQty + sQty}개)가 잔여 공정 수량(${remaining}개)을 초과할 수 없습니다.`);
      }

      const nextCompleted = prevCompleted + gQty;
      const nextRework = prevRework + rQty;
      const nextScrap = prevScrap + sQty;
      const nextStatus = (nextCompleted + nextScrap) >= totalQty ? 'COMPLETED' : 'IN_PROGRESS';

      // 공정 수율(Yield Rate) = (양품 수량 / (양품 + 폐기)) * 100
      const totalDefinitive = nextCompleted + nextScrap;
      const yieldRate = totalDefinitive > 0 ? Math.round((nextCompleted / totalDefinitive) * 1000) / 10 : 100;

      transaction.update(stepRef, {
        completedQty: nextCompleted,
        reworkQty: nextRework,
        scrapQty: nextScrap,
        yieldRate,
        status: nextStatus,
        lastWorker: workerName || authResult.userData.name || '작업자',
        updated_at: FieldValue.serverTimestamp()
      });

      transaction.set(logsRef, {
        routing_step_id: stepId,
        station_name: data?.stationName || '',
        item: data?.item || '',
        good_qty: gQty,
        rework_qty: rQty,
        scrap_qty: sQty,
        worker_name: workerName || authResult.userData.name || '작업자',
        memo: memo || '',
        created_at: FieldValue.serverTimestamp(),
        created_by: authResult.uid
      });

      // 공정 폐기(Scrap) 발생 시 품질 하자 클레임(QualityClaims) 자동 연동
      if (sQty > 0) {
        const claimRef = adminDb.collection('Companies').doc(company_code).collection('QualityClaims').doc();
        transaction.set(claimRef, {
          claim_no: `QC-ROUTING-${Date.now()}`,
          claim_type: 'INTERNAL_DEFECT',
          item_name: data?.item || '공정 부품',
          defect_qty: sQty,
          station_name: data?.stationName || '가공/조립',
          status: 'SUBMITTED',
          severity: sQty >= 5 ? 'HIGH' : 'MEDIUM',
          defect_reason: memo || '제조 공정 중 불량 폐기 판정',
          reported_by: workerName || authResult.userData.name || '작업자',
          created_at: FieldValue.serverTimestamp(),
          updated_at: FieldValue.serverTimestamp(),
          branch_uid: docBranchUid({ actor: authResult.userData, source: data }),
        });
      }
    });

    return NextResponse.json({
      success: true,
      message: '공정 실적 및 불량/수율이 성공적으로 집계되었습니다.'
    });
  } catch (error: any) {
    return apiError(error, 'Server Error');
  }
}
