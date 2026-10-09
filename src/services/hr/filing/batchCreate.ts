import type { Firestore } from 'firebase-admin/firestore';
import { canWriteFiling, canViewPayrollDerived } from '@/lib/hr/insurance/access.logic';
import { containsResidentNumber } from '@/services/hr/insurance/insuranceValidation';
import { pickForm } from '@/lib/hr/filing/forms';
import { hashRequestBody } from '@/lib/qms/inspectionService';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { docBranchUid } from '@/lib/branch/docBranch';
import { companyKindFor } from '@/lib/hr/filing/trialCompanies';
import { reservationId } from '@/lib/hr/filing/reservationId';
import {
  parseBatchInput,
  validateProfileHasRequired,
  isAllInAllowedBranch,
  type BatchActor,
  type CreateBatchResult,
  type BatchLine,
} from '@/lib/hr/filing/batchInput';

export async function createBatch(
  db: Firestore | FirebaseFirestore.Firestore,
  actor: BatchActor,
  body: unknown,
  idemKey: string,
  nowMs = Date.now()
): Promise<CreateBatchResult> {
  if (!idemKey || !idemKey.trim()) {
    return { error: 'Idempotency-Key 헤더가 필요합니다.', code: 'MISSING_IDEMPOTENCY_KEY', status: 400 };
  }

  const inputRes = parseBatchInput(body);
  if (!inputRes.success) return { error: inputRes.error, code: inputRes.code, status: 400 };
  const input = inputRes.data;
  const cc = actor.company_code;

  if (input.kind === 'WITHHOLDING_STATEMENT') {
    if (!canViewPayrollDerived(actor.userData) || !canWriteFiling(actor.userData)) {
      return { error: '해당 작업에 대한 권한이 없습니다.', code: 'FORBIDDEN', status: 403 };
    }
  } else if (!canWriteFiling(actor.userData)) {
    return { error: '해당 작업에 대한 권한이 없습니다.', code: 'FORBIDDEN', status: 403 };
  }

  const reqHash = hashRequestBody(body);
  const nowIso = new Date(nowMs).toISOString();
  const branchSwitchOn = await readBranchSwitch(db, cc);

  return db.runTransaction(async (tx) => {
    // 1. 읽기 단계
    const idemRef = db.collection('Companies').doc(cc).collection('System_Idempotency_Logs').doc(`filing-batch-${idemKey.trim()}`);
    const idemSnap = await tx.get(idemRef);

    const isEventKind = input.kind === 'ACQ' || input.kind === 'LOSE';
    const eventRefs = isEventKind
      ? (input.event_ids || []).map((id) => db.collection('Companies').doc(cc).collection('InsuranceEvents').doc(id))
      : [];
    const eventSnaps = isEventKind ? await tx.getAll(...eventRefs) : [];

    const userRefs = !isEventKind ? (input.uids || []).map((uid) => db.collection('Users').doc(uid)) : [];
    const userSnaps = !isEventKind ? await tx.getAll(...userRefs) : [];

    const baseYearHint = !isEventKind && input.period ? parseInt(input.period.slice(0, 4), 10) : 0;
    const settleRefs = input.kind === 'WITHHOLDING_STATEMENT'
      ? (input.uids || []).map((uid) => db.collection('Companies').doc(cc).collection('YearEndSettlements').doc(`${baseYearHint}_${uid}`))
      : [];
    const settleSnaps = settleRefs.length > 0 ? await tx.getAll(...settleRefs) : [];

    const profileRef = db.collection('Companies').doc(cc).collection('HrFilingProfile').doc('main');
    const profileSnap = await tx.get(profileRef);

    const resIds = isEventKind
      ? (input.event_ids || []).map((id) => reservationId({ agency: input.agency, kind: input.kind, period: 'NA', eventId: id }))
      : (input.uids || []).map((uid) => reservationId({ agency: input.agency, kind: input.kind, period: input.period, uid }));
    const resRefs = resIds.map((id) => db.collection('Companies').doc(cc).collection('FilingReservations').doc(id));
    const resSnaps = await tx.getAll(...resRefs);

    const origBatchRef = input.correction_of_batch_id
      ? db.collection('Companies').doc(cc).collection('FilingBatches').doc(input.correction_of_batch_id)
      : null;
    const origBatchSnap = origBatchRef ? await tx.get(origBatchRef) : null;

    // 2. 검사 단계
    if (idemSnap.exists) {
      const idemData = idemSnap.data();
      if (idemData?.request_hash === reqHash) return { status: 201, data: idemData.response };
      return { error: '동일한 Idempotency-Key로 다른 요청 본문이 이미 처리되었습니다.', code: 'IDEMPOTENCY_CONFLICT', status: 409 };
    }

    let formDef;
    let lines: BatchLine[] = [];

    if (isEventKind) {
      for (const snap of eventSnaps) {
        if (!snap.exists) return { error: '이벤트를 찾을 수 없습니다.', code: 'EVENT_NOT_FOUND', status: 404 };
      }
      if (!isAllInAllowedBranch(eventSnaps as never, actor.userData, branchSwitchOn)) {
        return { error: '다른 지점의 이벤트는 포함할 수 없습니다.', code: 'BRANCH_FORBIDDEN', status: 403 };
      }
      const years = eventSnaps.map((s) => String(s.data()?.event_date || '').slice(0, 4)).filter(Boolean);
      if (new Set(years).size !== 1) return { error: '사건 연도가 일치하지 않습니다.', code: 'MIXED_EVENT_YEAR', status: 400 };
      formDef = pickForm(input.kind, input.agency, parseInt(years[0], 10));
      lines = eventSnaps.map((s) => ({
        uid: String(s.data()?.uid || ''), employee_name: String(s.data()?.employee_name || ''),
        event_id: s.id, supplement: {}, excluded: false,
      }));
    } else {
      for (const snap of userSnaps) {
        if (!snap.exists || snap.data()?.company_code !== cc) return { error: '직원을 찾을 수 없습니다.', code: 'USER_NOT_FOUND', status: 404 };
      }
      if (!isAllInAllowedBranch(userSnaps as never, actor.userData, branchSwitchOn)) {
        return { error: '다른 지점 직원은 포함할 수 없습니다.', code: 'BRANCH_FORBIDDEN', status: 403 };
      }
      if (input.kind === 'WITHHOLDING_STATEMENT') {
        const confirmed = settleSnaps.filter((s) => s.exists && s.data()?.state === 'CONFIRMED');
        if (confirmed.length === 0) return { error: '확정된 연말정산 내역이 없습니다.', code: 'NO_CONFIRMED_SETTLEMENT', status: 409 };
      }
      formDef = pickForm(input.kind, input.agency, baseYearHint);
      lines = userSnaps.map((s) => {
        const d = s.data();
        return { uid: s.id, employee_name: String(d?.name || d?.user_name || d?.employee_name || ''), supplement: {}, excluded: false };
      });
    }

    if (!formDef) return { error: '해당 연도의 서식을 사용할 수 없습니다.', code: 'FORM_NOT_AVAILABLE', status: 409 };
    if (!profileSnap.exists || !validateProfileHasRequired(profileSnap.data())) {
      return { error: '사업장 정보가 누락되었습니다.', code: 'PROFILE_REQUIRED', status: 409 };
    }

    for (const rSnap of resSnaps) {
      if (rSnap.exists) {
        const rData = rSnap.data();
        if (rData?.state === 'OPEN' || rData?.state === 'FILED') {
          return { error: '이미 다른 신고 묶음에 포함된 대상입니다.', code: 'TARGET_IN_BATCH', batch_id: rData.batch_id, status: 409 };
        }
        if (rData?.state === 'RETURNED' && (!input.correction_of_batch_id || input.correction_of_batch_id !== rData.batch_id)) {
          return { error: '반송된 내역이므로 정정 묶음으로 생성해야 합니다.', code: 'NEEDS_CORRECTION', batch_id: rData.batch_id, status: 409 };
        }
      }
    }

    if (input.correction_of_batch_id && origBatchSnap) {
      if (!origBatchSnap.exists) return { error: '정정 대상 묶음을 찾을 수 없습니다.', code: 'BATCH_NOT_FOUND', status: 404 };
      const o = origBatchSnap.data();
      const samePeriod = (o?.period || null) === (input.period || null);
      if (o?.status !== 'FILED' || o?.agency_result !== 'HAD_ERRORS' || o?.agency !== input.agency || o?.kind !== input.kind || !samePeriod) {
        return { error: '정정 가능한 묶음이 아닙니다.', code: 'NOT_CORRECTABLE', status: 409 };
      }
    }

    if (new Set(lines.map((l) => l.uid)).size !== lines.length) {
      return { error: '동일한 직원이 중복 포함되었습니다.', code: 'DUPLICATE_TARGET', status: 400 };
    }
    if (lines.some((l) => containsResidentNumber(l))) {
      return { error: '주민등록번호는 저장할 수 없습니다.', code: 'RRN_FORBIDDEN', status: 400 };
    }

    // 3. 쓰기 단계
    const batchRef = db.collection('Companies').doc(cc).collection('FilingBatches').doc();
    const batchId = batchRef.id;
    const actorBranch = docBranchUid({ actor: actor.userData });

    tx.create(batchRef, {
      kind: input.kind, agency: input.agency, form_id: formDef.id, form_version: formDef.version,
      form_verified_at_create: formDef.verified, period: input.period || null, lines, status: 'DRAFT',
      row_count: lines.length, error_count: 0, warning_count: 0, generated_count: 0, non_pii_payload_hash: null,
      last_generated_at: null, last_generated_by: null, filed_at: null, filed_by: null, receipt_no: null,
      agency_result: null, company_kind: companyKindFor(cc), submission_note: null, branch_uid: actorBranch,
      version: 1, created_at: nowIso, created_by: actor.uid, updated_at: nowIso, updated_by: actor.uid,
      correction_of_batch_id: input.correction_of_batch_id || null, corrected_by_batch_id: null,
    });

    for (let i = 0; i < resRefs.length; i++) {
      const rRef = resRefs[i];
      const rSnap = resSnaps[i];
      if (rSnap.exists && rSnap.data()?.state === 'RETURNED') {
        tx.set(rRef, { state: 'OPEN', batch_id: batchId, updated_at: nowIso }, { merge: true });
      } else {
        tx.create(rRef, {
          id: resIds[i], batch_id: batchId, agency: input.agency, kind: input.kind, period: input.period || 'NA',
          uid: lines[i].uid, event_id: lines[i].event_id || null, state: 'OPEN', branch_uid: actorBranch,
          created_at: nowIso, updated_at: nowIso,
        });
      }
    }

    if (input.correction_of_batch_id && origBatchRef) {
      tx.update(origBatchRef, { corrected_by_batch_id: batchId, updated_at: nowIso, updated_by: actor.uid });
    }

    const responsePayload = { batch_id: batchId, form_id: formDef.id, form_verified: formDef.verified, lines };
    tx.create(idemRef, { request_hash: reqHash, response: responsePayload, created_at: nowIso });

    return { status: 201, data: responsePayload };
  });
}
