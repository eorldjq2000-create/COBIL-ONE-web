import type { Firestore } from 'firebase-admin/firestore';
import { canWriteFiling, canViewPayrollDerived } from '@/lib/hr/insurance/access.logic';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { canSeeDoc } from '@/lib/branch/branchScope';
import { reservationId } from '@/lib/hr/filing/reservationId';
import { hashRequestBody } from '@/lib/qms/inspectionService';
import type { BatchActor } from '@/lib/hr/filing/batchInput';

export interface MarkFiledBody {
  agency_result: 'NO_ERROR' | 'HAD_ERRORS' | 'UNKNOWN';
  receipt_no?: string | null;
  submission_note?: string | null;
  [key: string]: unknown;
}

export interface FinishBatchResult {
  status: number;
  data?: unknown;
  error?: string;
  code?: string;
}

export async function markFiled(
  db: Firestore | FirebaseFirestore.Firestore,
  actor: BatchActor,
  id: string,
  body: unknown,
  idemKey: string,
  nowMs = Date.now()
): Promise<FinishBatchResult> {
  if (!idemKey || !idemKey.trim()) return { error: 'Idempotency-Key 헤더가 필요합니다.', code: 'MISSING_IDEMPOTENCY_KEY', status: 400 };
  if (!body || typeof body !== 'object') return { error: '요청 본문이 올바르지 않습니다.', code: 'INVALID_INPUT', status: 400 };
  if ('company_kind' in body) return { error: 'company_kind는 지정할 수 없습니다.', code: 'FORBIDDEN_INPUT', status: 400 };

  const b = body as MarkFiledBody;
  if (b.agency_result !== 'NO_ERROR' && b.agency_result !== 'HAD_ERRORS' && b.agency_result !== 'UNKNOWN') {
    return { error: '올바른 agency_result가 필요합니다.', code: 'INVALID_INPUT', status: 400 };
  }
  if (b.receipt_no && b.receipt_no.length > 40) return { error: '접수번호는 40자 이하이어야 합니다.', code: 'INVALID_INPUT', status: 400 };
  if (b.submission_note && b.submission_note.length > 200) return { error: '제출 메모는 200자 이하이어야 합니다.', code: 'INVALID_INPUT', status: 400 };

  const cc = actor.company_code;
  const nowIso = new Date(nowMs).toISOString();
  const branchSwitchOn = await readBranchSwitch(db, cc);
  const reqHash = hashRequestBody(body);

  return db.runTransaction(async (tx) => {
    const idemRef = db.collection('Companies').doc(cc).collection('System_Idempotency_Logs').doc(`filing-filed-${idemKey.trim()}`);
    const idemSnap = await tx.get(idemRef);

    const batchRef = db.collection('Companies').doc(cc).collection('FilingBatches').doc(id);
    const bSnap = await tx.get(batchRef);
    if (!bSnap.exists) return { error: '신고 묶음을 찾을 수 없습니다.', code: 'BATCH_NOT_FOUND', status: 404 };
    const bData = bSnap.data() as Record<string, any>;

    const activeLines = (bData.lines || []).filter((l: any) => !l.excluded);
    const resIds = activeLines.map((l: any) =>
      reservationId({ agency: bData.agency, kind: bData.kind, period: bData.period, eventId: l.event_id, uid: l.uid })
    );
    const resRefs = resIds.map((rid: string) => db.collection('Companies').doc(cc).collection('FilingReservations').doc(rid));
    const resSnaps = resRefs.length > 0 ? await tx.getAll(...resRefs) : [];

    if (idemSnap.exists) {
      const idata = idemSnap.data();
      if (idata && idata.request_hash === reqHash) return { status: 200, data: idata.response };
      return { error: '동일한 Idempotency-Key로 다른 요청이 이미 처리되었습니다.', code: 'IDEMPOTENCY_CONFLICT', status: 409 };
    }

    if (!canSeeDoc(actor.userData as never, branchSwitchOn, bData, actor.uid)) {
      return { error: '신고 묶음을 찾을 수 없습니다.', code: 'BATCH_NOT_FOUND', status: 404 };
    }
    const hasPerm = bData.kind === 'WITHHOLDING_STATEMENT'
      ? canViewPayrollDerived(actor.userData) && canWriteFiling(actor.userData)
      : canWriteFiling(actor.userData);
    if (!hasPerm) return { error: '권한이 없습니다.', code: 'FORBIDDEN', status: 403 };

    if (bData.status === 'DRAFT') return { error: '파일이 생성되지 않은 묶음은 제출할 수 없습니다.', code: 'NOT_GENERATED', status: 409 };
    if (bData.status !== 'GENERATED') return { error: '제출 가능한 상태가 아닙니다.', code: 'INVALID_STATUS', status: 409 };

    const updatedBatch = {
      ...bData,
      status: 'FILED',
      agency_result: b.agency_result,
      receipt_no: b.receipt_no || null,
      submission_note: b.submission_note || null,
      filed_at: nowIso,
      filed_by: actor.uid,
      updated_at: nowIso,
      updated_by: actor.uid,
    };

    tx.update(batchRef, {
      status: 'FILED', agency_result: b.agency_result, receipt_no: b.receipt_no || null,
      submission_note: b.submission_note || null, filed_at: nowIso, filed_by: actor.uid,
      updated_at: nowIso, updated_by: actor.uid,
    });

    const targetResState = b.agency_result === 'HAD_ERRORS' ? 'RETURNED' : 'FILED';
    for (let i = 0; i < resRefs.length; i++) {
      if (resSnaps[i].exists) {
        tx.update(resRefs[i], { state: targetResState, updated_at: nowIso });
      }
    }

    tx.create(idemRef, { request_hash: reqHash, response: updatedBatch, created_at: nowIso });
    return { status: 200, data: updatedBatch };
  });
}

