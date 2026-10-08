import { FieldValue } from 'firebase-admin/firestore';
import { isCompanyWide, allowedBranchUids, normalizeBranchValue, type BranchUser } from '@/lib/branch/branchScope';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { normalizeLocationCode } from '@/lib/inventory/locations/locationCode';
import type { CreateLocationInput, UpdateLocationInput, LocationMaster } from '@/lib/inventory/locations/locationTypes';

export class LocationServiceError extends Error {
  code: string;
  status: number;

  constructor(code: string, status: number, message: string) {
    super(message);
    this.name = 'LocationServiceError';
    this.code = code;
    this.status = status;
  }
}

export type LocationActor = BranchUser & { uid: string };

function assertBranchAccess(
  switchOn: boolean,
  actor: LocationActor,
  whBranchUid: string | null
): void {
  if (!switchOn || isCompanyWide(actor)) return;
  const allowed = allowedBranchUids(actor);
  const normalizedWhBranch = normalizeBranchValue(whBranchUid);
  if (!normalizedWhBranch || !allowed.includes(normalizedWhBranch)) {
    throw new LocationServiceError('BRANCH_FORBIDDEN', 403, '해당 지점의 창고에 접근할 권한이 없습니다.');
  }
}

export async function createLocation(
  db: FirebaseFirestore.Firestore,
  cc: string,
  actor: LocationActor,
  input: CreateLocationInput
): Promise<LocationMaster> {
  const code_norm = normalizeLocationCode(input.code);
  const switchOn = await readBranchSwitch(db, cc);

  return await db.runTransaction(async (tx) => {
    // 1. READS FIRST
    const whRef = db.collection('Companies').doc(cc).collection('Inventory_Lists').doc(input.warehouse_id);
    const whSnap = await tx.get(whRef);
    if (!whSnap.exists || whSnap.data()?.is_deleted === true) {
      throw new LocationServiceError('WAREHOUSE_NOT_FOUND', 404, '지정된 창고가 존재하지 않거나 삭제되었습니다.');
    }

    const whData = whSnap.data() || {};
    const whBranchUid = typeof whData.branch_uid === 'string' && whData.branch_uid.trim() !== ''
      ? whData.branch_uid.trim()
      : null;

    assertBranchAccess(switchOn, actor, whBranchUid);

    const reservationKey = `${input.warehouse_id}__${code_norm}`;
    const resRef = db.collection('Companies').doc(cc).collection('LocationCodes').doc(reservationKey);
    const resSnap = await tx.get(resRef);
    if (resSnap.exists) {
      throw new LocationServiceError('CODE_TAKEN', 409, '이미 사용 중인 위치 코드입니다.');
    }

    // 2. WRITES
    const locRef = db.collection('Companies').doc(cc).collection('Locations').doc();
    const locId = locRef.id;

    const locationDoc = {
      warehouse_id: input.warehouse_id,
      zone: input.zone || '',
      rack: input.rack || '',
      bin: input.bin || '',
      code: input.code,
      code_norm,
      name: input.name || '',
      is_active: true,
      branch_uid: whBranchUid,
      created_at: FieldValue.serverTimestamp(),
      created_by: actor.uid,
      updated_at: FieldValue.serverTimestamp(),
      updated_by: actor.uid,
    };

    tx.create(locRef, locationDoc);
    tx.create(resRef, { location_id: locId });

    return { id: locId, ...locationDoc } as LocationMaster;
  });
}

