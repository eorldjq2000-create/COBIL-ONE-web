import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import type {
  ImportShipment,
  ImportCostItem,
  LandedCostAllocationMethod,
} from '@/lib/trade/imports/types';
import { allocateLandedCost } from '@/lib/trade/imports/landedCost';

export async function recordImportCosts(
  company_code: string,
  id: string,
  costs: ImportCostItem[],
  allocationMethod?: LandedCostAllocationMethod
): Promise<ImportShipment> {
  const db = getFirestore();
  const docRef = db.collection('Companies').doc(company_code).collection('ImportShipments').doc(id);

  const snap = await docRef.get();
  if (!snap.exists) {
    throw new Error('수입 건을 찾을 수 없습니다.');
  }

  const shipment = snap.data() as ImportShipment;
  const method = allocationMethod || shipment.allocation_method || 'VALUE';

  const customs = shipment.customs;
  const allocated = allocateLandedCost(
    shipment.lines,
    {
      duty: customs?.duty || 0,
      vat: customs?.vat || 0,
      fee: customs?.fee || 0,
      costs,
    },
    method,
    { fx_rate: shipment.fx_rate_at_po }
  );

  const updates: Record<string, any> = {
    costs,
    allocation_method: method,
    lines: allocated.lines,
    updated_at: FieldValue.serverTimestamp(),
  };

  await docRef.update(updates);
  return { ...shipment, ...updates };
}
