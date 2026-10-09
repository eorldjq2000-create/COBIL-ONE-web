import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { docBranchUid } from '@/lib/branch/docBranch';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { canSeeDoc } from '@/lib/branch/branchScope';

export const err = (msg: string, status: number, code?: string) =>
  Object.assign(new Error(msg), { status, code });

export function normalizePlateNo(raw: unknown): string {
  if (typeof raw !== 'string') throw err('차량 번호는 2~20자여야 합니다.', 400);
  const norm = raw.replace(/\s+/g, '').toUpperCase();
  if (norm.length < 2 || norm.length > 20) throw err('차량 번호는 2~20자여야 합니다.', 400);
  return norm;
}

export function normalizeDriverPhone(raw: unknown): string {
  if (typeof raw !== 'string') throw err('유효하지 않은 휴대폰 번호입니다.', 400);
  const digits = raw.replace(/\D/g, '');
  if (!/^01[0-9]{8,9}$/.test(digits)) throw err('유효하지 않은 휴대폰 번호입니다.', 400);
  return digits;
}

export function maskDriverPhone(digits: string): string {
  if (digits.length === 11) return `${digits.slice(0, 3)}-****-${digits.slice(7)}`;
  if (digits.length === 10) return `${digits.slice(0, 3)}-***-${digits.slice(6)}`;
  return digits;
}

async function assertFleetAccess(db: any, cc: string, col: string, id: string, actor: any, tx?: any) {
  const ref = db.collection('Companies').doc(cc).collection(col).doc(id);
  const snap = tx ? await tx.get(ref) : await ref.get();
  const notFound = col === 'Vehicles' ? '차량을 찾을 수 없습니다.' : '기사를 찾을 수 없습니다.';
  if (!snap.exists) throw err(notFound, 404);
  const data = (typeof snap.data === 'function' ? snap.data() : snap.data) || {};
  const switchOn = await readBranchSwitch(db, cc);
  if (!canSeeDoc(actor.userData, switchOn, data, actor.userData?.uid || '')) throw err(notFound, 404);
  return { ref, data };
}

function parseVehiclePayload(input: any, current?: any) {
  if ('company_code' in input) throw err('company_code는 본문에 포함할 수 없습니다.', 400);
  const payload: Record<string, unknown> = {};

  if (input.tonnage !== undefined) {
    const t = Number(input.tonnage);
    if (isNaN(t) || t < 0.1 || t > 50) throw err('톤수는 0.1~50 사이의 숫자여야 합니다.', 400);
    payload.tonnage = t;
  } else if (!current) throw err('톤수는 0.1~50 사이의 숫자여야 합니다.', 400);

  if (input.max_load_kg !== undefined) {
    if (input.max_load_kg === null || input.max_load_kg === '') payload.max_load_kg = null;
    else {
      const ml = Number(input.max_load_kg);
      if (isNaN(ml) || ml < 1 || ml > 50000) throw err('적재 한도는 1~50,000kg 사이여야 합니다.', 400);
      payload.max_load_kg = ml;
    }
  }

  const ownership = input.ownership ?? current?.ownership;
  if (input.ownership !== undefined) {
    if (ownership !== 'OWN' && ownership !== 'HIRED') throw err('구분은 OWN 또는 HIRED여야 합니다.', 400);
    payload.ownership = ownership;
  } else if (!current) throw err('구분은 OWN 또는 HIRED여야 합니다.', 400);

  if (input.vendor_name !== undefined || input.ownership !== undefined) {
    const rawVn = input.vendor_name !== undefined ? input.vendor_name : current?.vendor_name;
    const vn = rawVn ? String(rawVn).trim() : '';
    if (ownership === 'HIRED' && (vn.length === 0 || vn.length > 50)) throw err('용차 업체명은 1~50자 필수입니다.', 400);
    payload.vendor_name = ownership === 'HIRED' ? vn : (vn || null);
  }

  if (input.memo !== undefined) {
    const memo = input.memo ? String(input.memo).trim() : null;
    if (memo && memo.length > 200) throw err('메모는 200자 이하여야 합니다.', 400);
    payload.memo = memo;
  }
  return payload;
}

export async function createVehicle(
  db: Firestore | any, cc: string, input: any, actor: { uid: string; userData: any }
) {
  const normPlate = normalizePlateNo(input.plate_no);
  const parsed = parseVehiclePayload(input);
  const branchUid = docBranchUid({ actor: actor.userData });
  const now = new Date();

  return await db.runTransaction(async (tx: Transaction | any) => {
    const plateRef = db.collection('Companies').doc(cc).collection('VehiclePlates').doc(normPlate);
    const plateSnap = await tx.get(plateRef);
    if (plateSnap.exists) throw err('이미 등록된 차량 번호입니다.', 409, 'PLATE_DUPLICATE');

    const vRef = db.collection('Companies').doc(cc).collection('Vehicles').doc();
    tx.set(plateRef, { vehicle_id: vRef.id, plate_no: normPlate, created_at: now, created_by: actor.uid });
    tx.set(vRef, {
      id: vRef.id, plate_no: normPlate, ...parsed,
      max_load_kg: parsed.max_load_kg ?? null, memo: parsed.memo ?? null,
      is_active: true, branch_uid: branchUid,
      created_at: now, created_by: actor.uid, updated_at: now, updated_by: actor.uid,
    });
    return { id: vRef.id };
  });
}

