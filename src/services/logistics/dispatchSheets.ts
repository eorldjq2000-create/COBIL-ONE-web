import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { canSeeDoc } from '@/lib/branch/branchScope';
import { docBranchUid } from '@/lib/branch/docBranch';
import { nextSheetNo, planSheetSave, summarizeItems } from '@/lib/dispatch/dispatchPlan.logic';
import { geocodeAddress } from '@/lib/dispatch/geocode';

export const err = (msg: string, status: number, code?: string) =>
  Object.assign(new Error(msg), { status, code });

export async function createDispatchSheet(
  db: Firestore | any, cc: string, input: { date: string; vehicle_id: string }, actor: { uid: string; userData: any }
) {
  if (!input?.date || !/^\d{4}-\d{2}-\d{2}$/.test(input.date)) throw err('날짜 형식이 올바르지 않습니다 (YYYY-MM-DD).', 400);
  if (!input?.vehicle_id || typeof input.vehicle_id !== 'string') throw err('차량 ID는 필수입니다.', 400);
  const now = new Date();
  return await db.runTransaction(async (tx: Transaction | any) => {
    const counterRef = db.collection('Companies').doc(cc).collection('DispatchCounters').doc(input.date);
    const counterSnap = await tx.get(counterRef);
    const nextSeq = (counterSnap.exists ? counterSnap.data()?.seq || 0 : 0) + 1;
    const sheet_no = nextSheetNo(input.date, nextSeq);

    const vRef = db.collection('Companies').doc(cc).collection('Vehicles').doc(input.vehicle_id);
    const vSnap = await tx.get(vRef);
    if (!vSnap.exists || vSnap.data()?.is_active === false) throw err('차량을 찾을 수 없거나 비활성 상태입니다.', 404);
    const vData = vSnap.data()!, switchOn = await readBranchSwitch(db, cc);
    if (!canSeeDoc(actor.userData, switchOn, vData, actor.uid)) throw err('차량을 찾을 수 없습니다.', 404);

    const vehicle_snapshot = {
      plate_no: vData.plate_no, tonnage: vData.tonnage, max_load_kg: vData.max_load_kg ?? null,
      ownership: vData.ownership, vendor_name: vData.vendor_name ?? null,
    };
    const branchUid = docBranchUid({ actor: actor.userData, source: vData });
    const sheetRef = db.collection('Companies').doc(cc).collection('DispatchSheets').doc();

    tx.set(counterRef, { seq: nextSeq, updated_at: now }, { merge: true });
    tx.set(sheetRef, {
      id: sheetRef.id, date: input.date, sheet_no, vehicle_id: input.vehicle_id, vehicle_snapshot,
      driver_id: null, driver_snapshot: null, status: 'DRAFT', stops: [], version: 1, hired_amount: null,
      driver_link_id: null, released_at: null, released_by: null, done_at: null, branch_uid: branchUid,
      created_at: now, created_by: actor.uid, updated_at: now, updated_by: actor.uid,
    });
    return { id: sheetRef.id, sheet_no, version: 1 };
  });
}

