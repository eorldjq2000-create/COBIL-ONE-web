import { readBranchSwitch } from '@/lib/branch/serverScope';
import { canSeeDoc } from '@/lib/branch/branchScope';
import { err } from '@/services/logistics/dispatchSheets';
import { readDriverLinkInTx, revokeDriverLinkInTx } from '@/services/logistics/driverLinks';
import { logAuditAction } from '@/utils/auditLogger';

function logEndAudit(tx: any, db: any, cc: string, id: string, actor: any, afterData: any) {
  const u = actor.userData;
  logAuditAction(tx, db, {
    company_code: cc,
    branchCode: u && u.branch_code ? u.branch_code : 'HQ',
    uid: actor.uid,
    name: u && (u.name || u.user_name) ? (u.name || u.user_name) : '관리자',
    rank: u && u.position_name ? u.position_name : '사원',
    module: 'Dispatch',
    action: 'UPDATE',
    documentId: id,
    beforeData: { status: 'RELEASED' },
    afterData,
  });
}

function clearShipments(tx: any, snaps: Array<{ ref: any; snap: any }>, sheetId: string, now: Date, uid: string) {
  for (const { ref, snap } of snaps) {
    if (snap.exists && snap.data().dispatch_sheet_id === sheetId) {
      tx.update(ref, { dispatch_sheet_id: null, updated_at: now, updated_by: uid });
    }
  }
}

async function loadSheetAndLink(tx: any, db: any, cc: string, id: string) {
  const sheetRef = db.collection('Companies').doc(cc).collection('DispatchSheets').doc(id);
  const sheetSnap = await tx.get(sheetRef);
  const switchOn = await readBranchSwitch(db, cc);
  let linkObj: any = null;
  if (sheetSnap.exists) {
    const sData = sheetSnap.data();
    if (typeof sData.driver_link_id === 'string') {
      linkObj = await readDriverLinkInTx(tx, db, sData.driver_link_id);
    }
  }
  return { sheetRef, sheetSnap, switchOn, linkObj };
}

function checkSheet(sheetSnap: any, switchOn: boolean, actor: any) {
  if (!sheetSnap.exists) throw err('배차표를 찾을 수 없습니다.', 404, 'SHEET_NOT_FOUND');
  const data = sheetSnap.data();
  if (!canSeeDoc(actor.userData, switchOn, data, actor.uid)) {
    throw err('배차표를 찾을 수 없습니다.', 404, 'SHEET_NOT_FOUND');
  }
  if (data.status !== 'RELEASED') {
    throw err('출발 상태의 배차표만 처리할 수 있습니다.', 409, 'INVALID_STATUS');
  }
  return data;
}

