import { normalizeDriverPhone } from '@/services/logistics/fleet';
import { canSeeDoc } from '@/lib/branch/branchScope';
import { docBranchUid } from '@/lib/branch/docBranch';
import { err } from '@/services/logistics/dispatchSheets';

export type ParsedDriverInput =
  | { source: 'ID'; driver_id: string }
  | { source: 'NEW'; name: string; phone: string; save: boolean }
  | { source: 'SHEET' };

export interface ResolveDriverContext {
  driverSnap: any | null;
  sheet: any;
  switchOn: boolean;
  actor: { uid: string; userData: any };
  newDriverRef: any | null;
  nowDate: Date;
}

export interface ResolveDriverResult {
  driver_id: string | null;
  driver_snapshot: { name: string; phone: string };
  create: { ref: any; data: any } | null;
}

const DRIVER_ID_REGEX = /^[A-Za-z0-9_-]{1,64}$/;

export function parseDriverInput(input: any): ParsedDriverInput {
  const hasDriverId =
    input !== null &&
    typeof input === 'object' &&
    input.driver_id !== undefined;

  const hasDriver =
    input !== null &&
    typeof input === 'object' &&
    input.driver !== undefined;

  if (hasDriverId && hasDriver) {
    throw err('기사 ID와 신규 기사 정보는 동시에 전달할 수 없습니다.', 400, 'DRIVER_INPUT_CONFLICT');
  }

  if (hasDriverId) {
    if (typeof input.driver_id !== 'string' || !DRIVER_ID_REGEX.test(input.driver_id)) {
      throw err('기사 ID 형식이 올바르지 않습니다.', 400, 'DRIVER_ID_INVALID');
    }
    return { source: 'ID', driver_id: input.driver_id };
  }

  if (hasDriver) {
    if (!input.driver || typeof input.driver !== 'object' || Array.isArray(input.driver)) {
      throw err('기사 정보 형식이 올바르지 않습니다.', 400, 'DRIVER_INPUT_INVALID');
    }
    const allowedKeys = ['name', 'phone', 'save'];
    for (const key of Object.keys(input.driver)) {
      if (!allowedKeys.includes(key)) {
        throw err(`알 수 없는 기사 필드가 포함되어 있습니다: ${key}`, 400, 'UNKNOWN_FIELD');
      }
    }

    if (typeof input.driver.name !== 'string') {
      throw err('기사 이름은 1~30자여야 합니다.', 400, 'DRIVER_NAME_INVALID');
    }
    const trimmedName = input.driver.name.trim();
    if (trimmedName.length < 1 || trimmedName.length > 30) {
      throw err('기사 이름은 1~30자여야 합니다.', 400, 'DRIVER_NAME_INVALID');
    }

    const phone = normalizeDriverPhone(input.driver.phone);
    const save = input.driver.save === true;
    return {
      source: 'NEW',
      name: trimmedName,
      phone,
      save,
    };
  }

  return { source: 'SHEET' };
}

export function resolveDriver(
  parsed: ParsedDriverInput,
  ctx: ResolveDriverContext
): ResolveDriverResult {
  if (parsed.source === 'ID') {
    if (!ctx.driverSnap || !ctx.driverSnap.exists) {
      throw err('기사를 찾을 수 없습니다.', 404, 'DRIVER_NOT_FOUND');
    }
    const dData = ctx.driverSnap.data();
    if (!canSeeDoc(ctx.actor.userData, ctx.switchOn, dData, ctx.actor.uid)) {
      throw err('기사를 찾을 수 없습니다.', 404, 'DRIVER_NOT_FOUND');
    }
    if (dData.is_active === false) {
      throw err('비활성화된 기사입니다.', 409, 'DRIVER_INACTIVE');
    }
    return {
      driver_id: parsed.driver_id,
      driver_snapshot: { name: dData.name, phone: dData.phone },
      create: null,
    };
  }

  if (parsed.source === 'NEW') {
    if (parsed.save && ctx.newDriverRef) {
      const vSnap = ctx.sheet.vehicle_snapshot;
      const isHired = Boolean(vSnap && vSnap.ownership === 'HIRED');
      const vendorName = isHired && vSnap && vSnap.vendor_name ? vSnap.vendor_name : null;
      const branchUid = docBranchUid({ actor: ctx.actor.userData });

      const newDriverDoc = {
        id: ctx.newDriverRef.id,
        name: parsed.name,
        phone: parsed.phone,
        vendor_name: vendorName,
        user_uid: null,
        is_active: true,
        deactivated_at: null,
        branch_uid: branchUid,
        created_at: ctx.nowDate,
        created_by: ctx.actor.uid,
        updated_at: ctx.nowDate,
        updated_by: ctx.actor.uid,
      };

      return {
        driver_id: ctx.newDriverRef.id,
        driver_snapshot: { name: parsed.name, phone: parsed.phone },
        create: { ref: ctx.newDriverRef, data: newDriverDoc },
      };
    }

    return {
      driver_id: null,
      driver_snapshot: { name: parsed.name, phone: parsed.phone },
      create: null,
    };
  }

  const sSnap = ctx.sheet.driver_snapshot;
  const sName = sSnap && typeof sSnap.name === 'string' ? sSnap.name.trim() : '';
  const sPhone = sSnap && typeof sSnap.phone === 'string' ? sSnap.phone.trim() : '';

  if (!sName || !sPhone) {
    throw err('기사 정보가 지정되지 않았습니다.', 400, 'DRIVER_REQUIRED');
  }

  const driverId =
    ctx.sheet.driver_id !== undefined && ctx.sheet.driver_id !== null
      ? ctx.sheet.driver_id
      : null;

  return {
    driver_id: driverId,
    driver_snapshot: { name: sSnap.name, phone: sSnap.phone },
    create: null,
  };
}