export async function updateVehicle(
  db: Firestore | any, cc: string, id: string, input: any, actor: { uid: string; userData: any }
) {
  const now = new Date(), todayKst = new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);

  return await db.runTransaction(async (tx: Transaction | any) => {
    const { ref: vRef, data: current } = await assertFleetAccess(db, cc, 'Vehicles', id, actor, tx);

    let newNormPlate: string | null = null;
    let newPlateRef: any = null, oldPlateRef: any = null;
    if (input.plate_no !== undefined) {
      newNormPlate = normalizePlateNo(input.plate_no);
      if (newNormPlate !== current.plate_no) {
        newPlateRef = db.collection('Companies').doc(cc).collection('VehiclePlates').doc(newNormPlate);
        const newPlateSnap = await tx.get(newPlateRef);
        if (newPlateSnap.exists) throw err('이미 등록된 차량 번호입니다.', 409, 'PLATE_DUPLICATE');
        oldPlateRef = db.collection('Companies').doc(cc).collection('VehiclePlates').doc(current.plate_no);
      }
    }

    if (input.is_active === false && current.is_active !== false) {
      const sheetsQ = db.collection('Companies').doc(cc).collection('DispatchSheets')
        .where('vehicle_id', '==', id).where('status', '==', 'RELEASED').where('date', '>=', todayKst);
      const sheetsSnap = await tx.get(sheetsQ);
      if (sheetsSnap && !sheetsSnap.empty) throw err('배차 중인 차량은 비활성화할 수 없습니다.', 409, 'VEHICLE_IN_USE');
    }

    const parsed = parseVehiclePayload(input, current);
    const updates: Record<string, unknown> = { ...parsed, updated_at: now, updated_by: actor.uid };
    if (newNormPlate) updates.plate_no = newNormPlate;
    if (input.is_active !== undefined) updates.is_active = Boolean(input.is_active);

    if (newPlateRef && oldPlateRef) {
      tx.set(newPlateRef, { vehicle_id: id, plate_no: newNormPlate, created_at: now, created_by: actor.uid });
      tx.delete(oldPlateRef);
    }
    tx.update(vRef, updates);
    return { success: true, id };
  });
}

async function checkDriverUserUid(db: any, cc: string, uid?: string | null) {
  if (!uid) return;
  const snap = await db.collection('Users').doc(uid).get();
  if (!snap.exists || snap.data()?.company_code !== cc) throw err('소속 회사 직원이 아닙니다.', 400);
}

function parseDriverPayload(input: any) {
  if ('company_code' in input) throw err('company_code는 본문에 포함할 수 없습니다.', 400);
  const res: Record<string, unknown> = {};
  if (input.name !== undefined) {
    if (typeof input.name !== 'string' || !input.name.trim() || input.name.trim().length > 30) {
      throw err('기사 이름은 1~30자 필수입니다.', 400);
    }
    res.name = input.name.trim();
  }
  if (input.phone !== undefined) res.phone = normalizeDriverPhone(input.phone);
  if (input.vendor_name !== undefined) {
    const vn = input.vendor_name ? String(input.vendor_name).trim() : null;
    if (vn && vn.length > 50) throw err('소속 업체명은 50자 이하여야 합니다.', 400);
    res.vendor_name = vn;
  }
  return res;
}

export async function createDriver(db: any, cc: string, input: any, actor: { uid: string; userData: any }) {
  const parsed = parseDriverPayload(input);
  if (!parsed.name) throw err('기사 이름은 1~30자 필수입니다.', 400);
  if (!parsed.phone) throw err('유효하지 않은 휴대폰 번호입니다.', 400);
  await checkDriverUserUid(db, cc, input.user_uid);
  const now = new Date(), dRef = db.collection('Companies').doc(cc).collection('Drivers').doc();
  await dRef.set({
    id: dRef.id, ...parsed, vendor_name: parsed.vendor_name ?? null, user_uid: input.user_uid || null,
    is_active: true, deactivated_at: null, branch_uid: docBranchUid({ actor: actor.userData }),
    created_at: now, created_by: actor.uid, updated_at: now, updated_by: actor.uid,
  });
  return { id: dRef.id };
}

export async function updateDriver(db: any, cc: string, id: string, input: any, actor: { uid: string; userData: any }) {
  const { ref: dRef } = await assertFleetAccess(db, cc, 'Drivers', id, actor);
  const parsed = parseDriverPayload(input);
  const updates: Record<string, unknown> = { ...parsed, updated_at: new Date(), updated_by: actor.uid };
  if (input.user_uid !== undefined) {
    await checkDriverUserUid(db, cc, input.user_uid);
    updates.user_uid = input.user_uid || null;
  }
  if (input.is_active !== undefined) {
    const act = Boolean(input.is_active);
    updates.is_active = act;
    updates.deactivated_at = act ? null : new Date();
  }
  await dRef.update(updates);
  return { success: true, id };
}
