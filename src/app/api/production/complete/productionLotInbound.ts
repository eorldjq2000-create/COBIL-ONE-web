import { LotGuardError } from '@/lib/inventory/lots/lotGuard';
import {
  prepareLotInboundInTx,
  writeLotInboundInTx,
  type PreparedLotInbound,
} from '@/lib/inventory/lots/lotInbound';

export interface PrepareProductionLotInboundParams {
  company_code: string;
  warehouseId: string;
  itemId?: string;
  itemSnapshot?: any;
  goodQty: number;
  lots?: any[] | null;
  inboundId: string;
  nowMs?: number;
}

export interface WriteProductionLotInboundContext {
  company_code: string;
  warehouseId: string;
  itemId: string;
  itemName: string;
  inboundId: string;
  branch_uid?: string;
  uid: string;
  nowMs?: number;
}

export async function prepareProductionLotInbound(
  tx: any,
  db: any,
  params: PrepareProductionLotInboundParams,
  mismatchCtx?: { itemId: string },
  prodResult?: { lots_created?: any[]; lot_unassigned_inbound?: boolean }
): Promise<PreparedLotInbound> {
  const { company_code, warehouseId, itemId, itemSnapshot, goodQty, lots, inboundId, nowMs } = params;
  if (!itemSnapshot) {
    if (Array.isArray(lots) && lots.length > 0) {
      throw new LotGuardError('LOT_NOT_TRACKED', 400);
    }
    return {
      lotsCreated: [],
      unassigned: false,
      goodQty,
      isFood: false,
      skipLegacy: false,
      lines: [],
    };
  }

  const finalItemId = itemId || itemSnapshot?.id || '';
  if (mismatchCtx && finalItemId) {
    mismatchCtx.itemId = finalItemId;
  }

  const prep = await prepareLotInboundInTx(tx, db, {
    company_code,
    warehouseId,
    itemId: finalItemId,
    itemSnapshot,
    goodQty,
    lots,
    inboundId,
    inboundKind: 'PRODUCTION',
    nowMs,
  });

  if (prodResult) {
    if (prep.lotsCreated && prep.lotsCreated.length > 0) {
      prodResult.lots_created = prep.lotsCreated;
    }
    if (prep.unassigned) {
      prodResult.lot_unassigned_inbound = true;
    }
  }

  return prep;
}

export function buildProductInboundLotArgs(prodLotPrep?: PreparedLotInbound) {
  if (!prodLotPrep?.lotPlan) return {};
  return {
    lotPlan: prodLotPrep.lotPlan,
    lotCtx: prodLotPrep.lotCtx,
    lotPurpose: 'INBOUND' as const,
  };
}

export function writeProductionLotInbound(
  tx: any,
  companyRef: any,
  prepared: PreparedLotInbound | undefined,
  context: WriteProductionLotInboundContext
): void {
  if (!prepared) return;
  writeLotInboundInTx(tx, companyRef, prepared, {
    ...context,
    inboundKind: 'PRODUCTION',
  });
}
