import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, getAdminApp } from "@/lib/firebase-admin";
import { verifyUser } from "@/lib/api-auth";
import { checkWritePermission } from "@/utils/permissions";
import { getMessaging } from 'firebase-admin/messaging';
import { assertMonthOpen, AccountingMonthLockedError } from '@/lib/finance/monthLock';

export async function POST(req: NextRequest) {
  try {
    const { action, itemIds, fcmToken } = await req.json();

    const { uid, userData, status, error } = await verifyUser(req);
    if (status !== 200 || !userData) {
      return NextResponse.json({ error: error || "Unauthorized" }, { status: 401 });
    }

    const company_code = userData.company_code as string;
    if (!company_code || !itemIds || !Array.isArray(itemIds)) {
      return NextResponse.json(
        { error: "Missing required fields or invalid itemIds" },
        { status: 400 }
      );
    }

    const adminDb = getAdminDb();
    const adminApp = getAdminApp();

    const canApprove =
      userData.role === 'master' ||
      userData.role === 'admin' ||
      Boolean(userData.is_master) ||
      (await checkWritePermission(uid, company_code, 'canWriteFinance', adminDb));
    if (!canApprove) {
      return NextResponse.json(
        { error: "전표 승인/반려 권한이 없습니다. (권한: canWriteFinance)" },
        { status: 403 }
      );
    }

    const targetStatus =
      action === 'APPROVE' || action === 'POSTED' ? 'POSTED' : 'REJECTED';

    const jobId = adminDb
      .collection("Companies")
      .doc(company_code)
      .collection("BatchJobs")
      .doc().id;

    const jobRef = adminDb
      .collection("Companies")
      .doc(company_code)
      .collection("BatchJobs")
      .doc(jobId);

    await jobRef.set({
      id: jobId,
      action,
      targetStatus,
      totalItems: itemIds.length,
      processedItems: 0,
      status: "PENDING",
      created_at: new Date().toISOString(),
      createdBy: uid,
    });

    const skipped: Array<{ id: string; reason: string; currentStatus?: string }> = [];
    const candidates: Array<{
      id: string;
      ref: FirebaseFirestore.DocumentReference;
      data: Record<string, unknown>;
    }> = [];

    // 1. 상태 및 유효성 검사 (DRAFT, PENDING 만 전환 가능, 그 외 건너뜀)
    for (const id of itemIds) {
      const docRef = adminDb
        .collection("Companies")
        .doc(company_code)
        .collection("JournalEntries")
        .doc(id);

      const snap = await docRef.get();
      if (!snap.exists) {
        skipped.push({ id, reason: 'NOT_FOUND' });
        continue;
      }

      const data = (snap.data() || {}) as Record<string, unknown>;
      const currentStatus = String(data.status || 'DRAFT');

      if (currentStatus !== 'DRAFT' && currentStatus !== 'PENDING') {
        skipped.push({ id, reason: 'INVALID_STATUS', currentStatus });
        continue;
      }

      candidates.push({ id, ref: docRef, data });
    }

    // 2. 대상 전표 회계 월 마감 잠금 검사 (마감된 달이 있으면 409 및 쓰기 0회)
    for (const item of candidates) {
      if (item.data.date) {
        await assertMonthOpen(adminDb, company_code, String(item.data.date));
      }
    }

    await jobRef.update({ status: "PROCESSING" });

    // 3. 일괄 쓰기 실행
    let processed = 0;
    if (candidates.length > 0) {
      let batch = adminDb.batch();
      const kstIso = new Date(Date.now() + 9 * 3600000)
        .toISOString()
        .replace('Z', '+09:00');

      for (const item of candidates) {
        const updatePayload: Record<string, unknown> =
          targetStatus === 'POSTED'
            ? {
                status: 'POSTED',
                confirmed_by: uid,
                confirmed_at: kstIso,
                updated_at: kstIso,
              }
            : {
                status: 'REJECTED',
                rejected_by: uid,
                rejected_at: kstIso,
                updated_at: kstIso,
              };

        batch.update(item.ref, updatePayload);
        processed++;

        if (processed % 400 === 0) {
          await batch.commit();
          batch = adminDb.batch();
        }
      }

      if (processed % 400 !== 0) {
        await batch.commit();
      }
    }

    await jobRef.update({
      status: "COMPLETED",
      processedItems: processed,
      skippedItems: skipped.length,
      completedAt: new Date().toISOString(),
    });

    if (fcmToken) {
      try {
        await getMessaging(adminApp).send({
          token: fcmToken,
          notification: {
            title: '배치 작업 완료',
            body: `대량 전표 ${
              targetStatus === 'POSTED' ? '승인' : '반려'
            } 처리가 완료되었습니다. (반영 ${processed}건, 건너뜀 ${skipped.length}건)`,
          },
        });
      } catch (pushErr: unknown) {
        console.error("FCM Push Failed:", pushErr);
      }
    }

    return NextResponse.json(
      {
        message: "Batch job completed",
        jobId,
        processed,
        skipped: skipped.length,
        skippedReasons: skipped,
      },
      { status: 200 }
    );
  } catch (error: unknown) {
    if (
      error instanceof AccountingMonthLockedError ||
      (error as { code?: string })?.code === 'ACCOUNTING_MONTH_LOCKED'
    ) {
      const month = (error as { month?: string })?.month || '';
      return NextResponse.json(
        { error: `${month}은 회계 마감된 달입니다`, code: 'ACCOUNTING_MONTH_LOCKED' },
        { status: 409 }
      );
    }
    return apiError(error);
  }
}
