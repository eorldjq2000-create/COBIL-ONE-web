import { readBranchSwitch } from '@/lib/branch/serverScope';
import { canSeeDoc } from '@/lib/branch/branchScope';
import { err } from '@/services/logistics/dispatchSheets';
import { parseDriverInput, resolveDriver } from '@/services/logistics/dispatchDriverInput';
import { createDriverLinkInTx } from '@/services/logistics/driverLinks';
import { sendLinkSms } from '@/services/logistics/driverLinkSms';
import { logAuditAction } from '@/utils/auditLogger';
import type { SmsMode } from '@/lib/sms/smsMode';
import type { SmsProvider } from '@/lib/sms/sendSms';

export interface ReleaseDispatchSheetDeps {
  baseUrl: string;
  smsMode: SmsMode;
  provider?: SmsProvider;
  now?: Date;
}

export interface ReleaseDispatchSheetResult {
  id: string;
  status: 'RELEASED';
  version: number;
  sms: 'SENT' | 'FAILED';
  sms_code?: string;
}

const ALLOWED_KEYS = ['version', 'driver_id', 'driver', 'hired_amount'];

export async function releaseDispatchSheet(
  db: any,
  cc: string,
  id: string,
  input: any,
  actor: { uid: string; userData: any },
  deps: ReleaseDispatchSheetDeps
): Promise<ReleaseDispatchSheetResult> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw err('요청 본문 형식이 올바르지 않습니다.', 400, 'INVALID_BODY');
  }
  for (const k of Object.keys(input)) {
    if (!ALLOWED_KEYS.includes(k)) {
      throw err(`알 수 없는 필드가 포함되어 있습니다: ${k}`, 400, 'UNKNOWN_FIELD');
    }
  }
  if (typeof input.version !== 'number' || !Number.isInteger(input.version) || input.version < 1) {
    throw err('배차표 버전은 1 이상의 정수여야 합니다.', 400, 'VERSION_REQUIRED');
  }
  if (input.hired_amount !== undefined && input.hired_amount !== null) {
    const amt = input.hired_amount;
    if (typeof amt !== 'number' || !Number.isInteger(amt) || amt < 0 || amt > 999999999) {
      throw err('용차 운임 금액 형식이 올바르지 않습니다.', 400, 'HIRED_AMOUNT_INVALID');
    }
  }

  const parsedDriver = parseDriverInput(input);
  const nowDate = deps.now ? deps.now : new Date();
  const nowMs = nowDate.getTime();

  let newDriverRef: any = null;
  if (parsedDriver.source === 'NEW' && parsedDriver.save) {
    newDriverRef = db.collection('Companies').doc(cc).collection('Drivers').doc();
  }
  const txRes = await db.runTransaction(async (tx: any) => {
    const sheetRef = db.collection('Companies').doc(cc).collection('DispatchSheets').doc(id);
    const sheetSnap = await tx.get(sheetRef);
    if (!sheetSnap.exists) throw err('배차표를 찾을 수 없습니다.', 404, 'SHEET_NOT_FOUND');
    const sheetData = sheetSnap.data();

    const switchOn = await readBranchSwitch(db, cc);
    if (!canSeeDoc(actor.userData, switchOn, sheetData, actor.uid)) {
      throw err('배차표를 찾을 수 없습니다.', 404, 'SHEET_NOT_FOUND');
    }
    if (sheetData.status === 'RELEASED') {
      throw err('이미 출발 처리된 배차표입니다.', 409, 'ALREADY_RELEASED');
    }
    if (sheetData.version !== input.version) {
      throw err('배차표 버전이 일치하지 않습니다.', 409, 'VERSION_CONFLICT');
    }
    if (sheetData.status !== 'DRAFT') {
      throw err('DRAFT 상태의 배차표만 출발 처리할 수 있습니다.', 409, 'INVALID_STATUS');
    }

    const stops = Array.isArray(sheetData.stops) ? sheetData.stops : [];
    if (stops.length === 0) throw err('정차 목록이 비어 있습니다.', 400, 'NO_STOPS');

    const missingSeqs: number[] = [];
    for (let i = 0; i < stops.length; i++) {
      const st = stops[i];
      const addr = st && typeof st.address === 'string' ? st.address.trim() : '';
      if (!addr) missingSeqs.push(st && typeof st.seq === 'number' ? st.seq : i + 1);
    }
    if (missingSeqs.length > 0) {
      throw err(`주소가 누락된 정차가 있습니다: ${missingSeqs.join(', ')}`, 400, 'ADDRESS_MISSING');
    }

    const settleMonth = sheetData.date.slice(0, 7);
    const monthCloseRef = db.collection('Companies').doc(cc).collection('FreightMonthCloses').doc(settleMonth);
    const monthCloseSnap = await tx.get(monthCloseRef);
    if (monthCloseSnap.exists) throw err('해당 월의 운임이 이미 마감되었습니다.', 409, 'MONTH_CLOSED');

    const unconfirmedNos: string[] = [];
    for (const stop of stops) {
      const sRef = db.collection('Companies').doc(cc).collection('Shipments').doc(stop.shipment_id);
      const sSnap = await tx.get(sRef);
      if (!sSnap.exists) throw err('출하 문서를 찾을 수 없습니다.', 409, 'STOP_REMOVED');
      const sData = sSnap.data();
      if (sData.dispatch_sheet_id !== id) {
        throw err('출하 문서의 배차표 ID가 일치하지 않습니다.', 409, 'STOP_MISMATCH');
      }
      if (sData.status !== 'SHIPPED' && sData.status !== 'PARTIAL_SHIPPED') {
        unconfirmedNos.push(sData.shipment_no ? sData.shipment_no : stop.shipment_id);
      }
    }
    if (unconfirmedNos.length > 0) {
      const conflictErr = err('출고 확정되지 않은 출하가 포함되어 있습니다.', 409, 'NOT_CONFIRMED');
      throw Object.assign(conflictErr, { details: { shipment_nos: unconfirmedNos } });
    }

    let driverSnap: any = null;
    if (parsedDriver.source === 'ID') {
      const dRef = db.collection('Companies').doc(cc).collection('Drivers').doc(parsedDriver.driver_id);
      driverSnap = await tx.get(dRef);
    }

    const resolved = resolveDriver(parsedDriver, {
      driverSnap, sheet: sheetData, switchOn, actor, newDriverRef, nowDate,
    });

    const vSnap = sheetData.vehicle_snapshot;
    const vOwnership = vSnap && vSnap.ownership ? vSnap.ownership : 'OWN';
    const vVendor = vSnap && vSnap.vendor_name ? vSnap.vendor_name : null;

    let hiredAmount: number | null = null;
    if (input.hired_amount !== undefined) {
      hiredAmount = input.hired_amount;
    } else if (sheetData.hired_amount !== undefined && sheetData.hired_amount !== null) {
      hiredAmount = sheetData.hired_amount;
    }

    if (vOwnership === 'OWN' && hiredAmount !== null) {
      throw err('자차 차량에는 용차 운임을 등록할 수 없습니다.', 400, 'HIRED_AMOUNT_NOT_ALLOWED');
    }

    const { linkId, token } = createDriverLinkInTx(tx, db, {
      cc, sheetId: id, date: sheetData.date,
      driverName: resolved.driver_snapshot.name,
      driverPhone: resolved.driver_snapshot.phone,
      uid: actor.uid, nowMs,
    });

    const nextVersion = sheetData.version + 1;
    tx.update(sheetRef, {
      status: 'RELEASED', released_at: nowDate, released_by: actor.uid, version: nextVersion,
      driver_id: resolved.driver_id, driver_snapshot: resolved.driver_snapshot,
      driver_link_id: linkId, hired_amount: hiredAmount, sms_failed_at: null,
      link_reissue_day: null, link_reissue_count: 0, updated_at: nowDate, updated_by: actor.uid,
    });

    const freightRef = db.collection('Companies').doc(cc).collection('FreightCosts').doc(`SHEET_${id}`);
    tx.create(freightRef, {
      type: vOwnership, vendor_name: vVendor, sheet_id: id, amount: hiredAmount,
      billed_amount: null, confirmed: false, settle_month: settleMonth, memo: '',
      branch_uid: sheetData.branch_uid !== undefined ? sheetData.branch_uid : null,
      updated_at: nowDate, updated_by: actor.uid,
    });

    if (resolved.create) {
      tx.set(resolved.create.ref, resolved.create.data);
    }

    const uData = actor.userData;
    const branchCode = uData && uData.branch_code ? uData.branch_code : 'HQ';
    const auditName = uData && (uData.name || uData.user_name) ? (uData.name || uData.user_name) : '관리자';
    const auditRank = uData && uData.position_name ? uData.position_name : '사원';

    logAuditAction(tx, db, {
      company_code: cc, branchCode, uid: actor.uid, name: auditName, rank: auditRank,
      module: 'Dispatch', action: 'UPDATE', documentId: id,
      beforeData: { status: 'DRAFT' },
      afterData: { status: 'RELEASED', driver_link_id: linkId, stop_count: stops.length, hired_amount: hiredAmount },
    });
    return {
      nextVersion, date: sheetData.date, stopCount: stops.length,
      linkId, token, driverPhone: resolved.driver_snapshot.phone,
    };
  });

  const smsRes = await sendLinkSms(db, {
    cc, sheetId: id, linkId: txRes.linkId, token: txRes.token,
    driverPhone: txRes.driverPhone, date: txRes.date, stopCount: txRes.stopCount,
    uid: actor.uid, baseUrl: deps.baseUrl,
  }, { mode: deps.smsMode, provider: deps.provider, now: nowDate });

  if (smsRes.sms === 'SENT') {
    return { id, status: 'RELEASED', version: txRes.nextVersion, sms: 'SENT' };
  }
  return { id, status: 'RELEASED', version: txRes.nextVersion, sms: 'FAILED', sms_code: smsRes.code };
}
