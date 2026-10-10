export interface SplitLotPlan {
  consumes: Array<{ lot_id: string; qty: number; [key: string]: unknown }>;
  unassigned_qty: number;
}

/**
 * 품목 단위 합산 계획을 창고 업데이트 줄들에 줄 순서대로 분배
 * 각 호출의 Σconsumes_i ≤ d_i, unassigned_i = d_i − Σconsumes_i 보장
 */
export function splitLotPlanForUpdates<T extends { shipQty?: number; qty?: number }>(
  plan: { consumes?: Array<{ lot_id: string; qty: number; [key: string]: unknown }>; unassigned_qty?: number } | null | undefined,
  updates: T[]
): SplitLotPlan[] {
  if (!Array.isArray(updates) || updates.length === 0) {
    return [];
  }
  if (!plan) {
    return updates.map((u) => ({
      consumes: [],
      unassigned_qty: Math.max(0, Number(u.shipQty ?? u.qty ?? 0)),
    }));
  }

  const remainingConsumes = (plan.consumes || []).map((c) => ({ ...c }));
  const result: SplitLotPlan[] = [];

  for (const upd of updates) {
    const d = Math.max(0, Number(upd.shipQty ?? upd.qty ?? 0));
    let needed = d;
    const curConsumes: Array<{ lot_id: string; qty: number; [key: string]: unknown }> = [];

    while (needed > 0 && remainingConsumes.length > 0) {
      const top = remainingConsumes[0];
      if (top.qty <= 0) {
        remainingConsumes.shift();
        continue;
      }
      const take = Math.min(needed, top.qty);
      curConsumes.push({ ...top, qty: take });
      top.qty -= take;
      needed -= take;
      if (top.qty <= 0) {
        remainingConsumes.shift();
      }
    }

    result.push({
      consumes: curConsumes,
      unassigned_qty: Math.max(0, needed),
    });
  }

  return result;
}