export async function updateDispatchSheet(
  db: Firestore | any, cc: string, id: string,
  input: { version: number; stops: any[]; driver_id?: string | null; driver?: any; hired_amount?: number | null },
  actor: { uid: string; userData: any }
) {
  if (typeof input?.version !== 'number' || !Number.isInteger(input.version)) throw err('배차표 버전은 필수 숫자입니다.', 400);
  if (!Array.isArray(input?.stops)) throw err('정차 목록 형식이 올바르지 않습니다.', 400);

  const geocodedStops = await Promise.all(
    input.stops.map(async (st: any) => {
      if (st.address && (st.lat === undefined || st.lng === undefined)) {
        const coords = await geocodeAddress(st.address);
        return { ...st, lat: coords?.lat ?? null, lng: coords?.lng ?? null };
      }
      return st;
    })
  );
  const now = new Date(), driverId = input.driver_id ?? input.driver?.id ?? null;

  return await db.runTransaction(async (tx: Transaction | any) => {
    const sheetRef = db.collection('Companies').doc(cc).collection('DispatchSheets').doc(id);
    const sheetSnap = await tx.get(sheetRef);
    if (!sheetSnap.exists) throw err('배차표를 찾을 수 없습니다.', 404, 'SHEET_NOT_FOUND');
    const sheetData = sheetSnap.data()!, switchOn = await readBranchSwitch(db, cc);
    if (!canSeeDoc(actor.userData, switchOn, sheetData, actor.uid)) throw err('배차표를 찾을 수 없습니다.', 404);
    if (sheetData.version !== input.version) throw err('배차표 버전이 일치하지 않습니다. 새로고침 후 다시 시도하세요.', 409, 'VERSION_CONFLICT');
    if (sheetData.status === 'DONE' || sheetData.status === 'CANCELED') throw err('완료되었거나 취소된 배차표는 수정할 수 없습니다.', 409, 'INVALID_STATUS');

    const initialPlan = planSheetSave(sheetData, sheetData.stops || [], geocodedStops);
    const addedShipSnaps: Array<{ ref: any; id: string }> = [];
    const addedShipmentFields: Record<string, any> = {};
    for (const sid of initialPlan.addedShipmentIds) {
      const sRef = db.collection('Companies').doc(cc).collection('Shipments').doc(sid);
      const sSnap = await tx.get(sRef);
      if (!sSnap.exists) throw err(`출하 문서를 찾을 수 없습니다: ${sid}`, 404, 'SHIPMENT_NOT_FOUND');
      const sData = sSnap.data()!;
      if (sData.dispatch_sheet_id && sData.dispatch_sheet_id !== id) throw err('이미 다른 배차표에 배정된 출하입니다.', 409, 'ALREADY_DISPATCHED');
      if (sData.status === 'DELIVERED' || sData.status === 'CANCELED') throw err('완료되었거나 취소된 출하는 배차할 수 없습니다.', 409, 'INVALID_SHIPMENT_STATUS');
      if (sData.tracking_number || sData.delivery_method === 'PARCEL') throw err('택배 송장이 발급된 출하는 배차할 수 없습니다.', 409, 'PARCEL_SHIPMENT');
      addedShipSnaps.push({ ref: sRef, id: sid });
      const itemsSummary = sData.items_summary ?? (Array.isArray(sData.items) && sData.items.length > 0 ? summarizeItems(sData.items) : null);
      addedShipmentFields[sid] = {
        client_id: sData.client_id ?? null,
        client_name: sData.client_name ?? null,
        shipment_no: sData.shipment_no ?? null,
        items_summary: itemsSummary ?? null,
      };
    }
    const planResult = planSheetSave(sheetData, sheetData.stops || [], geocodedStops, addedShipmentFields);

    const removedShipRefs: any[] = [];
    for (const sid of planResult.removedShipmentIds) {
      const sRef = db.collection('Companies').doc(cc).collection('Shipments').doc(sid);
      await tx.get(sRef);
      removedShipRefs.push(sRef);
    }

    let driverSnapshot: any = sheetData.driver_snapshot || null;
    if (driverId) {
      const dRef = db.collection('Companies').doc(cc).collection('Drivers').doc(driverId);
      const dSnap = await tx.get(dRef);
      if (!dSnap.exists) throw err('기사를 찾을 수 없습니다.', 404, 'DRIVER_NOT_FOUND');
      driverSnapshot = { name: dSnap.data()!.name, phone: dSnap.data()!.phone };
    }

    const clientAddrWrites: Array<{ ref: any; data: any }> = [];
    for (const st of planResult.stops) {
      if (st.client_id && st.address) {
        const addrRef = db.collection('Companies').doc(cc).collection('ClientDeliveryAddresses').doc(st.client_id);
        await tx.get(addrRef);
        clientAddrWrites.push({
          ref: addrRef,
          data: {
            client_id: st.client_id, address: st.address, address_detail: st.address_detail ?? null,
            lat: st.lat ?? null, lng: st.lng ?? null, receiver_phone: st.receiver_phone ?? null,
            updated_at: now, updated_by: actor.uid,
          },
        });
      }
    }

    for (const item of addedShipSnaps) {
      const targetStop = planResult.stops.find((s) => s.shipment_id === item.id);
      tx.update(item.ref, {
        dispatch_sheet_id: id, delivery_method: sheetData.vehicle_snapshot?.ownership || 'OWN',
        delivery_address: targetStop?.address || null, updated_at: now, updated_by: actor.uid,
      });
    }
    for (const rRef of removedShipRefs) tx.update(rRef, { dispatch_sheet_id: null, updated_at: now, updated_by: actor.uid });
    for (const c of clientAddrWrites) tx.set(c.ref, c.data, { merge: true });

    const nextVersion = sheetData.version + 1;
    const sheetUpdates: Record<string, unknown> = {
      stops: planResult.stops, version: nextVersion, updated_at: now, updated_by: actor.uid,
    };
    if (driverId !== null) {
      sheetUpdates.driver_id = driverId;
      sheetUpdates.driver_snapshot = driverSnapshot;
    }
    if (input.hired_amount !== undefined) sheetUpdates.hired_amount = input.hired_amount;
    tx.update(sheetRef, sheetUpdates);
    return { id, version: nextVersion, warnings: planResult.warnings };
  });
}

export async function deleteDispatchSheet(
  db: Firestore | any, cc: string, id: string, version: number | null | undefined, actor: { uid: string; userData: any }
) {
  const now = new Date();
  return await db.runTransaction(async (tx: Transaction | any) => {
    const sheetRef = db.collection('Companies').doc(cc).collection('DispatchSheets').doc(id);
    const sheetSnap = await tx.get(sheetRef);
    if (!sheetSnap.exists) throw err('배차표를 찾을 수 없습니다.', 404, 'SHEET_NOT_FOUND');
    const sheetData = sheetSnap.data()!, switchOn = await readBranchSwitch(db, cc);
    if (!canSeeDoc(actor.userData, switchOn, sheetData, actor.uid)) throw err('배차표를 찾을 수 없습니다.', 404);
    if (version !== undefined && version !== null && sheetData.version !== Number(version)) {
      throw err('배차표 버전이 일치하지 않습니다.', 409, 'VERSION_CONFLICT');
    }
    if (sheetData.status !== 'DRAFT') throw err('DRAFT 상태의 배차표만 삭제할 수 있습니다.', 409, 'NOT_DRAFT');

    const shipRefs: any[] = [];
    for (const stop of sheetData.stops || []) {
      const sRef = db.collection('Companies').doc(cc).collection('Shipments').doc(stop.shipment_id);
      await tx.get(sRef);
      shipRefs.push(sRef);
    }
    for (const sRef of shipRefs) tx.update(sRef, { dispatch_sheet_id: null, updated_at: now, updated_by: actor.uid });
    tx.delete(sheetRef);
    return { success: true, id };
  });
}
