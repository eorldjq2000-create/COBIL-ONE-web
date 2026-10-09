import { NextResponse } from 'next/server';
import { isLotItem, LotGuardError } from '@/lib/inventory/lots/lotGuard';
import {
  prepareLotInboundInTx,
  writeLotInboundInTx,
  type PreparedLotInbound,
} from '@/lib/inventory/lots/lotInbound';

export function hasInboundLots(raw?: any): boolean {
  if (raw === undefined || raw === null) return false;
  if (Array.isArray(raw)) return raw.length > 0;
  return true;
}

export function hashInboundLots(inboundLots?: any): string {
  if (!inboundLots) return '';
  if (Array.isArray(inboundLots) && inboundLots.length === 0) return '';
  try {
    if (Array.isArray(inboundLots)) {
      const sorted = [...inboundLots].sort((a: any, b: any) =>
        String(a?.lot_number || '').localeCompare(String(b?.lot_number || ''))
      );
      return JSON.stringify(sorted);
    }
    return JSON.stringify(inboundLots);
  } catch {
    return '';
  }
}

export function checkInboundLotsPreTx(
  type: string | undefined,
  inboundLots?: any
): NextResponse | null {
  if (type !== 'IN' && hasInboundLots(inboundLots)) {
    return NextResponse.json(
      { success: false, error: 'INBOUND_LOTS_NOT_ALLOWED', code: 'INBOUND_LOTS_NOT_ALLOWED' },
      { status: 400 }
    );
  }
  return null;
}

export function assertInboundLotFieldsInTx(
  type: string | undefined,
  lots: any,
  inboundLots: any,
  itemData: any
): void {
  if (type === 'IN' && hasInboundLots(lots)) {
    throw new LotGuardError('LOT_FIELD_MISMATCH', 400);
  }
  if (hasInboundLots(inboundLots) && !isLotItem(itemData)) {
    throw new LotGuardError('LOT_NOT_TRACKED', 400);
  }
}

export interface PrepareInboundLotsParams {
  company_code: string;
  warehouseId: string;
  itemId: string;
  itemSnapshot: any;
  goodQty: number;
  inbound_lots?: any[] | null;
  inboundId: string;
  nowMs?: number;
}

export interface WriteInboundLotsContext {
  company_code: string;
  warehouseId: string;
  itemId: string;
  itemName: string;
  inboundId: string;
  branch_uid?: string;
  uid: string;
  nowMs?: number;
}

export async function prepareInboundLotsInTx(
  tx: any,
  db: any,
  params: PrepareInboundLotsParams
): Promise<PreparedLotInbound | undefined> {
  const { company_code, warehouseId, itemId, itemSnapshot, goodQty, inbound_lots, inboundId, nowMs } = params;
  if (!hasInboundLots(inbound_lots)) {
    if (isLotItem(itemSnapshot)) {
      return {
        lotsCreated: [],
        unassigned: goodQty > 0,
        goodQty,
        isFood: Boolean(itemSnapshot?.is_food),
        skipLegacy: false,
        lines: [],
      };
    }
    return undefined;
  }

  return prepareLotInboundInTx(tx, db, {
    company_code,
    warehouseId,
    itemId,
    itemSnapshot,
    goodQty,
    lots: inbound_lots,
    inboundId,
    inboundKind: 'MANUAL',
    nowMs,
  });
}

export function writeInboundLotsInTx(
  tx: any,
  companyRef: any,
  prepared: PreparedLotInbound | undefined,
  context: WriteInboundLotsContext
): void {
  if (!prepared) return;
  writeLotInboundInTx(tx, companyRef, prepared, {
    ...context,
    inboundKind: 'MANUAL',
  });
}
