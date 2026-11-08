import type { PoolClient } from 'pg';
import { uuid, date, unavailable } from './schema';

export interface ShiftCapacityRequest {
  companyId: string;
  branchId: string | null;
  starts_on: string;
  ends_on: string;
  shift_pattern_id?: string;
}

export async function readProductionShiftCapacity(_client: PoolClient, input: ShiftCapacityRequest): Promise<never> {
  uuid.parse(input.companyId);
  if (input.branchId !== null) uuid.parse(input.branchId);
  date.parse(input.starts_on);
  date.parse(input.ends_on);
  if (input.starts_on > input.ends_on || Date.parse(input.ends_on) - Date.parse(input.starts_on) > 365 * 86400000) {
    throw new RangeError('INVALID_SHIFT_PERIOD');
  }
  if (input.shift_pattern_id !== undefined) uuid.parse(input.shift_pattern_id);
  // H's module is absent in this lane. Do not guess its DTO, copy its ownership, or use
  // a dynamic import fallback. C/H must supply the actual same-client reader first.
  unavailable('SHIFT_CAPACITY_NOT_INTEGRATED');
}
