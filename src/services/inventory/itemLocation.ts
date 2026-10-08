import type { Transaction } from 'firebase-admin/firestore';
import { isCompanyWide, allowedBranchUids, normalizeBranchValue } from '@/lib/branch/branchScope';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { tryNormalizeLocationCode } from '@/lib/inventory/locations/locationCode';
import type { LocationActor } from './locationService';

export class ItemLocationError extends Error {
  code: string;
  status: number;

  constructor(code: string, status: number, message: string) {
    super(message);
    this.name = 'ItemLocationError';
    this.code = code;
    this.status = status;
  }
}

function assertBranchAccess(
  switchOn: boolean,
  actor: LocationActor,
  whBranchUid: string | null
): void {
  if (!switchOn || isCompanyWide(actor)) return;
  const allowed = allowedBranchUids(actor);
  const normalizedWhBranch = normalizeBranchValue(whBranchUid);
  if (!normalizedWhBranch || !allowed.includes(normalizedWhBranch)) {
    throw new ItemLocationError('BRANCH_FORBIDDEN', 403, '해당 지점의 창고에 접근할 권한이 없습니다.');
  }
}

export async function readLocationForItem(
  tx: Transaction | null,
  db: any,
  cc: string,
  listId: string,
  locationId: string,
  actor?: LocationActor | any
): Promise<{ id: string; code: string }> {
  const locRef = db.collection('Companies').doc(cc).collection('Locations').doc(locationId);
  const locSnap = tx ? await tx.get(locRef) : await locRef.get();

  if (!locSnap || !locSnap.exists) {
    throw new ItemLocationError('LOCATION_NOT_FOUND', 400, '지정된 보관 위치를 찾을 수 없습니다.');
  }

  const locData = (locSnap.data() || {}) as Record<string, unknown>;

  if (locData.warehouse_id !== listId) {
    throw new ItemLocationError('LOCATION_OTHER_WAREHOUSE', 400, '다른 창고의 보관 위치입니다.');
  }

  if (locData.is_active !== true) {
    throw new ItemLocationError('LOCATION_INACTIVE', 400, '사용 중지된 보관 위치입니다.');
  }

  if (actor) {
    const switchOn = await readBranchSwitch(db, cc);
    const locBranchUid = typeof locData.branch_uid === 'string' && locData.branch_uid.trim() !== ''
      ? locData.branch_uid.trim()
      : null;
    assertBranchAccess(switchOn, actor, locBranchUid);
  }

  return {
    id: locSnap.id,
    code: String(locData.code || ''),
  };
}

export function applyLocation(
  update: Record<string, unknown>,
  loc: { id: string; code: string }
): void {
  update.location_id = loc.id;
  update.location = loc.code;
}

export function detachOnTextEdit(update: Record<string, unknown>): void {
  if ('location' in update && !('location_id' in update)) {
    update.location_id = null;
  }
}

export function matchLocationByCode<T extends {
  id: string;
  code: string;
  code_norm?: string;
  is_active?: boolean;
  warehouse_id?: string;
}>(
  locations: T[],
  rawText: unknown,
  warehouseId?: string
): T | null {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    return null;
  }
  const normResult = tryNormalizeLocationCode(rawText);
  if (!normResult.ok) {
    return null;
  }
  const targetNorm = normResult.code;

  const matches = locations.filter((loc) => {
    if (loc.is_active === false) return false;
    if (warehouseId && loc.warehouse_id && loc.warehouse_id !== warehouseId) return false;
    if (loc.code_norm) return loc.code_norm === targetNorm;
    const norm = tryNormalizeLocationCode(loc.code);
    return norm.ok && norm.code === targetNorm;
  });

  return matches.length === 1 ? matches[0] : null;
}

export async function handleItemLocationUpdate(
  tx: Transaction | null,
  db: any,
  cc: string,
  listId: string,
  updateData: Record<string, unknown>,
  updatePayload: Record<string, unknown>,
  actor?: any
): Promise<void> {
  if (typeof updateData.location_id === 'string' && updateData.location_id.trim() !== '') {
    const loc = await readLocationForItem(tx, db, cc, listId, updateData.location_id.trim(), actor);
    applyLocation(updatePayload, loc);
  } else if (updateData.location_id === null) {
    updatePayload.location_id = null;
  } else if ('location' in updateData && !('location_id' in updateData)) {
    detachOnTextEdit(updateData);
    updatePayload.location_id = null;
  }
}
