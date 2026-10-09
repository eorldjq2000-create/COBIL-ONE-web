/**
 * capacityGuard.ts
 * 창고 입고 용량 초과 검사 및 응답 처리 가드
 */

import { NextResponse } from 'next/server';
import { getCapacityPolicy, type CapacityPolicy } from './capacityPolicy';
import { palletsFor, summarizeWarehouse, wouldExceed, type PalletItem } from './palletCapacity';

export interface InboundItemParam {
  itemId: string;
  qty: number;
}

export interface InboundCapacityCheckResult {
  over: boolean;
  policy: CapacityPolicy;
  capacity: number;
  used: number;
  incomingPallets: number;
}

export async function checkInboundCapacity(
  adminDb: any,
  cc: string,
  whId: string,
  incoming: InboundItemParam[]
): Promise<InboundCapacityCheckResult | null> {
  // ponytail: 트랜잭션 밖 검사라 동시 입고 경합은 근사
  if (!adminDb || !cc || !whId || !incoming || incoming.length === 0) {
    return null;
  }
  try {
    const companyRef = adminDb.collection('Companies').doc(cc);
    const [whSnap, policy] = await Promise.all([
      companyRef.collection('Inventory_Lists').doc(whId).get(),
      getCapacityPolicy(adminDb, cc),
    ]);

    if (!whSnap || !whSnap.exists) {
      return null;
    }
    const whData = typeof whSnap.data === 'function' ? whSnap.data() : whSnap.data;
    const rawCapacity = whData?.capacity_pallets;
    if (
      rawCapacity === undefined ||
      rawCapacity === null ||
      typeof rawCapacity !== 'number' ||
      Number.isNaN(rawCapacity) ||
      rawCapacity <= 0
    ) {
      return null;
    }
    const capacity = Math.floor(rawCapacity);

    const itemsColl = companyRef.collection('Lists').doc(whId).collection('Items');
    const itemsSnap = await itemsColl.get();
    const existingItems: PalletItem[] = [];
    const itemMap = new Map<string, PalletItem>();

    if (itemsSnap && !itemsSnap.empty) {
      itemsSnap.docs.forEach((d: any) => {
        const data = typeof d.data === 'function' ? d.data() : d.data || {};
        const it: PalletItem = {
          quantity: Number(data.quantity || 0),
          units_per_pallet:
            data.units_per_pallet !== undefined && data.units_per_pallet !== null
              ? Number(data.units_per_pallet)
              : null,
          is_deleted: data.is_deleted === true,
        };
        existingItems.push(it);
        itemMap.set(d.id, it);
        if (data.sku_code) {
          itemMap.set(data.sku_code, it);
        }
      });
    }

    const { usedPallets } = summarizeWarehouse(existingItems);

    let incomingPallets = 0;
    for (const inItem of incoming) {
      const positiveQty = Math.max(0, inItem.qty || 0);
      if (positiveQty <= 0) continue;
      const matched = itemMap.get(inItem.itemId);
      const upp = matched?.units_per_pallet;
      const pallets = palletsFor(positiveQty, upp);
      if (pallets !== null) {
        incomingPallets += pallets;
      }
    }

    const over = wouldExceed({
      capacity,
      used: usedPallets,
      incoming: incomingPallets,
    });

    return {
      over,
      policy,
      capacity,
      used: usedPallets,
      incomingPallets,
    };
  } catch (err) {
    console.error('[capacityGuard] checkInboundCapacity error:', err);
    return null;
  }
}

export function capacityResponse(
  result: InboundCapacityCheckResult | null | undefined
): NextResponse | null {
  if (!result || !result.over) {
    return null;
  }
  if (result.policy === 'BLOCK') {
    return NextResponse.json(
      {
        error: '창고 용량(파렛트)을 넘습니다.',
        code: 'CAPACITY_EXCEEDED',
        capacity: result.capacity,
        used: result.used,
        incomingPallets: result.incomingPallets,
      },
      { status: 409 }
    );
  }
  return null;
}
