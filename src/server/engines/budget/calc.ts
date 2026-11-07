import { HttpError } from '../../http/errors';

export type ControlMode = 'NONE' | 'WARN' | 'BLOCK';
export type BudgetLevel = 'NONE' | 'NOTIFY' | 'WARN' | 'BLOCK';
export const MAX_MONEY = BigInt('9223372036854775807');
const MIN_MONEY = -MAX_MONEY - BigInt(1);
const ZERO = BigInt(0);

export function money(value: string): bigint {
  if (typeof value !== 'string' || !/^-?\d{1,19}$/.test(value)) {
    throw new HttpError(400, 'INVALID_MONEY', '금액은 원 단위 정수 문자열이어야 합니다');
  }
  return checked(BigInt(value));
}

export function checked(value: bigint): bigint {
  if (value < MIN_MONEY || value > MAX_MONEY) {
    throw new HttpError(400, 'AMOUNT_OUT_OF_RANGE', '금액이 허용 범위를 초과했습니다');
  }
  return value;
}

// Ported from src/lib/finance/budgetControl.ts:25,35-39,92-119.
// Keep the old floor-to-tenths rule, including negative credits, without Number arithmetic.
function percentage(actual: bigint, allocated: bigint): string | null {
  if (allocated === ZERO) return null;
  const scaled = actual * BigInt(1000);
  let tenths = scaled / allocated;
  if (scaled < ZERO && scaled % allocated !== ZERO) tenths -= BigInt(1);
  const absolute = tenths < ZERO ? -tenths : tenths;
  return `${tenths < ZERO ? '-' : ''}${absolute / BigInt(10)}.${absolute % BigInt(10)}`;
}

export function calculateBudget(input: {
  allocated: string; actual: string; requested?: string; controlMode: ControlMode;
}) {
  const allocated = money(input.allocated);
  const actual = money(input.actual);
  const requested = money(input.requested ?? '0');
  if (allocated < ZERO || requested < ZERO) {
    throw new HttpError(400, 'INVALID_MONEY', '예산과 요청 금액은 음수일 수 없습니다');
  }
  if (!['NONE', 'WARN', 'BLOCK'].includes(input.controlMode)) {
    throw new HttpError(409, 'INVALID_BUDGET_POLICY', '예산 통제 설정을 확인해 주세요');
  }
  const projected = checked(actual + requested);
  const remaining = checked(allocated - actual);
  let level: BudgetLevel = 'NONE';
  if (input.controlMode !== 'NONE') {
    if ((allocated > ZERO && projected >= allocated) || (allocated === ZERO && projected > ZERO)) {
      level = input.controlMode === 'BLOCK' ? 'BLOCK' : 'WARN';
    } else if (allocated > ZERO && projected * BigInt(100) >= allocated * BigInt(80)) {
      level = 'NOTIFY';
    }
  }
  return {
    allocated_krw: allocated.toString(), actual_krw: actual.toString(),
    requested_krw: requested.toString(), projected_krw: projected.toString(),
    remaining_krw: remaining.toString(), projected_remaining_krw: checked(allocated - projected).toString(),
    rate_pct: percentage(actual, allocated), projected_pct: percentage(projected, allocated),
    exceeded: projected > allocated, level,
  };
}
