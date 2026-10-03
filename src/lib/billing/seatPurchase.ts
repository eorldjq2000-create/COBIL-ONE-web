import crypto from 'crypto';
import { MODULE_IDS, ModuleId, getSeatPriceKey, getSeatIncludedKey } from './seatPolicy';

export function canonicalizeJson(val: unknown): string {
  if (val === null || typeof val !== 'object') return JSON.stringify(val);
  if (Array.isArray(val)) return `[${val.map((item) => canonicalizeJson(item)).join(',')}]`;
  const obj = val as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalizeJson(obj[k])}`).join(',')}}`;
}

export function hashSubscriptionIdempotencyKey(cCode: string, uid: string, key: string): string {
  return crypto.createHash('sha256').update(`${cCode}:${uid}:${key}`).digest('hex');
}

export function hashRequestBody(body: unknown): string {
  return crypto.createHash('sha256').update(canonicalizeJson(body)).digest('hex');
}

export function normalizePricingVersion(raw: unknown): string {
  if (raw === null || raw === undefined) return 'v0';
  if (typeof raw === 'object' && raw !== null) {
    const obj = raw as Record<string, unknown>;
    if (typeof obj.toMillis === 'function') {
      const ms = (obj.toMillis as () => number)();
      if (Number.isFinite(ms)) return String(ms);
    }
    if (typeof obj._seconds === 'number') {
      const sec = obj._seconds as number;
      const nano = typeof obj._nanoseconds === 'number' ? (obj._nanoseconds as number) : 0;
      return String(sec * 1000 + Math.floor(nano / 1000000));
    }
    if (raw instanceof Date) {
      const ms = raw.getTime();
      if (Number.isFinite(ms)) return String(ms);
    }
  }
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return String(Math.floor(raw));
  if (typeof raw === 'string') {
    if (/^\d+$/.test(raw.trim())) return raw.trim();
    if (raw.trim() === 'v0') return 'v0';
  }
  throw new Error('INVALID_PRICING_VERSION');
}

export interface ExtraSeatsValidationResult {
  valid: boolean;
  error?: string;
  status?: number;
  message?: string;
  module?: string;
  extraSeats: Record<string, number>;
  seatUnitPrices: Record<string, number>;
  seatAmount: number;
  pricingVersion: string;
}

export function validateAndCalculateExtraSeats(
  selectedMods: Record<string, boolean>,
  rawSeats: unknown,
  pricingCfg: Record<string, unknown>
): ExtraSeatsValidationResult {
  let pricingVersion = 'v0';
  try {
    pricingVersion = normalizePricingVersion(pricingCfg['updatedAt'] ?? pricingCfg.updated_at);
  } catch {
    return {
      valid: false, error: 'INVALID_PRICING_VERSION', status: 400,
      message: '가격 정보 버전이 올바르지 않습니다.',
      extraSeats: {}, seatUnitPrices: {}, seatAmount: 0, pricingVersion: 'v0',
    };
  }

  const extraSeats: Record<string, number> = {};
  const seatUnitPrices: Record<string, number> = {};
  let seatAmount = 0;

  if (rawSeats !== undefined && rawSeats !== null) {
    if (typeof rawSeats !== 'object' || Array.isArray(rawSeats)) {
      return {
        valid: false, error: 'EXTRA_SEATS_INVALID', status: 400,
        message: '추가 좌석 정보가 올바르지 않습니다.',
        extraSeats: {}, seatUnitPrices: {}, seatAmount: 0, pricingVersion,
      };
    }
    const extraObj = rawSeats as Record<string, unknown>;
    const allowed = new Set<string>(MODULE_IDS);

    for (const [modId, countVal] of Object.entries(extraObj)) {
      if (!allowed.has(modId)) {
        return {
          valid: false, error: 'EXTRA_SEATS_INVALID', status: 400,
          message: `알 수 없는 모듈입니다: ${modId}`,
          extraSeats: {}, seatUnitPrices: {}, seatAmount: 0, pricingVersion,
        };
      }
      if (typeof countVal !== 'number' || !Number.isInteger(countVal) || countVal < 0 || countVal > 500) {
        return {
          valid: false, error: 'EXTRA_SEATS_INVALID', status: 400,
          message: `모듈(${modId}) 추가 인원은 0~500 사이 정수여야 합니다.`,
          extraSeats: {}, seatUnitPrices: {}, seatAmount: 0, pricingVersion,
        };
      }
      if (countVal > 0) {
        if (!selectedMods[modId]) {
          return {
            valid: false, error: 'EXTRA_SEATS_INVALID', status: 400,
            message: `미구독 모듈(${modId})에는 추가 좌석을 구매할 수 없습니다.`,
            extraSeats: {}, seatUnitPrices: {}, seatAmount: 0, pricingVersion,
          };
        }
        const unitPrice = Number(pricingCfg[getSeatPriceKey(modId as ModuleId)] || 0);
        if (unitPrice === 0) {
          return {
            valid: false, error: 'EXTRA_SEATS_NOT_FOR_SALE', status: 409, module: modId,
            message: `모듈(${modId})은 추가 좌석을 판매하지 않습니다.`,
            extraSeats: {}, seatUnitPrices: {}, seatAmount: 0, pricingVersion,
          };
        }
        extraSeats[modId] = countVal;
        seatUnitPrices[modId] = unitPrice;
        seatAmount += countVal * unitPrice;
      } else {
        extraSeats[modId] = 0;
      }
    }
  }

  for (const m of MODULE_IDS) {
    if (selectedMods[m] && extraSeats[m] === undefined) {
      extraSeats[m] = 0;
      seatUnitPrices[m] = Number(pricingCfg[getSeatPriceKey(m)] || 0);
    }
  }

  return { valid: true, extraSeats, seatUnitPrices, seatAmount, pricingVersion };
}

export function checkCapacityAgainstUsage(
  selectedMods: Record<string, boolean>,
  extraSeats: Record<string, number>,
  companyData: Record<string, unknown>,
  pricingCfg: Record<string, unknown>,
  tally: Record<ModuleId, { assigned: number; pending: number; used: number }>
): { ok: boolean; failedModule?: string; capacity?: number; required?: number } {
  for (const m of MODULE_IDS) {
    if (!selectedMods[m]) continue;
    const rawInc = pricingCfg[getSeatIncludedKey(m)];
    const included = typeof rawInc === 'number' ? rawInc : 5;
    const extra = extraSeats[m] || 0;
    const capacity = included + extra;
    const used = tally[m]?.used ?? 0;
    if (capacity < used) {
      return { ok: false, failedModule: m, capacity, required: used };
    }
  }
  return { ok: true };
}

export function unionPayerModuleAccess<T extends { uid?: string; id?: string; moduleAccess?: unknown }>(
  users: T[],
  payerUid: string,
  candMods: string[]
): T[] {
  return users.map((u) => {
    const id = u.uid || u.id;
    if (id === payerUid && Array.isArray(u.moduleAccess)) {
      return { ...u, moduleAccess: Array.from(new Set([...(u.moduleAccess as string[]), ...candMods])) };
    }
    return u;
  });
}