export async function updateLocation(
  db: FirebaseFirestore.Firestore,
  cc: string,
  actor: LocationActor,
  id: string,
  patch: UpdateLocationInput
): Promise<LocationMaster> {
  const switchOn = await readBranchSwitch(db, cc);
  const newCodeNorm = patch.code !== undefined ? normalizeLocationCode(patch.code) : undefined;

  return await db.runTransaction(async (tx) => {
    // 1. READS FIRST
    const locRef = db.collection('Companies').doc(cc).collection('Locations').doc(id);
    const locSnap = await tx.get(locRef);
    if (!locSnap.exists) {
      throw new LocationServiceError('LOCATION_NOT_FOUND', 404, '위치를 찾을 수 없습니다.');
    }

    const locData = locSnap.data() as LocationMaster;
    const warehouseId = locData.warehouse_id;

    const whRef = db.collection('Companies').doc(cc).collection('Inventory_Lists').doc(warehouseId);
    const whSnap = await tx.get(whRef);
    if (!whSnap.exists || whSnap.data()?.is_deleted === true) {
      throw new LocationServiceError('WAREHOUSE_NOT_FOUND', 404, '지정된 창고가 존재하지 않거나 삭제되었습니다.');
    }

    const whData = whSnap.data() || {};
    const whBranchUid = typeof whData.branch_uid === 'string' && whData.branch_uid.trim() !== ''
      ? whData.branch_uid.trim()
      : null;

    assertBranchAccess(switchOn, actor, whBranchUid);

    const isCodeChanging = newCodeNorm !== undefined && newCodeNorm !== locData.code_norm;
    let newResRef: FirebaseFirestore.DocumentReference | null = null;

    if (isCodeChanging) {
      const newResKey = `${warehouseId}__${newCodeNorm}`;
      newResRef = db.collection('Companies').doc(cc).collection('LocationCodes').doc(newResKey);
      const newResSnap = await tx.get(newResRef);
      if (newResSnap.exists) {
        throw new LocationServiceError('CODE_TAKEN', 409, '이미 사용 중인 위치 코드입니다.');
      }
    }

    // 2. WRITES
    const updatePayload: Record<string, any> = {
      updated_at: FieldValue.serverTimestamp(),
      updated_by: actor.uid,
    };
    if (patch.zone !== undefined) updatePayload.zone = patch.zone;
    if (patch.rack !== undefined) updatePayload.rack = patch.rack;
    if (patch.bin !== undefined) updatePayload.bin = patch.bin;
    if (patch.name !== undefined) updatePayload.name = patch.name;
    if (patch.is_active !== undefined) updatePayload.is_active = patch.is_active;
    if (patch.code !== undefined) {
      updatePayload.code = patch.code;
      updatePayload.code_norm = newCodeNorm;
    }

    if (isCodeChanging && newResRef) {
      tx.create(newResRef, { location_id: id });
      tx.update(locRef, updatePayload);
      const oldResKey = `${warehouseId}__${locData.code_norm}`;
      const oldResRef = db.collection('Companies').doc(cc).collection('LocationCodes').doc(oldResKey);
      tx.delete(oldResRef);
    } else {
      tx.update(locRef, updatePayload);
    }

    return { ...locData, ...updatePayload, id } as LocationMaster;
  });
}

export async function listLocations(
  db: FirebaseFirestore.Firestore,
  cc: string,
  actor: LocationActor,
  warehouseId: string
): Promise<LocationMaster[]> {
  const switchOn = await readBranchSwitch(db, cc);

  const whRef = db.collection('Companies').doc(cc).collection('Inventory_Lists').doc(warehouseId);
  const whSnap = await whRef.get();
  if (!whSnap.exists || whSnap.data()?.is_deleted === true) {
    throw new LocationServiceError('WAREHOUSE_NOT_FOUND', 404, '지정된 창고가 존재하지 않거나 삭제되었습니다.');
  }

  const whData = whSnap.data() || {};
  const whBranchUid = typeof whData.branch_uid === 'string' && whData.branch_uid.trim() !== ''
    ? whData.branch_uid.trim()
    : null;

  assertBranchAccess(switchOn, actor, whBranchUid);

  const snap = await db.collection('Companies').doc(cc).collection('Locations')
    .where('warehouse_id', '==', warehouseId)
    .get();

  const items = snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as LocationMaster));
  items.sort((a, b) => (a.code_norm || '').localeCompare(b.code_norm || ''));
  return items;
}
