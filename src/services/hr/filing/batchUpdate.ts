import type { Firestore } from 'firebase-admin/firestore';
import { canWriteFiling, canViewPayrollDerived } from '@/lib/hr/insurance/access.logic';
import { containsResidentNumber } from '@/services/hr/insurance/insuranceValidation';
import { getFormById } from '@/lib/hr/filing/forms';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { canSeeDoc } from '@/lib/branch/branchScope';
import { docBranchUid } from '@/lib/branch/docBranch';
import { reservationId } from '@/lib/hr/filing/reservationId';
import { isAllInAllowedBranch, type BatchActor, type BatchLine } from '@/lib/hr/filing/batchInput';

export interface BatchUpdateLineInput {
  uid: string;
  supplement?: Record<string, unknown>;
  excluded?: boolean;
}

export interface BatchUpdateInput {
  version: number;
  lines?: BatchUpdateLineInput[];
  add_event_ids?: string[];
  add_uids?: string[];
  [key: string]: unknown;
}

export interface BatchUpdateResult {
  status: number;
  data?: unknown;
  error?: string;
  code?: string;
  batch_id?: string;
}

function checkSupplement(form: any, supp: Record<string, unknown>): { ok: boolean; err?: string } {
  const allowed = new Set(form.supplementFields || []);
  for (const [k, val] of Object.entries(supp)) {
    if (!allowed.has(k)) return { ok: false, err: `허용되지 않은 보충 입력 필드입니다: ${k}` };
    const col = (form.columns || []).find((c: any) => c.key === k);
    if (col && col.codeTable && val !== '' && val !== null && val !== undefined) {
      if (!col.codeTable.includes(String(val))) return { ok: false, err: `${k} 코드값이 올바르지 않습니다.` };
    }
    if (col && (col.type === 'amount' || col.type === 'digits') && typeof val === 'number' && val < 0) {
      return { ok: false, err: `${k} 값은 음수일 수 없습니다.` };
    }
  }
  return { ok: true };
}

