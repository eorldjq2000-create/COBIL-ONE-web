import { PoolClient } from 'pg';
import { postStockMovement } from './posting';
import type { StockMovementInput, StockMovementResult } from './types';

export async function executeStockMovement(
  client: PoolClient,
  companyId: string,
  branchId: string | null,
  input: StockMovementInput,
  idempotencyKey?: string
): Promise<StockMovementResult> {
  return await postStockMovement(client, companyId, branchId, {
    item_id: input.item_id,
    from_location_id: input.from_location_id,
    to_location_id: input.to_location_id,
    quantity: input.quantity,
    unit_price: input.unit_price,
    movement_date: input.movement_date,
    movement_type: input.movement_type,
    source_type: input.source_type || 'MANUAL',
    source_id: input.source_id,
    lot_id: input.lot_id,
    serial_id: input.serial_id,
    idempotency_key: idempotencyKey,
    notes: input.notes,
  });
}