export async function discardBatch(
  db: Firestore | FirebaseFirestore.Firestore,
  actor: BatchActor,
  id: string,
  nowMs = Date.now()
): Promise<FinishBatchResult> {
  const cc = actor.company_code;
  const nowIso = new Date(nowMs).toISOString();
  const branchSwitchOn = await readBranchSwitch(db, cc);

  return db.runTransaction(async (tx) => {
    const batchRef = db.collection('Companies').doc(cc).collection('FilingBatches').doc(id);
    const bSnap = await tx.get(batchRef);
    if (!bSnap.exists) return { error: '신고 묶음을 찾을 수 없습니다.', code: 'BATCH_NOT_FOUND', status: 404 };
    const bData = bSnap.data() as Record<string, any>;

    if (!canSeeDoc(actor.userData as never, branchSwitchOn, bData, actor.uid)) {
      return { error: '신고 묶음을 찾을 수 없습니다.', code: 'BATCH_NOT_FOUND', status: 404 };
    }
    const hasPerm = bData.kind === 'WITHHOLDING_STATEMENT'
      ? canViewPayrollDerived(actor.userData) && canWriteFiling(actor.userData)
      : canWriteFiling(actor.userData);
    if (!hasPerm) return { error: '권한이 없습니다.', code: 'FORBIDDEN', status: 403 };

    if (bData.status === 'FILED' || bData.status === 'DISCARDED') {
      return { error: '폐기할 수 없는 상태입니다.', code: 'INVALID_STATUS', status: 409 };
    }

    const activeLines = (bData.lines || []).filter((l: any) => !l.excluded);
    const resIds = activeLines.map((l: any) =>
      reservationId({ agency: bData.agency, kind: bData.kind, period: bData.period, eventId: l.event_id, uid: l.uid })
    );
    const resRefs = resIds.map((rid: string) => db.collection('Companies').doc(cc).collection('FilingReservations').doc(rid));
    const resSnaps = resRefs.length > 0 ? await tx.getAll(...resRefs) : [];

    tx.update(batchRef, { status: 'DISCARDED', updated_at: nowIso, updated_by: actor.uid });

    for (let i = 0; i < resRefs.length; i++) {
      if (resSnaps[i].exists) {
        tx.delete(resRefs[i]);
      }
    }

    return { status: 200, data: { ...bData, status: 'DISCARDED', updated_at: nowIso, updated_by: actor.uid } };
  });
}