export async function cancelDispatchSheet(
  db: any,
  cc: string,
  id: string,
  input: any,
  actor: { uid: string; userData: any },
  deps?: { now?: Date }
): Promise<{ id: string; status: 'CANCELED'; version: number }> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw err('요청 본문 형식이 올바르지 않습니다.', 400, 'INVALID_BODY');
  }
  for (const k of Object.keys(input)) {
    if (k !== 'reason') throw err(`알 수 없는 필드가 포함되어 있습니다: ${k}`, 400, 'UNKNOWN_FIELD');
  }
  if (typeof input.reason !== 'string') throw err('취소 사유는 1~200자 문자열이어야 합니다.', 400, 'REASON_REQUIRED');
  const trimmedReason = input.reason.trim();
  if (trimmedReason.length < 1 || trimmedReason.length > 200) {
    throw err('취소 사유는 1~200자 문자열이어야 합니다.', 400, 'REASON_REQUIRED');
  }

  const nowDate = deps?.now ? deps.now : new Date();
  const nowMs = nowDate.getTime();

  return await db.runTransaction(async (tx: any) => {
    const { sheetRef, sheetSnap, switchOn, linkObj } = await loadSheetAndLink(tx, db, cc, id);

    let monthCloseSnap: any = null;
    const shipmentSnaps: Array<{ ref: any; snap: any }> = [];
    if (sheetSnap.exists) {
      const sData = sheetSnap.data();
      if (typeof sData.date === 'string' && sData.date.length >= 7) {
        monthCloseSnap = await tx.get(db.collection('Companies').doc(cc).collection('FreightMonthCloses').doc(sData.date.slice(0, 7)));
      }
      const stops = Array.isArray(sData.stops) ? sData.stops : [];
      const seen = new Set<string>();
      for (const st of stops) {
        if (st && st.shipment_id && !seen.has(st.shipment_id)) {
          seen.add(st.shipment_id);
          const sRef = db.collection('Companies').doc(cc).collection('Shipments').doc(st.shipment_id);
          shipmentSnaps.push({ ref: sRef, snap: await tx.get(sRef) });
        }
      }
    }

    const sheetData = checkSheet(sheetSnap, switchOn, actor);
    const stops = Array.isArray(sheetData.stops) ? sheetData.stops : [];
    for (const st of stops) {
      if (st && (st.status === 'DONE' || st.status === 'FAILED' || (st.first_done_at !== undefined && st.first_done_at !== null))) {
        throw err('이미 배송한 정차가 있어 취소할 수 없습니다. 배차 마감을 쓰세요', 409, 'HAS_COMPLETED_STOPS');
      }
    }
    if (monthCloseSnap && monthCloseSnap.exists) throw err('해당 월의 운임이 이미 마감되었습니다.', 409, 'MONTH_CLOSED');

    clearShipments(tx, shipmentSnaps, id, nowDate, actor.uid);
    if (linkObj) revokeDriverLinkInTx(tx, linkObj, { reason: 'CANCEL', uid: actor.uid, nowMs });

    const nextVersion = sheetData.version + 1;
    tx.update(sheetRef, {
      status: 'CANCELED',
      canceled_at: nowDate,
      canceled_by: actor.uid,
      cancel_reason: trimmedReason,
      version: nextVersion,
      updated_at: nowDate,
      updated_by: actor.uid,
    });
    tx.delete(db.collection('Companies').doc(cc).collection('FreightCosts').doc(`SHEET_${id}`));
    logEndAudit(tx, db, cc, id, actor, { status: 'CANCELED', reason: trimmedReason });

    return { id, status: 'CANCELED', version: nextVersion };
  });
}

export async function closeDispatchSheet(
  db: any,
  cc: string,
  id: string,
  input: any,
  actor: { uid: string; userData: any },
  deps?: { now?: Date }
): Promise<{ id: string; status: 'DONE'; version: number; skipped: number }> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw err('요청 본문 형식이 올바르지 않습니다.', 400, 'INVALID_BODY');
  }
  const inputKeys = Object.keys(input);
  if (inputKeys.length > 0) throw err(`알 수 없는 필드가 포함되어 있습니다: ${inputKeys[0]}`, 400, 'UNKNOWN_FIELD');

  const nowDate = deps?.now ? deps.now : new Date();
  const nowMs = nowDate.getTime();

  return await db.runTransaction(async (tx: any) => {
    const { sheetRef, sheetSnap, switchOn, linkObj } = await loadSheetAndLink(tx, db, cc, id);

    const pendingSnaps: Array<{ ref: any; snap: any }> = [];
    if (sheetSnap.exists) {
      const sData = sheetSnap.data();
      const stops = Array.isArray(sData.stops) ? sData.stops : [];
      const seen = new Set<string>();
      for (const st of stops) {
        if (st && st.status === 'PENDING' && st.shipment_id && !seen.has(st.shipment_id)) {
          seen.add(st.shipment_id);
          const sRef = db.collection('Companies').doc(cc).collection('Shipments').doc(st.shipment_id);
          pendingSnaps.push({ ref: sRef, snap: await tx.get(sRef) });
        }
      }
    }

    const sheetData = checkSheet(sheetSnap, switchOn, actor);
    let skippedCount = 0;
    const stops = Array.isArray(sheetData.stops) ? sheetData.stops : [];
    const newStops = stops.map((st: any) => {
      if (st && st.status === 'PENDING') {
        skippedCount++;
        return { ...st, status: 'SKIPPED' };
      }
      return st;
    });

    clearShipments(tx, pendingSnaps, id, nowDate, actor.uid);
    const nextVersion = sheetData.version + 1;
    tx.update(sheetRef, {
      status: 'DONE',
      done_at: nowDate,
      stops: newStops,
      version: nextVersion,
      updated_at: nowDate,
      updated_by: actor.uid,
    });
    if (linkObj) revokeDriverLinkInTx(tx, linkObj, { reason: 'SHEET_CLOSED', uid: actor.uid, nowMs });
    logEndAudit(tx, db, cc, id, actor, { status: 'DONE', skipped: skippedCount });

    return { id, status: 'DONE', version: nextVersion, skipped: skippedCount };
  });
}