export async function updateBatch(
  db: Firestore | FirebaseFirestore.Firestore,
  actor: BatchActor,
  id: string,
  body: unknown,
  nowMs = Date.now()
): Promise<BatchUpdateResult> {
  if (!body || typeof body !== 'object') return { error: '잘못된 요청 본문입니다.', code: 'INVALID_INPUT', status: 400 };
  if ('company_kind' in body) return { error: 'company_kind는 지정할 수 없습니다.', code: 'FORBIDDEN_INPUT', status: 400 };
  const input = body as BatchUpdateInput;
  if (typeof input.version !== 'number') return { error: 'version은 필수입니다.', code: 'INVALID_VERSION', status: 400 };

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
    if (bData.version !== input.version) return { error: '버전이 일치하지 않습니다.', code: 'VERSION_CONFLICT', status: 409 };
    if (bData.status !== 'DRAFT' && bData.status !== 'GENERATED') {
      return { error: '수정 가능한 상태가 아닙니다.', code: 'INVALID_STATUS', status: 409 };
    }
    const hasPerm = bData.kind === 'WITHHOLDING_STATEMENT'
      ? canViewPayrollDerived(actor.userData) && canWriteFiling(actor.userData)
      : canWriteFiling(actor.userData);
    if (!hasPerm) return { error: '권한이 없습니다.', code: 'FORBIDDEN', status: 403 };

    const form = getFormById(bData.form_id);
    if (!form) return { error: '서식을 찾을 수 없습니다.', code: 'FORM_NOT_FOUND', status: 409 };

    const isEv = bData.kind === 'ACQ' || bData.kind === 'LOSE';
    const addEvIds = input.add_event_ids || [];
    const addUids = input.add_uids || [];
    const evRefs = isEv ? addEvIds.map((eid) => db.collection('Companies').doc(cc).collection('InsuranceEvents').doc(eid)) : [];
    const uRefs = !isEv ? addUids.map((uid) => db.collection('Users').doc(uid)) : [];
    const [evSnaps, uSnaps] = await Promise.all([
      evRefs.length > 0 ? tx.getAll(...evRefs) : Promise.resolve([]),
      uRefs.length > 0 ? tx.getAll(...uRefs) : Promise.resolve([]),
    ]);

    const lineMap = new Map<string, BatchLine>((bData.lines || []).map((l: BatchLine) => [l.uid, { ...l }]));
    const reincluded: BatchLine[] = [];
    const droppedResIds: string[] = [];
    let changeCount = addEvIds.length + addUids.length;

    for (const pl of input.lines || []) {
      const tgt = lineMap.get(pl.uid);
      if (!tgt) continue;
      if (pl.supplement) {
        if (containsResidentNumber(pl.supplement)) return { error: '보충 입력에 주민번호를 넣을 수 없습니다.', code: 'RRN_NOT_ALLOWED_HERE', status: 400 };
        const chk = checkSupplement(form, pl.supplement);
        if (!chk.ok) return { error: chk.err, code: 'INVALID_SUPPLEMENT_FIELD', status: 400 };
        tgt.supplement = { ...tgt.supplement, ...pl.supplement };
      }
      if (typeof pl.excluded === 'boolean' && pl.excluded !== tgt.excluded) {
        changeCount++;
        tgt.excluded = pl.excluded;
        const rid = reservationId({ agency: bData.agency, kind: bData.kind, period: bData.period, eventId: tgt.event_id, uid: tgt.uid });
        if (pl.excluded) droppedResIds.push(rid);
        else reincluded.push(tgt);
      }
    }

    if (changeCount > 480) return { error: '한 번에 480건을 초과하여 변경할 수 없습니다.', code: 'TOO_MANY_CHANGES', status: 400 };
    if ((bData.lines || []).length + addEvIds.length + addUids.length > 450) {
      return { error: '신고 대상은 최대 450건까지 가능합니다.', code: 'TOO_MANY_LINES', status: 400 };
    }

    const newLines: BatchLine[] = [];
    if (isEv) {
      for (const s of evSnaps) if (!s.exists) return { error: '이벤트를 찾을 수 없습니다.', code: 'EVENT_NOT_FOUND', status: 404 };
      if (!isAllInAllowedBranch(evSnaps as never, actor.userData, branchSwitchOn)) {
        return { error: '다른 지점 이벤트는 포함할 수 없습니다.', code: 'BRANCH_FORBIDDEN', status: 403 };
      }
      for (const s of evSnaps) {
        const d = s.data();
        newLines.push({ uid: String(d?.uid || ''), employee_name: String(d?.employee_name || ''), event_id: s.id, supplement: {}, excluded: false });
      }
    } else {
      for (const s of uSnaps) if (!s.exists || s.data()?.company_code !== cc) return { error: '직원을 찾을 수 없습니다.', code: 'USER_NOT_FOUND', status: 404 };
      if (!isAllInAllowedBranch(uSnaps as never, actor.userData, branchSwitchOn)) {
        return { error: '다른 지점 직원은 포함할 수 없습니다.', code: 'BRANCH_FORBIDDEN', status: 403 };
      }
      for (const s of uSnaps) {
        const d = s.data();
        newLines.push({ uid: s.id, employee_name: String(d?.name || d?.user_name || ''), supplement: {}, excluded: false });
      }
    }

    const toReserve = [...newLines, ...reincluded];
    const rIds = toReserve.map((l) => reservationId({ agency: bData.agency, kind: bData.kind, period: bData.period, eventId: l.event_id, uid: l.uid }));
    const rRefs = rIds.map((rid) => db.collection('Companies').doc(cc).collection('FilingReservations').doc(rid));
    const rSnaps = rRefs.length > 0 ? await tx.getAll(...rRefs) : [];

    for (let i = 0; i < rSnaps.length; i++) {
      const snap = rSnaps[i];
      if (snap.exists) {
        const rd = snap.data();
        if (rd?.state === 'OPEN' || rd?.state === 'FILED') {
          return { error: '이미 다른 신고 묶음에 포함된 대상입니다.', code: 'TARGET_IN_BATCH', batch_id: rd.batch_id, status: 409 };
        }
        if (rd?.state === 'RETURNED' && (!bData.correction_of_batch_id || bData.correction_of_batch_id !== rd.batch_id)) {
          return { error: '반송된 내역이므로 정정 묶음으로 생성해야 합니다.', code: 'NEEDS_CORRECTION', batch_id: rd.batch_id, status: 409 };
        }
      }
    }

    const merged = [...Array.from(lineMap.values()), ...newLines];
    if (new Set(merged.map((l) => l.uid)).size !== merged.length) {
      return { error: '동일한 직원이 중복 포함되었습니다.', code: 'DUPLICATE_TARGET', status: 400 };
    }

    const newVer = bData.version + 1;
    const actorBranch = docBranchUid({ actor: actor.userData });
    tx.update(batchRef, {
      lines: merged, version: newVer, status: 'DRAFT', row_count: merged.filter((l) => !l.excluded).length,
      updated_at: nowIso, updated_by: actor.uid,
    });

    for (let i = 0; i < rRefs.length; i++) {
      const ref = rRefs[i];
      const snap = rSnaps[i];
      const l = toReserve[i];
      if (snap.exists && snap.data()?.state === 'RETURNED') {
        tx.set(ref, { state: 'OPEN', batch_id: id, updated_at: nowIso }, { merge: true });
      } else {
        tx.create(ref, {
          id: rIds[i], batch_id: id, agency: bData.agency, kind: bData.kind, period: bData.period || 'NA',
          uid: l.uid, event_id: l.event_id || null, state: 'OPEN', branch_uid: actorBranch, created_at: nowIso, updated_at: nowIso,
        });
      }
    }
    for (const did of droppedResIds) {
      tx.delete(db.collection('Companies').doc(cc).collection('FilingReservations').doc(did));
    }

    return {
      status: 200,
      data: { ...bData, lines: merged, version: newVer, status: 'DRAFT', row_count: merged.filter((l) => !l.excluded).length },
    };
  });
}
