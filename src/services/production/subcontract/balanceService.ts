import type { SubcontractorBalance } from '@/lib/production/subcontract/types';
import { getOrCreateSubcontractorWarehouse } from './warehouseHelper';

export async function getSubcontractorBalance(
  db: any,
  company_code: string,
  subcontractorId: string,
  subcontractorName?: string
): Promise<SubcontractorBalance> {
  const companyRef = db.collection('Companies').doc(company_code);
  const warehouseId = await getOrCreateSubcontractorWarehouse(
    db,
    company_code,
    subcontractorId,
    subcontractorName || '외주처'
  );

  // 1. 외주처 창고 자재 잔여 재고 조회
  const itemsSnap = await companyRef
    .collection('Lists')
    .doc(warehouseId)
    .collection('Items')
    .where('is_deleted', '==', false)
    .get();

  const materials = itemsSnap.docs
    .map((doc: any) => {
      const data = doc.data();
      return {
        item_id: doc.id,
        item_name: data.item_name || '',
        sku_code: data.sku_code || '',
        quantity: Number(data.quantity || 0),
      };
    })
    .filter((m: any) => m.quantity > 0);

  const totalMaterialQty = materials.reduce((acc: number, m: any) => acc + m.quantity, 0);

  // 2. 미정산액 계산 (상태가 PARTIAL_RECEIVED, RECEIVED 인 발주건 중 미정산분)
  const ordersSnap = await companyRef
    .collection('SubcontractOrders')
    .where('subcontractor_id', '==', subcontractorId)
    .get();

  let unsettledAmount = 0;
  let pendingOrdersCount = 0;

  for (const doc of ordersSnap.docs) {
    const data = doc.data();
    if (data.status === 'PARTIAL_RECEIVED' || data.status === 'RECEIVED' || data.status === 'ISSUED') {
      pendingOrdersCount++;
      const received = Number(data.received_qty || 0);
      const unitPrice = Number(data.unit_price || 0);
      const settled = Number(data.settled_amount || 0);
      const payableExpected = Math.floor(received * unitPrice);
      if (payableExpected > settled) {
        unsettledAmount += payableExpected - settled;
      }
    }
  }

  return {
    subcontractor_id: subcontractorId,
    warehouse_id: warehouseId,
    materials,
    total_material_qty: totalMaterialQty,
    unsettled_amount: unsettledAmount,
    pending_orders_count: pendingOrdersCount,
  };
}
