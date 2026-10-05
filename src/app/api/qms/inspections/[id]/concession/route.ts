export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { qmsDenied, isConcessionApprover } from '@/lib/qms/qmsPermission';
import { logWORMEvent } from '@/lib/audit/wormLogger';
import { apiError } from '@/lib/apiErrorResponse';
import { requestConcession } from './requestConcession';
import { getItemRefFromLot, adjustQcHoldInTx } from '@/lib/qms/qcHoldSync';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }
    const company_code = authResult.userData?.company_code;
    const uid = authResult.uid || authResult.userData?.uid;
    const user_name = authResult.userData?.user_name;
    if (!company_code) return NextResponse.json({ error: 'Company code missing' }, { status: 401 });

    const writeDenied = await qmsDenied(authResult.uid, authResult.userData, 'write');
    if (writeDenied) return writeDenied;

    const { id: inspectionId } = await params;
    const body = await req.json();
    const { reason, single_user_override, override_reason, action } = body;

    const adminDb = getAdminDb();
    const companyRef = adminDb.collection('Companies').doc(company_code);
    const inspRef = companyRef.collection('qms_inspection_results').doc(inspectionId);

    // 특채 승인 요청 (비승인자도 요청 가능)
    if (action === 'REQUEST') {
      return requestConcession(inspRef, reason, uid, user_name);
    }

    // 특채 승인 처리 (승인자 권한 필수)
    const isApprover = await isConcessionApprover(authResult.uid, authResult.userData);
    if (!isApprover) {
      return NextResponse.json(
        { error: '특채 승인 권한이 없습니다. (팀장 직급 이상 또는 마스터/어드민 전용)', code: 'CONCESSION_APPROVER_REQUIRED' },
        { status: 403 }
      );
    }

    if (!reason || typeof reason !== 'string' || reason.trim().length < 10 || reason.trim().length > 300) {
      return NextResponse.json(
        { error: '특채 승인 사유는 10자 이상 300자 이하여야 합니다.', code: 'INVALID_REASON' },
        { status: 400 }
      );
    }

    const txResult = await adminDb.runTransaction(async (tx) => {
      const inspSnap = await tx.get(inspRef);
      if (!inspSnap.exists) {
        throw Object.assign(new Error('검사 문서를 찾을 수 없습니다.'), { status: 404 });
      }
      const inspData = inspSnap.data()!;

      if (inspData.status === 'CONDITIONAL_PASS' || inspData.effective_judgment === 'CONDITIONAL_PASS') {
        throw Object.assign(new Error('이미 특채 처리된 검사 건입니다.'), {
          status: 409,
          code: 'ALREADY_CONCEDED',
        });
      }

      if (inspData.judgment !== 'FAIL' || inspData.status !== 'NCR_TRIGGERED') {
        throw Object.assign(new Error('불합격(FAIL / NCR_TRIGGERED) 처리된 검사만 특채 승인할 수 있습니다.'), {
          status: 409,
          code: 'NOT_CONCESSIBLE',
        });
      }

      const isSelf = inspData.inspector_id === uid;
      let singleUserOverrideApplied = false;
      if (isSelf) {
        // 1인 회사 판정: Users 컬렉션에서 company_code 일치 사용자 2명 조회
        const usersSnap = await tx.get(
          adminDb.collection('Users').where('company_code', '==', company_code).limit(2)
        );
        if (usersSnap.size > 1) {
          throw Object.assign(
            new Error('검사자 본인은 특채를 승인할 수 없습니다. (다인 회사는 분리 원칙 적용)'),
            { status: 409, code: 'SELF_APPROVAL_FORBIDDEN' }
          );
        }
        if (!override_reason || typeof override_reason !== 'string' || override_reason.trim().length < 5) {
          throw Object.assign(
            new Error('1인 회사 본인 승인 시 override_reason 사유를 5자 이상 작성해야 합니다.'),
            { status: 400, code: 'OVERRIDE_REASON_REQUIRED' }
          );
        }
        singleUserOverrideApplied = true;
      }

      const nowIso = new Date().toISOString();
      const lotId = inspData.lot_id;
      let lotRef: FirebaseFirestore.DocumentReference | null = null;
      let lotSnapDoc: FirebaseFirestore.DocumentSnapshot | null = null;

      let itemRef: FirebaseFirestore.DocumentReference | null = null;
      let currentItemHold = 0;
      if (lotId) {
        lotRef = companyRef.collection('InventoryLots').doc(lotId);
        lotSnapDoc = await tx.get(lotRef);
        if (lotSnapDoc.exists) {
          itemRef = getItemRefFromLot(companyRef, lotSnapDoc.data()!);
          if (itemRef) {
            const itemSnap = await tx.get(itemRef);
            if (itemSnap.exists) currentItemHold = Number(itemSnap.data()?.qc_hold_qty || 0);
          }
        }
      }

      let holdsQuerySnap: FirebaseFirestore.QuerySnapshot | null = null;
      if (lotRef) {
        holdsQuerySnap = await tx.get(lotRef.collection('holds').where('inspection_id', '==', inspectionId));
      }

      // 쓰기 단계
      tx.update(inspRef, {
        status: 'CONDITIONAL_PASS',
        effective_judgment: 'CONDITIONAL_PASS',
        concession: {
          reason: reason.trim(), approved_by: uid, approved_by_name: user_name || '승인자',
          approved_at: nowIso, self_approved: isSelf, single_user_override: singleUserOverrideApplied,
          override_reason: singleUserOverrideApplied ? (override_reason?.trim() || null) : null,
        },
        updated_at: nowIso,
      });

      if (lotRef && lotSnapDoc && lotSnapDoc.exists && holdsQuerySnap) {
        const lotData = lotSnapDoc.data()!;
        let releasedQtySum = 0;

        holdsQuerySnap.docs.forEach((holdDoc) => {
          const holdData = holdDoc.data();
          if (holdData.status === 'HELD') {
            const hQty = Number(holdData.hold_qty || 0);
            releasedQtySum += hQty;
            tx.update(holdDoc.ref, {
              status: 'RELEASED', release_reason: 'CONCESSION', released_by: uid,
              released_by_name: user_name || '승인자', released_at: nowIso,
            });
          }
        });

        const currentHoldQty = Number(lotData.hold_qty || 0);
        const newHoldQty = Math.max(0, currentHoldQty - releasedQtySum);

        tx.update(lotRef, {
          hold_qty: newHoldQty, quality_status: newHoldQty === 0 ? 'RELEASED' : 'HELD',
          concession: true, concession_inspection_id: inspectionId, updated_at: nowIso,
        });

        if (itemRef && releasedQtySum > 0) {
          adjustQcHoldInTx(tx, itemRef, -releasedQtySum, currentItemHold);
        }
      }

      return { inspectionId, status: 'CONDITIONAL_PASS', effective_judgment: 'CONDITIONAL_PASS', singleUserOverrideApplied };
    });

    if (txResult.singleUserOverrideApplied) {
      try {
        await logWORMEvent({
          company_code, operator_uid: uid, actionType: 'APPROVAL', targetModule: 'QMS_CONCESSION',
          targetId: inspectionId, reason: `Single user override concession: ${reason.trim()}`,
          after_state: { override_reason: override_reason?.trim(), single_user_override: true },
        });
      } catch (wormErr) {
        console.error('[Concession] logWORMEvent failed (non-blocking):', wormErr);
      }
    }

    return NextResponse.json({ success: true, ...txResult });
  } catch (error: unknown) {
    const err = error as { status?: number; code?: string; message?: string };
    const status = err.status && Number.isInteger(err.status) && err.status >= 400 && err.status <= 599 ? err.status : 500;
    if (status < 500) {
      return NextResponse.json({ error: err.message || 'Server error', code: err.code }, { status });
    }
    return apiError(error, '특채 처리 중 서버 오류가 발생했습니다.', 500);
  }
}
