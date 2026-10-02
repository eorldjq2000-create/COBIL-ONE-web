import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/apiErrorResponse";
import { verifyUser } from "@/lib/api-auth";
import { checkWritePermission } from "@/utils/permissions";
import { getAdminDb } from "@/lib/firebase-admin";
import { assertBalanced } from "@/validators/journalEntry.schema";
import { logWORMEvent } from "@/lib/audit/wormLogger";
import { assertMonthOpen, AccountingMonthLockedError } from "@/lib/finance/monthLock";

const RawStatusRequestSchema = z.object({
  ids: z.array(z.string().min(1)).min(1, 'ids는 최소 1개 이상이어야 합니다.').max(100, 'ids는 최대 100개까지 가능합니다.').optional(),
  id: z.string().min(1).optional(),
  status: z.preprocess((val) => (val === 'APPROVED' ? 'POSTED' : val), z.enum(['POSTED', 'REJECTED'])),
  reason: z.string().max(200, '반려 사유는 최대 200자까지 가능합니다.').optional(),
}).superRefine((data, ctx) => {
  if (!data.id && (!data.ids || data.ids.length === 0)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'id 또는 ids 필드가 필요합니다.',
      path: ['ids'],
    });
  }
  if (data.status === 'REJECTED') {
    if (!data.reason || data.reason.trim().length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: '반려 시 반려 사유(reason)는 필수입니다.',
        path: ['reason'],
      });
    }
  }
});

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData || !authResult.userData.company_code) {
      return NextResponse.json({ error: authResult.error || "Unauthorized" }, { status: authResult.status || 401 });
    }

    const uid = authResult.uid;
    const company_code = authResult.userData.company_code;
    const isMasterOrAdmin =
      authResult.userData.role === 'master' ||
      authResult.userData.role === 'admin' ||
      Boolean(authResult.userData.is_master);

    const db = getAdminDb();
    const canWrite = isMasterOrAdmin || await checkWritePermission(uid, company_code, 'canWriteFinance', db);
    if (!canWrite) {
      return NextResponse.json({ error: "전표 상태 변경 권한이 없습니다. (권한: canWriteFinance)" }, { status: 403 });
    }

    const body = await req.json();
    const parseResult = RawStatusRequestSchema.safeParse(body);
    if (!parseResult.success) {
      return NextResponse.json(
        { error: parseResult.error.issues[0]?.message || '잘못된 요청 데이터입니다.', details: parseResult.error.format() },
        { status: 400 }
      );
    }

    const targetIds = parseResult.data.ids ? parseResult.data.ids : [parseResult.data.id!];
    const targetStatus = parseResult.data.status;
    const reason = parseResult.data.reason?.trim();
    const kstIso = new Date(Date.now() + 9 * 3600000).toISOString().replace('Z', '+09:00');

    const txResult = await db.runTransaction(async (transaction: any) => {
      // 1. 모든 문서 get 먼저 (Read Phase)
      const docRefs = targetIds.map((id) =>
        db.collection("Companies").doc(company_code).collection("JournalEntries").doc(id)
      );

      const snapshots = await Promise.all(docRefs.map((ref: any) => transaction.get(ref)));

      const notFoundIdx = snapshots.findIndex((snap: any) => !snap.exists);
      if (notFoundIdx !== -1) {
        const err: any = new Error(`전표 문서(${targetIds[notFoundIdx]})를 찾을 수 없습니다.`);
        err.statusCode = 404;
        throw err;
      }

      const skipped: string[] = [];
      const toUpdate: Array<{ id: string; ref: any; data: any; beforeStatus: string }> = [];

      for (let i = 0; i < snapshots.length; i++) {
        const snap = snapshots[i];
        const data = snap.data() || {};
        const currentStatus = data.status || 'POSTED';

        if (currentStatus !== 'DRAFT' && currentStatus !== 'PENDING') {
          skipped.push(targetIds[i]);
          continue;
        }

        toUpdate.push({
          id: targetIds[i],
          ref: docRefs[i],
          data,
          beforeStatus: currentStatus,
        });
      }

      // 대상 전표 회계 월 마감 잠금 검사
      for (const item of toUpdate) {
        if (item.data.date) {
          await assertMonthOpen(db, company_code, String(item.data.date), transaction);
        }
      }

      // POSTED 대상은 assertBalanced 통과 필수
      if (targetStatus === 'POSTED') {
        const unbalancedIds: string[] = [];
        for (const item of toUpdate) {
          try {
            assertBalanced(item.data);
          } catch {
            unbalancedIds.push(item.id);
          }
        }
        if (unbalancedIds.length > 0) {
          const err: any = new Error('차변과 대변 합계가 일치하지 않는 전표가 포함되어 있습니다.');
          err.statusCode = 409;
          err.unbalancedIds = unbalancedIds;
          throw err;
        }
      }

      // 2. Write Phase
      const updated: string[] = [];
      for (const item of toUpdate) {
        if (targetStatus === 'POSTED') {
          transaction.update(item.ref, {
            status: 'POSTED',
            confirmed_by: uid,
            confirmed_at: kstIso,
            updated_at: kstIso,
          });
        } else {
          transaction.update(item.ref, {
            status: 'REJECTED',
            rejected_by: uid,
            rejected_at: kstIso,
            rejected_reason: reason,
            updated_at: kstIso,
          });
        }
        updated.push(item.id);
      }

      return { updated, skipped, toUpdate };
    });

    // 감사 로그 기록 (실패해도 응답은 성공 유지 - head 경합 방지 순차 실행)
    for (const item of txResult.toUpdate) {
      try {
        await logWORMEvent({
          company_code,
          operator_uid: uid,
          actionType: targetStatus === 'POSTED' ? 'APPROVAL' : 'UPDATE',
          targetModule: 'JournalEntries',
          targetId: item.id,
          reason: targetStatus === 'REJECTED' ? reason : undefined,
          before_state: { status: item.beforeStatus },
          after_state: { status: targetStatus },
        });
      } catch (auditErr) {
        console.error(`WORM log failed for ${item.id}:`, auditErr);
      }
    }

    return NextResponse.json({
      updated: txResult.updated,
      skipped: txResult.skipped,
    }, { status: 200 });
  } catch (error: any) {
    if (error instanceof AccountingMonthLockedError || error?.code === 'ACCOUNTING_MONTH_LOCKED') {
      return NextResponse.json(
        { error: `${error.month}은 회계 마감된 달입니다`, code: 'ACCOUNTING_MONTH_LOCKED' },
        { status: 409 }
      );
    }
    if (error.statusCode === 404) {
      return NextResponse.json({ error: '전표 문서를 찾을 수 없습니다.' }, { status: 404 });
    }
    if (error.statusCode === 409) {
      return NextResponse.json({
        error: '차변과 대변 합계가 일치하지 않는 전표가 포함되어 있습니다.',
        unbalanced_ids: error.unbalancedIds || [],
      }, { status: 409 });
    }
    return apiError(error);
  }
}
