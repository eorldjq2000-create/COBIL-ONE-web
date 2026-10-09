// 사장님 미결 4건 추천 기본값 설정 상수 (PRD §7)
export const CLIENT_PRICE_POLICY = {
  DISCOUNT_MODE: 'B', // 고정 단가 + "기준가 - N%" 등록 시 금액 환산 저장
  ALLOW_FREE_ITEM_KEY: true, // 자체 품목코드(F 키) 허용
  WRITE_PERMISSION_RULE: 'SALES_AND_APPROVE_ORDERS', // master/admin 또는 canWriteSales + canApproveOrders
  RETROACTIVE_APPLY: false, // 기존 수주 소급 없음(스냅샷)
} as const;

export interface PricePeriod {
  version: number; unit_price: number; valid_from: string; valid_to: string | null; note?: string; by?: string; at?: string;
  contract_id?: string; contract_no?: string; resumed_by_contract?: string;
}

export interface ClientPriceDoc {
  id: string; client_id: string; client_name: string; item_key: string; item_id?: string | null;
  sku_code?: string | null; item_name: string; periods: PricePeriod[]; rev: number;
  company_code: string; created_at?: unknown; updated_at?: unknown; updated_by?: string;
}

export interface ApplyPeriodInput {
  unit_price: number; valid_from: string; valid_to?: string | null; note?: string; by?: string; at?: string;
}

export class ClientPriceError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
    this.name = 'ClientPriceError';
  }
}

export function priceDocId(clientId: string, itemKey: string): string {
  return `${encodeURIComponent(clientId)}|${encodeURIComponent(itemKey)}`;
}

export function isValidDateString(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

export function addDays(dateStr: string, n: number): string {
  if (!isValidDateString(dateStr)) throw new ClientPriceError('INVALID_PERIOD', `올바르지 않은 날짜: ${dateStr}`);
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  date.setUTCDate(date.getUTCDate() + n);
  const resY = date.getUTCFullYear();
  const resM = String(date.getUTCMonth() + 1).padStart(2, '0');
  const resD = String(date.getUTCDate()).padStart(2, '0');
  return `${resY}-${resM}-${resD}`;
}

export function itemPriceKey(master: { id?: string; sku_code?: string } | null, priceKey?: string | null): string | null {
  if (master && (master.sku_code || master.id)) {
    return `M:${master.sku_code || master.id}`;
  }
  if (priceKey) {
    const trimmed = priceKey.trim().toUpperCase();
    if (!trimmed) return null;
    const code = trimmed.startsWith('F:') ? trimmed.slice(2) : trimmed;
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(code)) {
      throw new ClientPriceError('INVALID_INPUT', '자체 품목코드는 1~40자의 영문, 숫자, 하이픈, 밑줄만 허용됩니다.');
    }
    return `F:${code}`;
  }
  return null;
}

export function calculateDiscountedPrice(basePrice: number, discountPercent: number): number {
  if (!Number.isFinite(basePrice) || basePrice < 0) return 0;
  const pct = Math.max(0, Math.min(100, discountPercent));
  return Math.floor(basePrice * (1 - pct / 100));
}

export function generateDiscountNote(basePrice: number, discountPercent: number, discountedPrice: number): string {
  return `기준가 ${basePrice.toLocaleString()}원 -${discountPercent}% → ${discountedPrice.toLocaleString()}원 (등록 시점 환산)`;
}

export function resolvePeriod(periods: PricePeriod[] | undefined, todayKst: string): PricePeriod | null {
  if (!Array.isArray(periods) || periods.length === 0) return null;
  const matches = periods.filter(p => p.valid_from <= todayKst && (p.valid_to === null || todayKst <= p.valid_to));
  if (matches.length === 0) return null;
  return matches.sort((a, b) => b.version - a.version)[0];
}

function checkPeriodOverlap(aFrom: string, aTo: string | null, bFrom: string, bTo: string | null): boolean {
  const aEnd = aTo ?? '9999-12-31';
  const bEnd = bTo ?? '9999-12-31';
  const start = aFrom > bFrom ? aFrom : bFrom;
  const end = aEnd < bEnd ? aEnd : bEnd;
  return start <= end;
}

