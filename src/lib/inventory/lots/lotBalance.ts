/**
 * LOT 잔량 및 정합성 계산 순수 함수 (설계 259행 · 414행)
 * 목록, 추천, 판정, 리포트에서 공통으로 호출하여 장부 잔량과 카운터를 단일 기준으로 계산한다.
 */

export interface LotBalanceItemInput {
  quantity?: number;
  lot_assigned_qty?: number;
  is_food?: boolean;
  lot_legacy_open?: number;
  lot_counter_mismatch?: boolean;
  auto_out_pending?: number;
}

export interface LotDocInput {
  id?: string;
  lot_scheme?: string;
  lot_remaining_qty?: number;
  is_open?: boolean;
  quantity?: number;
  [key: string]: unknown;
}

export interface LotBalanceResult {
  assigned: number;
  unassigned: number;
  unconfirmed_food: number;
  legacy_open: number;
  auto_out_pending: number;
  counter_mismatch: boolean;
  sigma: number;
}

export function computeLotBalance(
  item: LotBalanceItemInput | null | undefined,
  lots: LotDocInput[] = []
): LotBalanceResult {
  const Q = item?.quantity ?? 0;
  const A = item?.lot_assigned_qty ?? 0;
  const isFood = Boolean(item?.is_food);
  const unassigned = Math.max(0, Q - A);
  const unconfirmed_food = isFood ? unassigned : 0;
  const legacy_open = item?.lot_legacy_open ?? 0;
  const auto_out_pending = item?.auto_out_pending ?? 0;

  // 옛 LOT 은 제외하고 V2 LOT 잔량만 합산
  let sigma = 0;
  for (const lot of lots) {
    if (lot.lot_scheme === 'V2') {
      sigma += Math.max(0, lot.lot_remaining_qty ?? 0);
    }
  }

  const counter_mismatch =
    Boolean(item?.lot_counter_mismatch) || sigma !== A;

  return {
    assigned: A,
    unassigned,
    unconfirmed_food,
    legacy_open,
    auto_out_pending,
    counter_mismatch,
    sigma,
  };
}
