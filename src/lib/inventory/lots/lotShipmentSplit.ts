export interface SplitLotPlan {
  consumes: Array<{ lot_id: string; qty: number; [key: string]: unknown }>;
  unassigned_qty: number;
}

/**
 * 품목 단위 합산 계획을 창고 업데이트 줄들에 줄 순서대로 분배
 * 1. 각 줄이 요청한 lots를 그 줄에 먼저 (합산 계획의 consumes 안에서)
 * 2. 계획에 남은 consumes는 줄 순서대로 빈 자리에
 * 3. unassigned_i = d_i − Σconsumes_i
 * 각 호출의 Σconsumes_i ≤ d_i, 합계 = 원 계획 보장
 */
export function splitLotPlanForUpdates<T extends { shipQty?: number; qty?: number; lots?: Array<{ lot_id: string; qty: number }> }>(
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
  const neededArr: number[] = [];
  const lineConsumesArr: Array<Array<{ lot_id: string; qty: number; [key: string]: unknown }>> = [];

  for (let i = 0; i < updates.length; i++) {
    const d = Math.max(0, Number(updates[i].shipQty ?? updates[i].qty ?? 0));
    neededArr.push(d);
    lineConsumesArr.push([]);
  }

  // 1단계: 각 줄이 명시적으로 요청한 lots를 그 줄에 먼저 배정
  for (let i = 0; i < updates.length; i++) {
    const upd = updates[i];
    if (!Array.isArray(upd.lots) || upd.lots.length === 0) continue;

    for (const reqLot of upd.lots) {
      if (neededArr[i] <= 0) break;
      let reqQty = Math.min(neededArr[i], Number(reqLot.qty) || 0);
      if (reqQty <= 0) continue;

      for (const poolConsume of remainingConsumes) {
        if (poolConsume.qty <= 0) continue;
        if (poolConsume.lot_id === reqLot.lot_id) {
          const take = Math.min(reqQty, poolConsume.qty);
          poolConsume.qty -= take;
          neededArr[i] -= take;
          reqQty -= take;

          const existing = lineConsumesArr[i].find((c) => c.lot_id === reqLot.lot_id);
          if (existing) {
            existing.qty += take;
          } else {
            lineConsumesArr[i].push({ ...poolConsume, lot_id: reqLot.lot_id, qty: take });
          }

          if (reqQty <= 0 || neededArr[i] <= 0) break;
        }
      }
    }
  }

  // 2단계: 남은 consumes를 줄 순서대로 필요한 빈 자리에 배정
  let poolIdx = 0;
  for (let i = 0; i < updates.length; i++) {
    while (neededArr[i] > 0 && poolIdx < remainingConsumes.length) {
      const top = remainingConsumes[poolIdx];
      if (top.qty <= 0) {
        poolIdx++;
        continue;
      }
      const take = Math.min(neededArr[i], top.qty);
      top.qty -= take;
      neededArr[i] -= take;

      const existing = lineConsumesArr[i].find((c) => c.lot_id === top.lot_id);
      if (existing) {
        existing.qty += take;
      } else {
        lineConsumesArr[i].push({ ...top, qty: take });
      }

      if (top.qty <= 0) {
        poolIdx++;
      }
    }
  }

  // 3단계: 각 줄의 unassigned_qty = neededArr[i]
  for (let i = 0; i < updates.length; i++) {
    result.push({
      consumes: lineConsumesArr[i],
      unassigned_qty: Math.max(0, neededArr[i]),
    });
  }

  return result;
}