export function applyPeriod(
  existingPeriods: PricePeriod[],
  next: ApplyPeriodInput,
  todayKst: string,
  targetRev: number,
  editVersion?: number,
  opts?: { contractId?: string }
): { periods: PricePeriod[]; autoClosedPeriod?: PricePeriod; updatedPeriod: PricePeriod } {
  if (!Number.isInteger(next.unit_price) || next.unit_price < 1 || next.unit_price > 1_000_000_000) {
    throw new ClientPriceError('INVALID_PRICE', '단가는 1 이상 10억 이하의 정수여야 합니다.');
  }
  if (!isValidDateString(next.valid_from)) throw new ClientPriceError('INVALID_PERIOD', '시작일이 올바르지 않습니다.');
  const nextTo = next.valid_to || null;
  if (nextTo && !isValidDateString(nextTo)) throw new ClientPriceError('INVALID_PERIOD', '종료일이 올바르지 않습니다.');
  if (nextTo && next.valid_from > nextTo) throw new ClientPriceError('INVALID_PERIOD', '시작일이 종료일보다 늦을 수 없습니다.');

  let periods = [...existingPeriods];
  let autoClosedPeriod: PricePeriod | undefined;
  let updatedPeriod: PricePeriod;

  if (editVersion !== undefined) {
    const idx = periods.findIndex(p => p.version === editVersion);
    if (idx === -1) throw new ClientPriceError('PRICE_NOT_FOUND', '수정할 단가 기간을 찾을 수 없습니다.');
    const current = periods[idx];

    if (current.contract_id && opts?.contractId !== current.contract_id) {
      throw new ClientPriceError('CONTRACT_LOCKED', '계약으로 정해진 단가 기간은 계약 화면에서만 바꿀 수 있습니다.');
    }

    if (current.valid_from <= todayKst) {
      if (next.unit_price !== current.unit_price) throw new ClientPriceError('PERIOD_ALREADY_STARTED', '시작된 기간의 단가는 변경할 수 없습니다.');
      if (next.valid_from !== current.valid_from) throw new ClientPriceError('PERIOD_ALREADY_STARTED', '시작된 기간의 시작일은 변경할 수 없습니다.');
      if (nextTo === null) throw new ClientPriceError('PERIOD_ALREADY_STARTED', '시작된 기간은 무기한으로 연장할 수 없습니다.');
      if (current.valid_to !== null && nextTo > current.valid_to) throw new ClientPriceError('PERIOD_ALREADY_STARTED', '시작된 기간은 단축만 허용됩니다.');
      if (nextTo < todayKst) throw new ClientPriceError('PERIOD_ALREADY_STARTED', '종료일은 오늘 이전으로 설정할 수 없습니다.');
    } else if (next.valid_from < todayKst) {
      throw new ClientPriceError('PERIOD_ALREADY_STARTED', '시작일은 오늘 이전으로 설정할 수 없습니다.');
    }

    for (let i = 0; i < periods.length; i++) {
      if (i === idx) continue;
      if (checkPeriodOverlap(next.valid_from, nextTo, periods[i].valid_from, periods[i].valid_to)) {
        throw new ClientPriceError('PRICE_PERIOD_OVERLAP', '수정한 기간이 기존 다른 단가 기간과 겹칩니다.');
      }
    }

    updatedPeriod = {
      ...current, version: targetRev, unit_price: next.unit_price, valid_from: next.valid_from, valid_to: nextTo,
      note: next.note, by: next.by, at: next.at,
    };
    periods[idx] = updatedPeriod;
  } else {
    if (next.valid_from < todayKst) {
      throw new ClientPriceError('PERIOD_ALREADY_STARTED', '새 기간의 시작일은 오늘 이전으로 설정할 수 없습니다.');
    }
    if (nextTo === null) {
      const openIdx = periods.findIndex(p => p.valid_to === null);
      if (openIdx !== -1) {
        const openP = periods[openIdx];
        if (openP.valid_from < next.valid_from) {
          if (openP.contract_id && opts?.contractId !== openP.contract_id) {
            throw new ClientPriceError('CONTRACT_LOCKED', '계약으로 정해진 단가 기간은 계약 화면에서만 바꿀 수 있습니다.');
          }
          const autoCloseTo = addDays(next.valid_from, -1);
          if (autoCloseTo < todayKst) {
            throw new ClientPriceError('PERIOD_ALREADY_STARTED', '자동 종료일은 오늘 이전이 될 수 없습니다.');
          }
          autoClosedPeriod = { ...openP, valid_to: autoCloseTo };
          periods[openIdx] = autoClosedPeriod;
        } else {
          throw new ClientPriceError('PRICE_PERIOD_OVERLAP', '기존 열린 기간보다 이전 또는 같은 날짜로 시작할 수 없습니다.');
        }
      }
    }

    for (const p of periods) {
      if (checkPeriodOverlap(next.valid_from, nextTo, p.valid_from, p.valid_to)) {
        throw new ClientPriceError('PRICE_PERIOD_OVERLAP', `기간이 기존 단가(${p.valid_from} ~ ${p.valid_to ?? '무기한'})와 겹칩니다.`);
      }
    }

    updatedPeriod = {
      version: targetRev, unit_price: next.unit_price, valid_from: next.valid_from, valid_to: nextTo,
      note: next.note, by: next.by, at: next.at,
    };
    periods.push(updatedPeriod);
  }

  if (periods.length > 20) {
    const pruneIdx = periods.findIndex(p => p.valid_to !== null && p.valid_to < todayKst);
    if (pruneIdx !== -1) {
      periods.splice(pruneIdx, 1);
    } else {
      throw new ClientPriceError('PRICE_PERIODS_LIMIT', '등록 가능한 유효 기간 수(20개)를 초과했습니다.');
    }
  }

  return { periods, autoClosedPeriod, updatedPeriod };
}
