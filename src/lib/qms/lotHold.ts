import { generateDocNumber } from '@/lib/counters/docCounters';

export interface LotHoldParams {
  company_code: string;
  lot_id: string;
  lot_data: Record<string, unknown>;
  hold_qty?: number;
  reason?: string;
  inspection_id?: string;
  ncr_id?: string;
  uid: string;
  user_name?: string;
  transaction: FirebaseFirestore.Transaction;
  companyRef: FirebaseFirestore.DocumentReference;
}

export async function applyLotHoldInTransaction(params: LotHoldParams): Promise<{
  hold_id: string | null;
  hold_number: string | null;
  new_hold_qty: number;
  quality_status: 'HELD' | 'RELEASED' | 'PENDING_INSPECTION';
}> {
  const {
    company_code,
    lot_id,
    lot_data,
    hold_qty,
    reason = '품질 검사 불합격',
    inspection_id,
    ncr_id,
    uid,
    user_name = '시스템',
    transaction,
    companyRef,
  } = params;

  const lotRef = companyRef.collection('InventoryLots').doc(lot_id);
  const totalQuantity = lot_data.lot_scheme === 'V2' ? Number(lot_data.lot_remaining_qty ?? 0) : Number(lot_data.quantity ?? lot_data.current_qty ?? 0);
  const currentHoldQty = Number(lot_data.hold_qty ?? 0);

  const neededHoldQty = hold_qty !== undefined ? hold_qty : Math.max(0, totalQuantity - currentHoldQty);

  if (neededHoldQty <= 0) {
    return {
      hold_id: null,
      hold_number: null,
      new_hold_qty: currentHoldQty,
      quality_status: 'HELD',
    };
  }

  const holdDocNo = await generateDocNumber({
    company_code,
    prefix: 'HOLD',
    transaction,
  });

  const holdRef = lotRef.collection('holds').doc();
  const holdRecord = {
    hold_number: holdDocNo,
    lot_id,
    hold_qty: neededHoldQty,
    reason,
    inspection_id: inspection_id || null,
    ncr_id: ncr_id || null,
    status: 'HELD',
    source: inspection_id ? 'INSPECTION' : 'MANUAL',
    created_by: uid,
    created_by_name: user_name,
    created_at: new Date().toISOString(),
  };

  transaction.set(holdRef, holdRecord);

  const newHoldQty = currentHoldQty + neededHoldQty;
  transaction.update(lotRef, {
    hold_qty: newHoldQty,
    quality_status: 'HELD',
    updated_at: new Date().toISOString(),
  });

  return {
    hold_id: holdRef.id,
    hold_number: holdDocNo,
    new_hold_qty: newHoldQty,
    quality_status: 'HELD',
  };
}
